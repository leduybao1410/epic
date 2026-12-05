WITH
  toStartOfMinute(now()) AS end_minute,
  end_minute - INTERVAL 2 MINUTE AS last_minute,
  event_minutes AS (
    SELECT
      toStartOfMinute(timestamp) AS minute,
      sum(toInt(properties.sent)) AS requests,
      sum(toInt(properties.calls)) AS application_calls,
      sum(toInt(properties.retry_calls)) AS retry_calls,
      sum(toInt(properties.retry_sent)) AS retry_sends,
      sum(toInt(properties.responses)) AS responses,
      sum(toInt(properties.forbidden)) AS http_403,
      sum(toInt(properties.rate_limited)) AS http_429,
      sum(toInt(properties.server_errors)) AS http_5xx,
      sum(toInt(properties.connection_resets)) AS connection_resets,
      sum(toInt(properties.socket_errors)) AS socket_errors,
      sum(toInt(properties.before_send_errors)) AS before_send_errors,
      sum(toInt(properties.visits)) AS storefront_requests,
      sum(toInt(properties.prefetches)) AS prefetches,
      sum(toInt(properties.heartbeat)) AS heartbeat
    FROM events
    WHERE event = 'epic_wordpress_minute'
      AND timestamp >= last_minute - INTERVAL 1 DAY
      AND timestamp < last_minute + INTERVAL 1 MINUTE
    GROUP BY minute
  ),
  pageviews AS (
    SELECT
      toStartOfMinute(timestamp) AS minute,
      count() AS posthog_pageviews,
      countIf(position(properties.$current_url, '/coffee/') > 0) AS posthog_product_views
    FROM events
    WHERE event = '$pageview'
      AND timestamp >= last_minute - INTERVAL 1 DAY
      AND timestamp < last_minute + INTERVAL 1 MINUTE
      AND (startsWith(properties.$current_url, 'https://epicroastery.coffee/')
        OR startsWith(properties.$current_url, 'https://www.epicroastery.coffee/'))
    GROUP BY minute
  ),
  minute_grid AS (
    SELECT last_minute - toIntervalMinute(arrayJoin(range(1440))) AS minute
  )
SELECT
  minute_grid.minute AS minute,
  requests, application_calls, retry_calls, retry_sends,
  if(requests > 0, round(100.0 * retry_sends / requests, 2), NULL) AS retry_percent,
  responses, http_403, http_429, http_5xx, connection_resets, socket_errors,
  before_send_errors, storefront_requests, prefetches,
  posthog_pageviews, posthog_product_views,
  if(coalesce(heartbeat, 0) > 0, 0, 1) AS missing_or_partial
FROM minute_grid
LEFT JOIN event_minutes ON minute_grid.minute = event_minutes.minute
LEFT JOIN pageviews ON minute_grid.minute = pageviews.minute
ORDER BY minute DESC
LIMIT 1440
