# Relay (Cloudflare Worker)

Lives here. It stores and forwards `RelayEnvelope` from `packages/protocol`, one Durable Object per circle. It must never need a name, a role or a status in readable form, and it must not log requests.
