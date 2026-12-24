# Relay (Cloudflare Worker)

Stores and forwards encrypted circle messages, with one Durable Object per circle. It behaves the same as [`apps/relay-docker`](../relay-docker), and both pass the same tests. It runs on Cloudflare's free plan.

> No Nestbrella app connects to a relay yet, and the circle protocol has not had its independent review. Do not run a real circle on this.

## Deploy to your own Cloudflare account

```sh
cd apps/relay-worker
npm ci
npx wrangler login
npm run deploy
openssl rand -hex 24 | tee /dev/tty | npx wrangler secret put CREATE_TOKEN
```

Until `CREATE_TOKEN` is set, nobody can start a circle. Give it only to people who may start one. Everyone else joins by invite and never needs it.

Keep `observability` off in `wrangler.jsonc`. The relay must not keep request logs.

## Cost

Sockets sleep while they are quiet, so idle circles cost nothing. The free plan allows 100,000 written rows a day for the whole account. One pushed message writes one row, and deleting it after 30 days writes one more. When the limit is reached the relay stops until 00:00 UTC, and clients should keep their messages and offer SMS or QR.

## Develop

```sh
npm ci
npm run typecheck && npm test   # runs in Cloudflare's local runtime, no account needed
npm run dev -- --var OPEN_CREATION:true
```
