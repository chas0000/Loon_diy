// Tests only the fork-local IP4P segment appended to the parser script.
// Run: node tests/ip4p.test.js
const fs = require("fs");
const vm = require("vm");
const assert = require("assert");

const src = fs.readFileSync("Scripts/loon_resource_parser.js", "utf8");
const marker = "// ===== IP4P add-on";
const segment = src.slice(src.indexOf(marker));
assert(segment.includes("function ip4pApply"), "IP4P segment not found");

const sandbox = { $argument: { ip4p: true }, console };
vm.createContext(sandbox);
vm.runInContext(segment, sandbox);
const { ip4pDecode, ip4pApply } = sandbox;

// 1.2.3.4:8080 -> 2001::1f90:102:304
assert.deepStrictEqual(
  JSON.parse(JSON.stringify(ip4pDecode("2001::1f90:102:304"))),
  { ip: "1.2.3.4", port: 8080 }
);
assert.strictEqual(ip4pDecode("2001:db8::1"), null);
assert.strictEqual(ip4pDecode("example.com"), null);
assert.strictEqual(ip4pDecode("2001::0:102:304"), null); // port 0

const native = "node1 = vless,2001::1f90:102:304,443,uuid,transport=tcp";
assert.strictEqual(
  ip4pApply(native),
  "node1 = vless,1.2.3.4,8080,uuid,transport=tcp"
);

const uri = "vless://uuid@[2001::1f90:102:304]:443?security=tls#node1";
assert.strictEqual(
  ip4pApply(uri),
  "vless://uuid@1.2.3.4:8080?security=tls#node1"
);

const normal = "node2 = trojan,example.com,443,password";
assert.strictEqual(ip4pApply(normal), normal);

sandbox.$argument = { ip4p: false };
assert.strictEqual(ip4pApply(native), native);

console.log("ip4p tests passed");
