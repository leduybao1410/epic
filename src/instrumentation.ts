export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build") return;
  if (process.env.WORDPRESS_TRAFFIC_ENABLED !== "1") return;

  try {
    const { startWordPressTraffic } = await import("./lib/wordpress-traffic");
    startWordPressTraffic();
  } catch {
    console.warn(JSON.stringify({ event: "epic_wordpress_telemetry_start_failed" }));
  }
}
