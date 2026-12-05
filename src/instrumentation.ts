export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build") return;
  const enabled = process.env.WORDPRESS_TRAFFIC_ENABLED ?? (process.env.NODE_ENV === "production" ? "1" : "0");
  if (enabled !== "1") return;

  try {
    const { startWordPressTraffic } = await import("./lib/wordpress-traffic");
    startWordPressTraffic();
  } catch {
    console.warn(JSON.stringify({ event: "epic_wordpress_telemetry_start_failed" }));
  }
}
