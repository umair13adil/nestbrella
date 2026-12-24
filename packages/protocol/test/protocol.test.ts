import { expect, it } from "vitest";
import { pad, unpad } from "../src";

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
