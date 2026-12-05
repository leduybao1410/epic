import { AsyncLocalStorage } from "node:async_hooks";
import { channel } from "node:diagnostics_channel";

export const MINUTE_MS = 60_000;
export type Flow = "product_detail" | "catalog" | "variations" | "cart" | "shipping" | "checkout" | "unknown";
type Group = "products" | "variations" | "reviews" | "orders" | "wordpress_other" | "storefront";
type Context = { flow: Flow; attempt: number };
type WireRequest = { origin: string | URL; path: string };
type WireEvent = {
  request?: WireRequest;
  response?: { statusCode: number };
  error?: { code?: string };
};
type WireState = { flow: Flow; group: Group; attempt: number; sends: number };

function groupPath(path: string): Group {
  const pathname = path.split("?", 1)[0];
  if (/\/wp-json\/(?:epic-reviews\/|wc\/v\d+\/products\/reviews)/.test(pathname)) return "reviews";
  if (/\/wp-json\/(?:wc\/v\d+\/orders|epic-(?:payment|wholesale-orders)\/)/.test(pathname)) return "orders";
  if (/\/wp-json\/wc\/v\d+\/products\/[^/]+\/variations(?:\/|$)/.test(pathname)) return "variations";
  if (/\/wp-json\/wc\/v\d+\/products(?:\/|$)/.test(pathname)) return "products";
  return "wordpress_other";
}

function counters() {
  return {
    calls: 0, retry_calls: 0, sent: 0, retry_sent: 0, responses: 0,
    forbidden: 0, rate_limited: 0, server_errors: 0, connection_resets: 0,
    socket_errors: 0, before_send_errors: 0, after_send_errors: 0,
    visits: 0, prefetches: 0, heartbeat: 0,
  };
}

type Row = { minute: number; flow: Flow; group: Group } & ReturnType<typeof counters>;

export function createWordPressTraffic(origin: string, now = Date.now) {
  const scope = new AsyncLocalStorage<Context>();
  const requests = new WeakMap<WireRequest, WireState>();
  const minutes = new Map<number, Map<string, Row>>();
  const subscriptions: (() => void)[] = [];

  function row(flow: Flow, group: Group, minute = Math.floor(now() / MINUTE_MS) * MINUTE_MS) {
    let rows = minutes.get(minute);
    if (!rows) {
      rows = new Map();
      minutes.set(minute, rows);
    }
    const key = `${flow}:${group}`;
    let entry = rows.get(key);
    if (!entry) {
      entry = { minute, flow, group, ...counters() };
      rows.set(key, entry);
    }
    return entry;
  }

  function observe(name: string, handler: (event: WireEvent) => void) {
    const source = channel(name);
    const listener = (event: unknown) => {
      // Diagnostics subscribers run inside Undici's request lifecycle.
      try { handler(event as WireEvent); } catch { /* telemetry is best effort */ }
    };
    source.subscribe(listener);
    subscriptions.push(() => source.unsubscribe(listener));
  }

  observe("undici:request:create", ({ request }) => {
    if (!request || String(request.origin) !== origin || !request.path.includes("/wp-json/")) return;
    const { flow = "unknown", attempt = 0 } = scope.getStore() ?? {};
    requests.set(request, { flow, attempt, group: groupPath(request.path), sends: 0 });
  });

  observe("undici:client:sendHeaders", ({ request }) => {
    const state = request && requests.get(request);
    if (!state) return;
    const entry = row(state.flow, state.group);
    entry.sent++;
    if (state.attempt > 0 || state.sends > 0) entry.retry_sent++;
    state.sends++;
  });

  observe("undici:request:headers", ({ request, response }) => {
    const state = request && requests.get(request);
    if (!state || !response || response.statusCode < 200) return;
    const entry = row(state.flow, state.group);
    entry.responses++;
    if (response.statusCode === 403) entry.forbidden++;
    if (response.statusCode === 429) entry.rate_limited++;
    if (response.statusCode >= 500 && response.statusCode < 600) entry.server_errors++;
  });

  observe("undici:request:error", ({ request, error }) => {
    const state = request && requests.get(request);
    if (!request || !state) return;
    const entry = row(state.flow, state.group);
    if (state.sends > 0) entry.after_send_errors++;
    else entry.before_send_errors++;
    if (error?.code === "ECONNRESET") entry.connection_resets++;
    if (error?.code === "UND_ERR_SOCKET") entry.socket_errors++;
    requests.delete(request);
  });

  return {
    run<T>(flow: Flow, callback: () => T): T {
      return scope.run({ flow, attempt: 0 }, callback);
    },
    call<T>(input: string | URL, callback: () => T, attempt: number): T {
      let url: URL;
      try { url = new URL(input); } catch { return callback(); }
      if (url.origin !== origin || !url.pathname.includes("/wp-json/")) return callback();
      const flow = scope.getStore()?.flow ?? "unknown";
      const entry = row(flow, groupPath(url.pathname));
      if (attempt === 0) entry.calls++;
      else entry.retry_calls++;
      return scope.run({ flow, attempt }, callback);
    },
    visit(flow: Flow, prefetch: boolean) {
      const entry = row(flow, "storefront");
      if (prefetch) entry.prefetches++;
      else entry.visits++;
    },
    heartbeat(minute: number) { row("unknown", "storefront", minute).heartbeat = 1; },
    drain(before = Infinity) {
      const result: Row[] = [];
      for (const [minute, rows] of minutes) {
        if (minute >= before) continue;
        result.push(...rows.values());
        minutes.delete(minute);
      }
      return result;
    },
    close() { subscriptions.forEach((unsubscribe) => unsubscribe()); },
  };
}

