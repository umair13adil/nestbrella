# Nestbrella

**Ready at home. Ready together.**

Nestbrella helps a household get ready for ordinary disruptions (power, water and phone cuts, storms, short supply gaps) one small task at a time. It works for a single home first. Neighbours can join a circle later if they want to.

> **Early build.** The web app runs on sample data. Circles are simulated on your device and nothing is sent anywhere. Safety guides are drafts that no expert has reviewed yet. Nestbrella is a planning aid, not an emergency service.

Try it: <https://umair13adil.github.io/nestbrella/>

## What makes it different

- **Days, not scores.** "1.25 of 3 days of water", with the sum and the source one tap away.
- **Private by default.** No account, no analytics, no requests to other servers. Supplies, contacts and meeting points never enter a circle.
- **Rules decide.** Every calculation is a plain, tested rule. There is no AI in this build.
- **Works offline** once it has loaded.

## Repository

| Folder | What it holds | State |
| --- | --- | --- |
| `apps/web` | React web app, installable and offline | Working, with sample data |
| `apps/ios` | iOS app | Being built |
| `apps/relay-worker` | Encrypted relay for circles (Cloudflare Worker) | Planned |
| `apps/relay-docker` | The same relay for self-hosting | Planned |
| `packages/engine` | Readiness rules: days of cover, gaps, weekly tasks, label dates | Working |
| `packages/vault` | Private data types and storage interface | Types and backup reader; encryption planned |
| `packages/share` | The only bridge from private data to a circle | Working |
| `packages/circle` | Circle events, roles and merge rules | Working; signing and encryption planned |
| `packages/protocol` | What a relay may see and store | Envelope and padding |
| `content` | Rule packs, guides and common products | Drafts |

Start with [docs/architecture.md](docs/architecture.md) before changing anything that touches private data.

## Develop

Needs Node 22 or newer.

```sh
npm ci
npm run dev     # web app on http://localhost:5173/nestbrella/
npm run check   # types, tests and production build
```

## Licence

Not chosen yet. The proposal is Apache-2.0 for the apps and packages, AGPL-3.0 for the relays, and CC BY 4.0 for guides and rule packs. Until a licence file is added, normal copyright applies.
