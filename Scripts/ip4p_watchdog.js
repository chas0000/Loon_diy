// Loon cron watchdog: probe a node, and when it is down (but DIRECT works),
// refresh its subscription through Loon's own MCP HTTP API on 127.0.0.1:9270.
// The subscription's parser plugin is expected to re-decode IP4P at refresh time.
//
// $argument: object (plugin argument) or JSON string with fields:
//   subName       subscription name to refresh (required)
//   nodeName      node name to probe (required)
//   token         Loon MCP Bearer token, filled in locally by the user (required)
//   testUrl       probe URL (default https://cp.cloudflare.com/generate_204)
//   cooldownMin   min minutes between refresh attempts (default 10)
//   probeTimeoutMs  per-probe timeout (default 5000)

(function () {
  var cfg = {};
  try {
    cfg = typeof $argument === "string" ? JSON.parse($argument || "{}") : ($argument || {});
  } catch (e) {
    console.log("watchdog: bad $argument: " + e);
    $done();
    return;
  }

  var subName = cfg.subName || "";
  var nodeName = cfg.nodeName || "";
  var token = cfg.token || "";
  var testUrl = cfg.testUrl || "https://cp.cloudflare.com/generate_204";
  var cooldownMs = (Number(cfg.cooldownMin) > 0 ? Number(cfg.cooldownMin) : 10) * 60 * 1000;
  var probeTimeoutMs = Number(cfg.probeTimeoutMs) > 0 ? Number(cfg.probeTimeoutMs) : 5000;
  var storeKey = "ip4p-watchdog:last-refresh:" + subName;

  if (!subName || !nodeName || !token || token === "FILL_IN_LOCALLY") {
    console.log("watchdog: missing subName/nodeName/token, skip");
    $done();
    return;
  }

  function probe(node, cb) {
    $httpClient.get(
      { url: testUrl, timeout: probeTimeoutMs, node: node, "auto-redirect": false },
      function (error, response) {
        var ok = !error && response && response.status >= 200 && response.status < 400;
        cb(!!ok, error ? String(error) : "status " + (response && response.status));
      }
    );
  }

  function refresh() {
    var last = Number($persistentStore.read(storeKey) || 0);
    if (last && Date.now() - last < cooldownMs) {
      console.log("watchdog: node down but in cooldown, skip refresh");
      $done();
      return;
    }
    // Record the attempt first so a failing refresh is not retried every cron tick.
    $persistentStore.write(String(Date.now()), storeKey);

    $httpClient.post(
      {
        url: "http://127.0.0.1:9270/mcp",
        timeout: 30000,
        node: "DIRECT", // required: default route cannot reach the local MCP (verified 2026-12-22)
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream"
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "loon_node_subscription_refresh", arguments: { name: subName } }
        })
      },
      function (error, response, data) {
        var text = typeof data === "string" ? data : "";
        // Streamable HTTP may answer as SSE ("data: {...}") or plain JSON.
        var payload = text;
        var m = text.match(/^data:\s*(.+)$/m);
        if (m) payload = m[1];
        var rpcError = null;
        try {
          var parsed = JSON.parse(payload);
          if (parsed.error) rpcError = JSON.stringify(parsed.error);
          else if (parsed.result && parsed.result.isError) rpcError = "tool isError";
        } catch (e) {
          if (!error && response && response.status === 200) rpcError = null;
          else rpcError = "unparseable response";
        }
        if (!error && response && response.status === 200 && !rpcError) {
          console.log("watchdog: refreshed subscription " + subName);
          $notification.post("IP4P 节点自愈", subName, "节点不通，已自动刷新订阅");
        } else {
          console.log(
            "watchdog: refresh failed error=" + error +
            " status=" + (response && response.status) + " rpc=" + rpcError
          );
          $notification.post("IP4P 节点自愈失败", subName, "刷新订阅失败，看脚本日志");
        }
        $done();
      }
    );
  }

  probe(nodeName, function (ok, why) {
    if (ok) {
      console.log("watchdog: node ok");
      $done();
      return;
    }
    console.log("watchdog: node probe failed (" + why + "), retry once");
    setTimeout(function () {
      probe(nodeName, function (ok2, why2) {
        if (ok2) {
          console.log("watchdog: node ok on retry");
          $done();
          return;
        }
        console.log("watchdog: node down (" + why2 + "), checking DIRECT");
        probe("DIRECT", function (directOk, directWhy) {
          if (!directOk) {
            console.log("watchdog: DIRECT also down (" + directWhy + "), phone offline, skip");
            $done();
            return;
          }
          refresh();
        });
      });
    }, 2000);
  });
})();
