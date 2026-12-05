SELECT
  toStartOfMinute(timestamp) AS minute,
  properties.flow AS flow,
  properties.group AS api_group,
  sum(toInt(properties.calls)) AS application_calls,
  sum(toInt(properties.sent)) AS requests,
  sum(toInt(properties.retry_sent)) AS retry_sends,
  sum(toInt(properties.before_send_errors)) AS before_send_errors
FROM events
WHERE event = 'epic_wordpress_minute'
  AND timestamp >= toStartOfMinute(now()) - INTERVAL 60 MINUTE
  AND properties.group != 'storefront'
GROUP BY minute, flow, api_group
ORDER BY minute DESC, requests DESC
