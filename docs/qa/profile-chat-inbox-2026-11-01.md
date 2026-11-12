# Profile interests, chat edits and inbox read-all — 2026-11-01

## Changes

- `interestCards` was listed as a supported field but was omitted by
  `sanitizeProfileForFirestore`. It now uses the shared card sanitizer, reaches
  the Rust save payload and survives unrelated profile saves. Empty cards can
  still be cleared explicitly. The card editor also includes a typed draft when
  saving, without requiring a separate plus tap. Profile writes and late results
  are guarded against account changes.
- Both chat screens now merge a pending local edit over older subscription
  frames. Acknowledged edits clear the overlay; failures restore the original
  message without rolling back newer local edits or reactions. Cached history
  updates include edits to older messages, not only the latest message. Successful
  Rust mutations trigger a local refetch instead of waiting for SSE fallback
  polling. The draft stays in the editor until success and is not cleared if the
  user has moved to another room or continued changing it.
- Message edits require a connection because the server enforces a five-minute
  deadline. A delayed offline queue must not silently exceed that deadline.
  Server sender ownership and the existing deadline remain authoritative.
- Read-all updates visible rows and the unread badge optimistically, coalesces
  repeated taps and restores the existing server state on error. Newly arriving
  notifications remain unread during the pending operation. Only a new query
  started after acknowledgement can remove the local overlay, preventing older
  responses from flashing the unread state back. Reading a face-verification
  reminder does not complete verification or alter its required status.

## Verification

80 tests passed across profile/chat/inbox regression tests, profile photo editor,
music/filter regressions, notification cache/read outbox, owner profile sync and
notification tap interactions. The music/filter test fixture was updated to supply
the university value already used by that screen; production filters were not
changed by this task. Animation-runtime and Android configuration checks passed.

The new tests execute the actual sanitizer, Rust save-payload builder and screen
handlers with controlled storage/network fixtures. They verify immediate display,
stale frames, rejection, account changes, expiry and draft retention. They do not
claim a live user's interests were written to production or that device latency
was measured. No guessed interests or production test notifications were added.
Values never submitted by the old client must be entered/saved again by the user.

Release artifacts and test log: `artifacts/playstore-release-20261101/`.
Android release target: 3.1.22 (114), Open testing (`beta`). Version 113 was already
present on Play when checked; its binary is superseded for this task. The app's
global forced-update policy and Production track are not changed by this task.

Physical-device verification of the latest three fixes remains pending.
