WITH
  toStartOfMinute(now()) - INTERVAL 2 MINUTE AS last_minute,
  last_minute - INTERVAL 4 MINUTE AS window_start,
  window_start - INTERVAL 7 DAY AS baseline_start,
  api_minutes AS (
    SELECT
      toStartOfMinute(timestamp) AS minute,
      properties.group AS api_group,
      sum(toInt(properties.sent)) AS requests,
      sum(toInt(properties.forbidden)) AS http_403,
      sum(toInt(properties.rate_limited)) AS http_429,
      sum(toInt(properties.connection_resets)) AS resets
    FROM events
    WHERE event = 'epic_wordpress_minute'
      AND timestamp >= baseline_start AND timestamp <= last_minute
      AND properties.group != 'storefront'
    GROUP BY minute, api_group
  ),
  covered_minutes AS (
    SELECT DISTINCT toStartOfMinute(timestamp) AS minute
    FROM events
    WHERE event = 'epic_wordpress_minute'
      AND timestamp >= baseline_start AND timestamp <= last_minute
      AND toInt(properties.heartbeat) > 0
  ),
  api_groups AS (
    SELECT arrayJoin(['products', 'variations', 'reviews', 'orders', 'wordpress_other']) AS api_group
  ),
  baseline_grid AS (
    SELECT covered_minutes.minute AS minute, api_groups.api_group AS api_group
    FROM covered_minutes CROSS JOIN api_groups
    WHERE covered_minutes.minute < window_start
  ),
  baseline_ready AS (
    SELECT count() > 0 AS ready
    FROM events
    WHERE event = 'epic_wordpress_minute'
      AND timestamp >= baseline_start - INTERVAL 1 DAY
      AND timestamp <= baseline_start
      AND toInt(properties.heartbeat) > 0
  ),
  baseline AS (
    SELECT
      baseline_grid.api_group AS api_group,
      quantileExact(0.95)(coalesce(api_minutes.requests, 0)) AS p95
    FROM baseline_grid
    LEFT JOIN api_minutes ON baseline_grid.api_group = api_minutes.api_group
      AND baseline_grid.minute = api_minutes.minute
    GROUP BY baseline_grid.api_group
  ),
  spikes AS (
    SELECT
      api_minutes.api_group AS api_group,
      toInt(max(api_minutes.requests)) AS count,
      'traffic_spike' AS reason
    FROM api_minutes
    INNER JOIN baseline ON baseline.api_group = api_minutes.api_group
    INNER JOIN covered_minutes ON covered_minutes.minute = api_minutes.minute
    WHERE api_minutes.minute >= last_minute - INTERVAL 2 MINUTE
      AND (SELECT ready FROM baseline_ready)
      AND api_minutes.requests > 30
      AND api_minutes.requests > 3 * baseline.p95
    GROUP BY api_minutes.api_group
    HAVING count() = 3
  ),
  errors AS (
    SELECT
      sum(http_403) AS forbidden,
      sum(http_429) AS rate_limited,
      sum(resets) AS connection_resets
    FROM api_minutes
    WHERE minute >= window_start
  )
SELECT api_group, count, reason FROM spikes
UNION ALL
SELECT 'all', toInt(forbidden), '403' FROM errors WHERE forbidden >= 5
UNION ALL
SELECT 'all', toInt(rate_limited), '429' FROM errors WHERE rate_limited >= 5
UNION ALL
SELECT 'all', toInt(connection_resets), 'ECONNRESET' FROM errors WHERE connection_resets >= 5
