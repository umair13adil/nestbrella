# Relay core

The relay's rules, shared by [`relay-worker`](../relay-worker) and [`relay-docker`](../relay-docker). Each of those only supplies sockets, storage and a clock.

- `src/wire.ts`: message types and checks
- `src/relay.ts`: one circle, its storage and its limits
- `test/conformance.ts`: what every relay must do, run against both relays over real connections
- `test/device.ts`: a small client, useful as an example

It has no dependencies. Its own tests run with `npm test` in `apps/relay-docker`. The protocol is described in [docs/relay-protocol.md](../../docs/relay-protocol.md).
