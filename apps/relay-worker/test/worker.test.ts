import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { after, before } from "node:test";
import { conformance, TEST_TOKEN } from "../../relay-core/test/conformance.ts";

// Runs the real Worker configuration in Cloudflare's local runtime. No account is needed.
const port = 18787;
const base = `http://127.0.0.1:${port}`;
const root = fileURLToPath(new URL("..", import.meta.url));
const wrangler = spawn(
  process.execPath,
  ["node_modules/wrangler/bin/wrangler.js", "dev", "--port", String(port), "--ip", "127.0.0.1", "--var", `CREATE_TOKEN:${TEST_TOKEN}`, "--persist-to", ".wrangler/test"],
  { cwd: root, env: { ...process.env, WRANGLER_SEND_METRICS: "false", CI: "1" }, stdio: ["ignore", "pipe", "pipe"] },
);
let log = "";
wrangler.stdout.on("data", (d) => { log += d; });
wrangler.stderr.on("data", (d) => { log += d; });

before(async () => {
  for (let i = 0; i < 120; i++) {
    if (await fetch(`${base}/health`).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`The Worker did not start:\n${log}`);
});
after(() => { wrangler.kill("SIGTERM"); });
conformance(() => base);
