# Relay (Docker)

The Nestbrella relay for a community that wants to host its own. Node and SQLite, with Caddy in front for HTTPS. It behaves the same as [`apps/relay-worker`](../relay-worker), and both pass the same tests.

> No Nestbrella app connects to a relay yet, and the circle protocol has not had its independent review. Do not run a real circle on this.

## Run it

You need a machine with Docker, a domain name that points to it, and ports 80 and 443 open.

```sh
cd apps/relay-docker
printf 'RELAY_DOMAIN=relay.example.org\nCREATE_TOKEN=%s\n' "$(openssl rand -hex 24)" > .env
docker compose up -d --build
curl https://relay.example.org/health
```

Give the `CREATE_TOKEN` only to people who may start a circle. Everyone else joins by invite and never needs it.

| Setting | Meaning |
| --- | --- |
| `CREATE_TOKEN` | Needed to start a circle on this relay |
| `OPEN_CREATION=true` | Lets anyone start a circle. Leave it unset on the internet |
| `TRUST_PROXY=true` | Reads the caller's address from `X-Forwarded-For`. Use it only behind a proxy |
| `DATA_DIR`, `PORT` | `/data` and `8787` by default |

## Data

Each circle is one SQLite file in the `relay-data` volume. The files hold only what [the protocol](../../docs/relay-protocol.md#what-a-relay-can-see) allows. Addresses are counted in memory for a minute to limit floods, and are never written or logged.

You run this relay, so you are responsible for a short privacy notice. Losing the data costs convenience only, because every member already holds a copy of the circle.

## Develop

```sh
npm ci
npm run typecheck && npm test
OPEN_CREATION=true npm start   # http://localhost:8787
```