const processState = globalThis as typeof globalThis & {
  epicWordPressTraffic?: ReturnType<typeof createWordPressTraffic>;
};

export function startWordPressTraffic() {
  if (processState.epicWordPressTraffic || process.env.WORDPRESS_TRAFFIC_ENABLED !== "1") return;
  const origin = new URL(process.env.WORDPRESS_TRAFFIC_ORIGIN || "https://admin.epicroastery.coffee").origin;
  const traffic = createWordPressTraffic(origin);
  processState.epicWordPressTraffic = traffic;
  console.info(JSON.stringify({
    event: "epic_wordpress_telemetry_started",
    node: process.version,
    undici: process.versions.undici,
  }));
  const startedMinute = Math.floor(Date.now() / MINUTE_MS) * MINUTE_MS;
  let lastBoundary = startedMinute;

  function flush() {
    const boundary = Math.floor(Date.now() / MINUTE_MS) * MINUTE_MS;
    if (boundary <= lastBoundary) return;
    // Only complete minutes count as coverage. Leave delayed minutes visible as gaps.
    if (boundary > startedMinute + MINUTE_MS && boundary === lastBoundary + MINUTE_MS) {
      traffic.heartbeat(boundary - MINUTE_MS);
    }
    lastBoundary = boundary;
    const rows = traffic.drain(boundary);
    for (const row of rows) console.info(JSON.stringify({ event: "epic_wordpress_minute", ...row }));

    const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
    if (!rows.length || !key || !/^phc_[A-Za-z0-9]+$/.test(key)) return;
    void fetch("https://us.i.posthog.com/batch/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: key,
        batch: rows.map((row) => ({
          event: "epic_wordpress_minute",
          timestamp: new Date(row.minute).toISOString(),
          properties: { distinct_id: "epic-storefront-server", $process_person_profile: false, $geoip_disable: true, ...row },
        })),
      }),
      signal: AbortSignal.timeout(5_000),
      cache: "no-store",
    }).then((response) => {
      if (!response.ok) console.warn(JSON.stringify({ event: "epic_wordpress_batch_failed", minute: boundary, status: response.status }));
      return response.body?.cancel();
    }).catch(() => console.warn(JSON.stringify({ event: "epic_wordpress_batch_failed", minute: boundary })));
  }

  setInterval(flush, 1_000).unref();
}

export function withWordPressFlow<T>(flow: Flow, callback: () => T): T {
  const traffic = processState.epicWordPressTraffic;
  return traffic ? traffic.run(flow, callback) : callback();
}

export function recordStorefrontVisit(flow: Flow, prefetch: boolean) {
  processState.epicWordPressTraffic?.visit(flow, prefetch);
}

export function observedFetch(input: string | URL, init?: RequestInit, attempt = 0): Promise<Response> {
  const traffic = processState.epicWordPressTraffic;
  return traffic ? traffic.call(input, () => fetch(input, init), attempt) : fetch(input, init);
}
