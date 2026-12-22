# IP4P add-on (fork of mc2u/Loon)

Goal: fully unattended recovery when an IP4P node's NAT port changes.

Two parts, both on-device in Loon:

1. **Parser** (`Plugins/loon_resource_parser.lpx`): upstream mc2u resource
   parser plus a fork-local IP4P segment appended to
   `Scripts/loon_resource_parser.js`. The only upstream-code change is one
   line in `finish()` before `$done(result)`:
   `result = ip4pApply(result);`
   With the `ip4p` plugin argument on, literal IP4P server addresses
   (`2001::{port}:{ipv4-hi16}:{ipv4-lo16}`) in the parser output are
   rewritten to the real IPv4 address and port at subscription-refresh time.
   - TODO: domain servers whose AAAA record is IP4P (needs async
     `$dns.query` before `$done`, plus SNI preservation).
2. **Watchdog** (`Plugins/ip4p_watchdog.lpx` + `Scripts/ip4p_watchdog.js`):
   cron every 2 minutes probes the node; if the node is down but DIRECT
   works, it POSTs `loon_node_subscription_refresh` to Loon's own MCP HTTP
   API at `http://127.0.0.1:9270/mcp` (with `node:"DIRECT"`, required),
   10-minute cooldown, notification only on refresh. The MCP Bearer token
   is a plugin argument filled in locally; never commit or share it.

## Upstream sync

`.github/workflows/sync-upstream.yml` merges `mc2u/Loon` daily and runs
syntax checks plus `tests/ip4p.test.js`. Conflicts, if any, should be
limited to the one-line hook in `finish()` and the `.lpx` script URL /
`ip4p` argument. If upstream moves `$done(result)`, re-apply the hook and
keep the IP4P segment at the end of the file.

## Install

- Parser plugin: `https://raw.githubusercontent.com/chas0000/Loon_diy/main/Plugins/loon_resource_parser.lpx`
  then select it as the subscription's parser in Loon.
- Watchdog plugin: `https://raw.githubusercontent.com/chas0000/Loon_diy/main/Plugins/ip4p_watchdog.lpx`
  then fill in subscription name, node name and MCP token.
