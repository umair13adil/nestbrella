# iOS app

A native SwiftUI app for iPhone, iOS 17 or later. It works without an account or a signal, and it has no networking code, analytics or AI.

## Run it

Open `Nestbrella.xcodeproj` in Xcode 16 or later and press Run. To run it on your own iPhone, choose your team under Signing & Capabilities. No other setup is needed.

The simulator has no camera. Debug builds show practice products in **Scan to add** and a practice shelf in **Look around**, so every screen can still be tried.

## How it is organised

| Folder | What is in it |
|---|---|
| `Core/` | Swift package with no user interface: storage, readiness rules, circle state and the sharing gate |
| `Nestbrella/App` | App state, keys, theme and wording |
| `Nestbrella/Screens` | Today, Supplies, Plan, Circle, event mode and settings |
| `Nestbrella/Camera` | Scanning and Look around |
| `UITests` | A walk through the main screens |

The rules in [`docs/architecture.md`](../../docs/architecture.md) apply here too. Rule packs, products and guides are bundled straight from [`content/`](../../content), and the core tests run the shared [`vectors.json`](../../packages/engine/vectors.json).

```bash
cd apps/ios/Core && swift test
```

## Privacy

- The plan is encrypted with AES-GCM. The key stays in this phone's Keychain, and the file is left out of phone backups.
- `NestCircle` cannot import the vault. Anything for a circle has to pass through `NestShare`, which shows a preview and needs a confirmation.
- Camera pictures are read by the phone and never kept. A box label holds only a random code.
- Location is read only while the outdoor view or a place question is open. It is not stored unless you share it.

## Not built yet

- **Real circles.** The circle is a made-up building on the phone, and nothing is sent. It will use the relay when that is ready.
- **Medicines, IDs and cash.** These need a separate locked vault.
- **A desk for circle leads**, and languages other than English.
