# OneCorp Firestore Security Specification

## 1. Data Invariants
1. All application data is stored exclusively under `/users/{uid}/data/{key}`.
2. Every other Firestore path is denied by default (`match /{document=**} { allow read, write: if false; }`).
3. Only the authenticated owner (`request.auth != null && request.auth.uid == uid`) may read, list, create, update, or delete documents under `/users/{uid}/data/{key}`.
4. Document IDs `{key}` are strictly restricted to the 10 allowlisted OneCorp state keys (`tasks`, `drafts`, `expenses`, `watch`, `duties`, `fitness`, `episodes`, `memory`, `showPlates`, `dutyRan`).
5. Every document strictly enforces `ownerId == request.auth.uid`, `key == {key}`, exact allowed keys (`ownerId`, `key`, `value`, `createdAt`, `updatedAt`), immutable `ownerId`/`key`/`createdAt` on updates, and server-side timestamps (`request.time`).
6. Every `value` is type-checked and size-bounded according to its `key` (bounded lists/maps/strings/bool).

## 2. The "Dirty Dozen" Attack Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read**: `GET /users/uidA/data/tasks` with `auth = null`.
2. **Cross-user read**: `GET /users/uidB/data/tasks` as `uidA`.
3. **Cross-user write**: `CREATE /users/uidB/data/tasks` as `uidA`.
4. **Owner spoofing on create**: `CREATE /users/uidA/data/tasks` with `ownerId: "uidB"`.
5. **Shadow / ghost field injection**: `CREATE /users/uidA/data/tasks` including extra key `isAdmin: true`.
6. **Unlisted key injection**: `CREATE /users/uidA/data/arbitrary_key` with `key: "arbitrary_key"`.
7. **Key mismatch**: `CREATE /users/uidA/data/tasks` with `key: "drafts"`.
8. **Type poisoning (`memory` as string)**: `CREATE /users/uidA/data/memory` with `value: "not-a-map"`.
9. **Oversized array DoW**: `CREATE /users/uidA/data/duties` with `value` list of 31 items (limit 30).
10. **Immutable field tampering on update**: `UPDATE /users/uidA/data/tasks` modifying `createdAt` or `ownerId`.
11. **Client-forged timestamp**: `UPDATE /users/uidA/data/tasks` with `updatedAt` != `request.time`.
12. **Out-of-scope collection access**: `CREATE /public/notes` or `GET /users/uidA/secrets/keys`.
