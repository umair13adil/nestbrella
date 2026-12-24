# Contributing to Nestbrella

Thank you for helping. Ideas, translations, corrections and code are all welcome, and so are first-time contributors.

## Start with an issue

[Open an issue](https://github.com/umair13adil/nestbrella/issues/new) for a bug, an idea, an offer to translate, or a problem from your own community. Please do this before a large change, so we can agree on the direction first. Small fixes can go straight to a pull request.

Issues are public. Do not include real addresses, phone numbers, supply lists or anything that identifies a household.

## Make a change

1. Fork the repository and create a branch.
2. Run `npm ci`. You need Node 22 or newer.
3. Make one focused change, with a test if it changes behaviour.
4. Run `npm test` and `npm run typecheck`.
5. Open a pull request that says what changed and why.

## Change safety guidance

Rates and tasks live in [`content/rule-packs`](content/rule-packs).

- Link a source for every rate. If a number is an estimate, say so.
- Leave `"reviewed": false` until a qualified person has checked the pack.
- Have safety wording in another language checked by a fluent speaker.
- Never add a guessed emergency number. People enter their own.

## Protect privacy

Read [docs/architecture.md](docs/architecture.md) first. Private household data reaches a circle only through `packages/share`, and the tests enforce this. We will not accept tracking, advertising or a readiness score.

If you find a security problem, do not publish the details. Open an issue that says only that you have a security report, and a maintainer will arrange a private way to receive it.

## Be kind

Be patient, respectful and practical. People come here from many countries and with different levels of experience.

## Licences

Your contribution is shared under the licence of the part you change, as listed in the [README](README.md#licences).
