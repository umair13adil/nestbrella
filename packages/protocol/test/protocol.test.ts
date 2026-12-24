import { expect, it } from "vitest";
import { authText, pad, parseClientMessage, readCiphertext, sha256, toBase64, toBase64Url, unpad } from "../src";

it("pads to a fixed size and back", () => {
  for (const [n, size] of [[0, 1024], [1020, 1024], [1021, 4096], [16380, 16384]] as const) {
    const message = new Uint8Array(n).fill(7);
    expect(pad(message)).toHaveLength(size);
    expect(unpad(pad(message))).toEqual(message);
  }
});
it("refuses messages that are too large or malformed", () => {
  expect(() => pad(new Uint8Array(16381))).toThrow("message-too-large");
  expect(() => unpad(new Uint8Array(100))).toThrow("bad-size");
  expect(() => unpad(new Uint8Array(1024).fill(255))).toThrow("bad-length");
});

it("signs a text that every client must build the same way", () => {
  expect(new TextDecoder().decode(authText("relay.example:8787", "circle", "nonce")))
    .toBe("nestbrella-relay-v1\nrelay.example:8787\ncircle\nnonce");
});
it("hashes tickets to unpadded base64url", async () => {
  expect(await sha256("abc")).toBe("ungWv48Bz-pBQUDeXa4iI7ADYaOWF3qctBD_YfIAFa0");
});
it("reads only ciphertext of a padded size", () => {
  const padded = pad(new Uint8Array(5));
  expect(readCiphertext(toBase64(padded))).toEqual(padded);
  expect(readCiphertext(toBase64(padded.subarray(1)))).toBeUndefined();
  expect(readCiphertext("not base64!")).toBeUndefined();
});
it("refuses malformed messages and unknown fields", () => {
  const key = toBase64Url(new Uint8Array(32).fill(9));
  const parse = (m: unknown) => parseClientMessage(JSON.stringify(m));
  expect(parse({ t: "remove", key, id: "1" })).toEqual({ t: "remove", key, id: "1" });
  expect(parse({ t: "pull", after: 0, name: "Dana" })).toBeUndefined();
  expect(parse({ t: "remove", key: key.slice(1) })).toBeUndefined();
  expect(parse({ t: "pull", after: -1 })).toBeUndefined();
  expect(parse({ t: "toString" })).toBeUndefined();
  expect(parse([])).toBeUndefined();
  expect(parseClientMessage("{")).toBeUndefined();
});
