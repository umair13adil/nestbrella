# Nestbrella

**Ready at home. Ready together.**

Nestbrella is a free, open-source app that helps a household get ready for ordinary disruptions, such as power, water and phone cuts, storms and short supply gaps. It starts with one home. Neighbours can join in later, if they want to.

[Mission](#our-mission) · [Vision](#our-vision) · [Purpose](#why-it-exists) · [Status](#where-the-project-is-today) · [Join in](#come-and-build-it-with-us) · [Build your own version](#build-a-version-for-your-community) · [Licences](#licences)

## Our mission

Help every household get ready for ordinary disruptions, one small task at a time, and help neighbours look out for each other without giving up their privacy.

## Our vision

When the power, water or phones go down, every home has a plan and every street knows who needs help.

## Why it exists

Most homes have good intentions and a half-remembered list. Most streets have a group chat that fills with rumours just when people need clear answers. Nestbrella is meant to replace both with something calm and useful:

- **For a household:** see how many days your water, food and power would last, and fix one gap in about 15 minutes a week.
- **For a street or building:** see who is OK, who needs help and who can offer it, without anyone handing over a list of what they own.
- **For communities everywhere:** open code and guidance that anyone can check, translate and adapt.

### What we promise

- **Home first.** The app is fully useful to one household. Joining a circle of neighbours is always optional.
- **Private by design.** No account and no tracking. Supplies, medicines, documents, cash, private contacts and who lives in your home never enter a circle.
- **Days, not scores.** You see "1.25 of 3 days of water" and how it was worked out, never a doom score.
- **Rules you can check.** Plain, tested rules do the maths. The app never depends on AI.
- **Calm.** No fear, no threat feed and no open chat.

## Where the project is today

Nestbrella is at an early stage and is **not ready to rely on in an emergency**.

| Part | Folder | State |
| --- | --- | --- |
| Shared rules for readiness, sharing and circles | [`packages`](packages) | Working and tested |
| Web app | [`apps/web`](apps/web) | Live, with sample data |
| iOS app | [`apps/ios`](apps/ios) | Being built |
| Circle server (relay), hosted or run by you | [`apps/relay-worker`](apps/relay-worker), [`apps/relay-docker`](apps/relay-docker) | Built and tested. No app connects to it yet |
| Rates, tasks and common products | [`content`](content) | Drafts, not yet reviewed by an expert |
| Encryption of private data and circle messages | | Not built yet |

Try the web app at <https://umair13adil.github.io/nestbrella/>. The public community map, with example areas, is at <https://umair13adil.github.io/nestbrella/#/map>.

Real circles will not open until encryption is built and someone independent has reviewed it. Nestbrella is a planning aid, not an emergency service. In an emergency, call your local emergency number.

## Come and build it with us

This is an open invitation. You do not need to write code, and you do not need permission to start.

| If you are | You could |
| --- | --- |
| A neighbour or community organiser | Tell us what goes wrong on your street during an outage, and what would have helped |
| A translator | Offer a language, or check that safety wording is clear to a native speaker |
| A preparedness, health or emergency professional | Review our rates and tasks, and point us to better sources |
| A designer or accessibility tester | Tell us what is hard to read, reach or understand |
| A developer | Fix a bug, add a test, or improve the web app, iOS app or relay |
| A security or privacy specialist | Challenge the [architecture](docs/architecture.md) before real circles open |

**[Open an issue](https://github.com/umair13adil/nestbrella/issues/new)** to say hello, share an idea or offer help. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to make a change.

## Build a version for your community

A coastal town, a mountain village and a city tower block need different things. You are welcome to copy Nestbrella and make it yours, whether you are a neighbourhood group, a charity, a school or a city.

1. **[Fork the repository](https://github.com/umair13adil/nestbrella/fork).**
2. **Adapt the guidance.** Copy [`generic-metric.json`](content/rule-packs/generic-metric.json) and set the daily rates, target days and tasks that suit your area. Give a source for each rate, and keep `"reviewed": false` until a qualified person has checked it.
3. **Adapt the products.** Add local foods and their names to [`common.json`](content/products/common.json).
4. **Give it your own name and logo,** so people know who runs the version they are using.
5. **Tell us about it.** Open an issue with a link. If your change would help others, send it back as a pull request.

You can already [run your own circle server](apps/relay-docker) to try it, but no app connects to one yet.

Whatever you change, please keep the privacy promise: a household's private lists stay on its own device. The [architecture guide](docs/architecture.md) shows where that line is drawn in the code.

## For developers

You need Node 22 or newer.

```sh
git clone https://github.com/umair13adil/nestbrella.git
cd nestbrella
npm ci
npm test            # the shared rules
npm run typecheck
npm run dev         # the web app, on http://localhost:5173/nestbrella/
```

| Package | What it does |
| --- | --- |
| [`engine`](packages/engine) | Works out days of cover, gaps and weekly tasks |
| [`vault`](packages/vault) | Defines private data and how it is stored |
| [`share`](packages/share) | The only bridge from private data to a circle |
| [`circle`](packages/circle) | Circle events, roles and merge rules |
| [`protocol`](packages/protocol) | What a relay may see and store |

Read [docs/architecture.md](docs/architecture.md) before changing anything that touches private data.

## Licences

You may use, change and share Nestbrella, including for your own community version, under these licences:

| Part | Licence | In short |
| --- | --- | --- |
| Apps, shared packages and everything not listed below | [Apache-2.0](LICENSE) | Use and adapt it freely, and keep the notices |
| Relay server: `apps/relay-core`, `apps/relay-worker` and `apps/relay-docker` | [AGPL-3.0](apps/relay-worker/LICENSE) | If you run a changed server for others, share its code with them |
| Guides, rule packs and product data: `content` | [CC BY 4.0](content/LICENSE) | Translate, print and adapt it, with credit |

The short descriptions are only a guide. The licence files are what count.
