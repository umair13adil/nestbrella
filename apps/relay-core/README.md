# Relay core

The relay's rules, shared by [`relay-worker`](../relay-worker) and [`relay-docker`](../relay-docker). Each of those only supplies sockets, storage and a clock.

- `src/relay.ts`: one circle, its storage and its limits
- `test/conformance.ts`: what every relay must do, run against both relays over real connections
- `test/device.ts`: a small client, useful as an example

It has no dependencies. Its own tests run with `npm test` in `apps/relay-docker`. The messages themselves are in [`packages/protocol`](../../packages/protocol), under Apache-2.0, so that any app can use them. The protocol is described in [docs/relay-protocol.md](../../docs/relay-protocol.md).
