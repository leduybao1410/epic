# Connecting an MCP client to Epic Coffee Roaster

Epic exposes a stateless, no-auth **MCP server** over Streamable HTTP at:

```
https://www.epicroastery.coffee/api/mcp
```

Transport: JSON-RPC 2.0 over HTTP `POST` (no server-initiated SSE stream).
Capabilities: tools only. Search and read requests share a quota across MCP and REST. Write tools are rate-limited, honeypot-protected and may submit real leads. The server fails closed if the durable WordPress guard is unavailable; wait for retryAfterSeconds before trying again.

## Tools

Start broad questions with search_site; it searches coffee, news, FAQs, store facts, services and menu together. Use fetch_content with the stable result ID for longer text. Search returns short snippets and source URLs. Query length is capped at 300 characters; pages return 5 items by default and 20 maximum.


| Tool | Type | What it does |
|---|---|---|
| `search_site` | read | Ranked search across coffee, news, FAQs, store, services and menu |
| `fetch_content` | read | Plain text for a stable ID returned by search_site |
| `search_coffee` | read | Search the live catalog (EN/VI + synonyms) |
| `get_coffee` | read | One coffee by slug, with pack prices |
| `get_store_info` | read | Addresses, hours, services, shipping, payments |
| `get_service_info` | read | Wholesale / OEM / café setup / machines / cupping |
| `get_menu` | read | Café drink menu (pour-over board, espresso bar; no prices) |
| `get_faqs` | read | FAQ answers (general, coffee, visit, roastery, wholesale) |
| `search_news` | read | Search journal articles by keyword and/or category |
| `get_news` | read | One journal article by slug (HTML + table of contents) |
| `get_sample_options` | read | Valid taste/brew values + required fields |
| `track_order` | read | Order status by `EPIC-` code (PII-free) |
| `submit_sample_request` | write | Submit a free sample request |
| `request_quote` | write | Wholesale / OEM / café-setup quote request |
| `subscribe_newsletter` | write | Subscribe an email |

Localized tools accept `lang` values `en`, `vi`, `ru`, `hi`, `zh`, `ko` or `ja`. Search results include stable IDs, short snippets, matched terms, URLs and pagination metadata; `fetch_content` returns up to 12,000 characters and marks truncated content. Search and reads share 60 requests/minute, 2,000/day/IP and a 20,000/day site-wide cap. Order tracking has a separate 10/minute and 100/day allowance. MCP handshake/list/ping has 60 requests/minute. Lead tools keep the configured write limits and deduplicate matching submissions for 24 hours. When a response includes `retryAfterSeconds`, wait that long before retrying.

## Quick check with curl

```bash
# handshake
curl -s https://www.epicroastery.coffee/api/mcp \
  -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18"}}'

# list tools
curl -s https://www.epicroastery.coffee/api/mcp \
  -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/list"}'

# call a tool
curl -s https://www.epicroastery.coffee/api/mcp \
  -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"search_site","arguments":{"query":"robusta for phin","lang":"en","limit":5}}}'
```

## MCP Inspector (easiest manual test)

```bash
npx @modelcontextprotocol/inspector
# In the UI: Transport = "Streamable HTTP", URL = https://www.epicroastery.coffee/api/mcp
```

## Claude Desktop

Claude Desktop talks to remote HTTP MCP servers through the `mcp-remote`
bridge. Edit `~/Library/Application Support/Claude/claude_desktop_config.json`
(macOS) or `%APPDATA%\Claude\claude_desktop_config.json` (Windows):

```json
{
  "mcpServers": {
    "epic-coffee-roaster": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://www.epicroastery.coffee/api/mcp"]
    }
  }
}
```

Restart Claude Desktop. The fifteen tools appear under the tools icon.

## Generic client config

Any MCP client that supports remote HTTP servers needs only:

```json
{
  "name": "epic-coffee-roaster",
  "transport": { "type": "http", "url": "https://www.epicroastery.coffee/api/mcp" },
  "auth": "none"
}
```

## Local development

Run the site (`npm run dev`), then point a client at `http://localhost:3000/api/mcp`.
Run the public API verification script to smoke-test the endpoints. Use MCP Inspector to test search_site and fetch_content. Run `./scripts/verify-public-api.sh http://localhost:3000` to smoke-test REST routes. Set MCP_ALLOWED_ORIGINS to a comma-separated origin allowlist when a browser-based MCP client needs access.

## Authenticated WooCommerce product management

The product tools are exposed through the authenticated WordPress MCP Adapter at:

```
https://admin.epicroastery.coffee/wp-json/mcp/mcp-adapter-default-server
```

Use a dedicated WordPress account with only the WooCommerce product capabilities needed for the task, and create an Application Password for it. Set `EPIC_WP_MCP_URL`, `EPIC_WP_MCP_USERNAME` and `EPIC_WP_MCP_PASSWORD` in local secret storage; never put their values in this repository. `EPIC_WP_MCP_URL` is the MCP endpoint above. Product writes through the EPIC abilities require `preview-change` followed by `apply-change`; a preview token lasts ten minutes and is bound to the user and product revision.

### Codex

The workspace `.codex/config.toml` registers `epic_wordpress_products` and limits it to the WordPress MCP Adapter's discovery, ability-info and execution tools. Writes use the Codex write-approval mode. The configured local header helper reads the username and Application Password from the two environment variables above and builds HTTP Basic authentication in memory. Restart or reload Codex after supplying the local variables and trusting this project.

### OpenCode

Use the existing user-level `epic-wordpress` connection that runs `@automattic/mcp-wordpress-remote@latest` against the same endpoint. Its local environment mapping uses `WP_API_URL`, `WP_API_USERNAME` and `WP_API_PASSWORD`; keep the actual values in OpenCode's local environment/configuration. After installing the plugin, rediscover abilities and call `epic-product-mcp/preview-change` before `epic-product-mcp/apply-change`. The same signed preview contract is enforced server-side for both clients.

### Product copy import

After deploying the plugin, run `node scripts/i18n/import-product-copy.mjs` from `Product/website/` for a no-write preview. It matches product slugs across all seven locale sources and reports unmatched slugs. Review that report, then run it with `--apply`; each update preserves any already-present WordPress translation field and verifies the stored values by reading them back. Keep the locale JSON product copy until every imported field has been compared and the storefront has been checked in all seven languages. Only then remove those product overrides from their locale source files and rebuild generated locales.
