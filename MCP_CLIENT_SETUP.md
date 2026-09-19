# Connecting an MCP client to Epic Coffee Roaster

Epic exposes a stateless, no-auth **MCP server** over Streamable HTTP at:

```
https://www.epicroastery.coffee/api/mcp
```

Transport: JSON-RPC 2.0 over HTTP `POST` (no server-initiated SSE stream).
Capabilities: tools only. Tools mirror the public REST API; write tools are
rate-limited and submit real leads.

## Tools

| Tool | Type | What it does |
|---|---|---|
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

Every read tool accepts an optional `lang` (`"en"` | `"vi"`).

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
  -d '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"search_coffee","arguments":{"query":"robusta for phin","lang":"en"}}}'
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

Restart Claude Desktop. The thirteen tools appear under the tools icon.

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
Run `./scripts/verify-public-api.sh http://localhost:3000` to smoke-test every
endpoint, including the MCP handshake.
