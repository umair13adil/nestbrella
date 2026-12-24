# Relay protocol, version 1

A relay passes encrypted messages between the devices of one circle, and keeps them for devices that are offline. Losing a relay costs convenience only: every member holds a copy of the circle.

**Status:** both relays implement this. The message types and the signing text are in [`packages/protocol`](../packages/protocol/src/wire.ts). No app uses it yet. It needs an independent review before real circles open.

## What a relay can see

| It can see | It can never see |
| --- | --- |
| A random circle ID | Names, homes, roles, statuses, offers, broadcasts, places |
| One random public key per device, made for this circle alone | Which person or household a key belongs to |
| Which keys may admit others (`approver`) | The circle's encryption keys, or the invite link's secret |
| When messages arrive, and which of three sizes they have | What kind of message it is |
| IP addresses, while a device is connected | Anything in the private vault |

The relay writes no addresses and no request logs. Arrival times are stored to the minute. The host's network provider, and Cloudflare for the Worker, still handle addresses themselves.

`approver` is only an admission right on the relay. **Clients must not read it as a role.** Each device checks roles itself in the signed membership log.

## Connecting

Open a WebSocket to `/v1/circles/{circleId}/ws`. The circle ID is 22 to 64 characters of base64url, from at least 16 random bytes. Every message is JSON with a type `t`. Add an `id` to a request and its reply carries the same `id`. Unknown fields are refused.

1. The relay sends `challenge` with a `nonce`.
2. The device signs this text with its Ed25519 relay key and sends `auth` with `key` and `sig` (base64url):
   ```
   nestbrella-relay-v1\n{host}\n{circleId}\n{nonce}
   ```
   `host` is the host and port the device connected to. Including it stops one relay from passing another's challenge on.
3. The relay sends `ready` with a `standing` of `none`, `pending` or `member`. It sends `ready` again whenever that changes.

A device must create a new relay key for every circle. It must not reuse the key that signs circle events.

Send the plain text `ping` to keep the connection open. The answer is `pong`.

## Requests

| Who | Message | Effect |
| --- | --- | --- |
| Anyone with the operator's token | `create {token}` | Creates the circle. This key becomes the first approver |
| Invite holder | `join {ticket, ciphertext}` | Leaves a sealed request for the approvers |
| Member | `push {epoch, ciphertext}` | Stores an event and sends it to connected members. The reply has `relaySeq` |
| Member | `pull {after}` | Returns events after a `relaySeq`, in pages. Repeat while `more` is true |
| Member | `get-snapshot` | Returns the newest snapshot, one message per part |
| Member | `welcomed` | Deletes the member's stored `welcome` |
| Member | `remove {key}` | Leaves the circle (own key). Approvers can remove any key |
| Approver | `invite {ticketHash, expiresAt, uses}`, `revoke-invite {ticketHash}` | Opens or withdraws an invite |
| Approver | `joins`, `approve {key, approver, welcome}`, `reject {key}` | Handles requests. `approve` also changes an existing member |
| Approver | `put-snapshot {sid, through, part, parts, epoch, ciphertext}` | Uploads a snapshot, parts in order |
| Approver | `close` | Deletes everything. The circle ID can never be used here again |

Every `ciphertext` and `welcome` is base64 and decodes to exactly 1, 4 or 16 KB (`pad` in `packages/protocol`).

### Joining

The invite link carries a secret after the `#`, which never reaches a server. Client and lead derive a `ticket` from it, and the lead registers only the ticket's SHA-256. A ticket gives the right to ask, and nothing more. After the two people compare their code, the lead sends `approve` with `welcome`: the circle key, sealed to the new device. The device stores it, then sends `welcomed`.

### Reading without gaps

- `relaySeq` rises by one for each event and is never reused.
- Live events can arrive before older pages. Move the cursor only past events you hold without a gap.
- `floor` is the last number that has been deleted. If your cursor is below it, load the snapshot first, then pull after its `through`.
- If the connection drops before the reply to a `push`, pull first and look for your ciphertext before sending again.

### Removing someone

`remove` cuts the key off at once. It does not change what that person can decrypt, so the lead's app must also create a new circle key, seal it to everyone who remains, and push with the next `epoch`.

## Limits

| Limit | Value |
| --- | --- |
| Pushes | 120 an hour per device, 3,000 an hour per circle |
| Any messages on one connection | 100 in ten seconds |
| Members | 1,000 devices |
| Invites | 30 days and 500 uses at most. The app's own rule is stricter: one use and 72 hours for a personal link |
| Waiting join requests | 50, deleted after 7 days |
| Stored events | 20,000 |
| Snapshot | 64 parts |

Events are deleted after 30 days, but only once a finished snapshot covers them. A full circle drops covered events early.

## Known gaps

- Web Push ("check your circle" with no content) is not built.
- A circle that everyone abandons is not deleted on its own. An approver has to close it.
- The relay can withhold or delay messages. Per-author sequence numbers reveal gaps, and QR, file and SMS do not depend on it.
