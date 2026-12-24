/** What travels through a relay, and what a relay may store. Shared by every client and both relays. */
export const PROTOCOL_VERSION = 1;

export interface RelayEnvelope {
  circleId: string;
  epoch: number;
  relaySeq: number;
  receivedAt: number;
  /** Per-circle pseudonym of the sending device, never the author id. */
  relayAuthKey: string;
  /** Base64. Decodes to exactly one of PADDED_SIZES. */
  ciphertext: string;
}

/** Messages are padded so their length does not reveal what kind they are. */
export const PADDED_SIZES = [1024, 4096, 16384] as const;
const LENGTH_BYTES = 4;

/** Four-byte big-endian length, the message, then zeros up to the next size. */
export function pad(message: Uint8Array): Uint8Array {
  const size = PADDED_SIZES.find((s) => s >= message.length + LENGTH_BYTES);
  if (!size) throw new RangeError("message-too-large");
  const out = new Uint8Array(size);
  new DataView(out.buffer).setUint32(0, message.length);
  out.set(message, LENGTH_BYTES);
  return out;
}

export function unpad(padded: Uint8Array): Uint8Array {
  if (!(PADDED_SIZES as readonly number[]).includes(padded.length)) throw new RangeError("bad-size");
  const length = new DataView(padded.buffer, padded.byteOffset).getUint32(0);
  if (length > padded.length - LENGTH_BYTES) throw new RangeError("bad-length");
  return padded.slice(LENGTH_BYTES, LENGTH_BYTES + length);
}
