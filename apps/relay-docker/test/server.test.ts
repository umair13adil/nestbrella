import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before } from "node:test";
import { conformance, TEST_TOKEN } from "../../relay-core/test/conformance.ts";
import { createRelayServer } from "../src/server.ts";

// RELAY_URL points the same tests at a running container.
let base = process.env.RELAY_URL ?? "";
if (!base) {
  const dataDir = mkdtempSync(join(tmpdir(), "relay-"));
  const { server, stop } = createRelayServer({ dataDir, creation: { open: false, token: TEST_TOKEN }, trustProxy: false });
  before(async () => {
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  after(() => { stop(); rmSync(dataDir, { recursive: true, force: true }); });
}
conformance(() => base);
