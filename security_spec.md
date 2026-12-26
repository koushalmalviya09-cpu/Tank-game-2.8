# Tank Rush! Security Specification

## Data Invariants
1. **Default-Deny & Zero-PII Public Profiles**: Unknown paths are denied. `playerProfiles` stores only non-PII game metadata (`uid`, `displayName`, `displayNameLower`, `photoURL`, `loadoutId`, `hullColor`, `upgrades`, `online`, `searchable`, `currentRoomCode`, `lastSeen`). Emails, phones, and addresses are never stored.
2. **Owner-Only Subcollections**: `/users/{uid}`, `/users/{uid}/friends/{friendUid}`, and `/users/{uid}/recentPlayers/{peerUid}` are readable, listable, writable, and deletable strictly by `request.auth.uid == uid` with verified email on writes and `ownerId == request.auth.uid` checked against `resource.data` on list queries.
3. **Fair Tank Upgrades**: Every `upgrades` map strictly requires keys `['armor', 'speed', 'damage', 'reload']`, integer values in `0..4`, and total sum `<= 8`.
4. **Tiered Participant Actions**:
   - `friendRequests`: Only `fromUid` or `toUid` can `get`, `list`, or `delete`. Creation requires `fromUid == request.auth.uid`, `toUid != request.auth.uid`, and `status == 'pending'`. Recipients can only change `status` (`accepted`/`rejected`) and `updatedAt`. Senders can only change `status` (`cancelled` or re-`pending` after non-accepted), `expiresAt`, and `updatedAt`.
   - `teamInvites`: Same participant isolation. `teamSize` must be `2` or `4`, `mapId` in `['desert', 'alpine', 'valley']`, `roomCode` matching `^[A-Z0-9]{4,8}$`.
5. **Path Variable & Payload Size Hardening**: Every single-doc operation validates `isValidId(id)` (`^[a-zA-Z0-9_-]{1,128}$`). Every string enforces explicit `.size()` bounds. Timestamps enforce `request.time`.

## Adversarial Test Payloads ("Dirty Dozen")
1. Unauthenticated read of `/users/victimUid` → **Denied**.
2. User A writing `upgrades: { armor: 4, speed: 4, damage: 4, reload: 4 }` (sum 16 > 8) → **Denied**.
3. User A injecting shadow field `coins: 99999` into `/users/userA` → **Denied** (`hasOnly`).
4. User A spoofing `fromUid: "victim"` when creating `/friendRequests/req1` → **Denied**.
5. User A sending friend request to self (`toUid == fromUid`) → **Denied**.
6. User B (unrelated 3rd party) listing `/friendRequests` without `fromUid/toUid` constraint → **Denied**.
7. Recipient User B editing `fromName` or `toUid` while accepting a friend request → **Denied** (`affectedKeys().hasOnly`).
8. Unrelated User C deleting `/teamInvites/inv1` → **Denied**.
9. Attacker sending `teamInvites` with `teamSize: 16` or invalid `roomCode: "../../bad"` → **Denied**.
10. Attacker setting `photoURL: "javascript:alert(1)"` → **Denied** (requires empty or `https://`).
11. Attacker creating doc with 500-char poisoned ID `/playerProfiles/aaa...` → **Denied** (`isValidId`).
12. Attacker forging `createdAt` in the year 2099 or `expiresAt` > 24h in the future → **Denied** (`request.time` check).
