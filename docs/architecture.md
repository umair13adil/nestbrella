# Architecture

## Two tiers and one gate

```
packages/vault    private data types and storage
      |
packages/engine   readiness rules (pure functions)
      |
packages/share    the only bridge: draft -> preview -> confirm -> release
      |
packages/circle   events, roles, merge rules   (no imports from the packages above)
      |
packages/protocol envelope that a relay may see (no imports at all)
```

`packages/share/test` fails if `circle` or `protocol` imports anything from the private side.

These never leave the device: supplies and amounts, medicines, documents, cash, private meeting points, private contacts, and who lives in the home. A circle may receive only what `packages/share` builds, and `release()` throws on any field that is not on its list.

## Rules every client must follow

1. **Days of cover** = usable quantity ÷ (people × daily rate). Expired items count as zero. Display rounds down to 0.05.
2. **Task order** is tier, then cover against target, then minutes, then cost. No hidden weights and no combined score.
3. **A week** takes tasks from the top until 15 minutes are used, three at most.
4. **Label dates** that could mean two days are always asked about.
5. **An OK goes stale** after 12 hours. A need stays open until its household changes it.
6. **A place** is added by the sender each time, goes to leads and responders only, and expires after 12 hours.
7. **Medical requests** are sealed to leads and responders.
8. **The emergency number** is typed by the user. The app never guesses it.

`packages/engine/vectors.json` holds expected results for rules 1 and 4. An implementation in another language, such as Swift, should run the same file. The rates and task rules are data, in `content/rule-packs`.

## Not built yet

- Encryption of the vault at rest. Until it exists, the web app does not accept IDs, medicines or cash.
- Signing and encryption of circle events (`sig` and `prev` are empty). Until they exist, circles are simulated on one device.
- The connection between the apps and a relay. Both relays exist and store only `RelayEnvelope` from `packages/protocol`: padded ciphertext, never names, roles or statuses. See [relay-protocol.md](relay-protocol.md).

An independent review of the circle protocol is needed before real circles open.
