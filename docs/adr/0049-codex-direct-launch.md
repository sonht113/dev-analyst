# 0049. Direct Windows Codex launches and AI status

Accepted 2026-12-17. This updates [ADR 0048](0048-windows-codex.md) for Windows execution and [ADR 0036](0036-ai-status-line.md) for both providers.

## Decision

Use the native Windows x64 CLI in place. [CreateProcessAsUser](https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/nf-processthreadsapi-createprocessasuserw) opens the executable in the launcher's security context by default. The child still runs under a restricted token, low integrity, child-process policy and a kill-on-close job. Keep the CLI sandbox and existing JSONL and source validation rules. The installed file and its ACL stay unchanged.

The previous approach copied 389,464,880 bytes per request on the test installation. Sharing a writable CLI home or a long-lived Codex session would also share mutable state across requests. Reuse only the following in process memory.

- Cache one compiled launcher, keyed by the SHA-256 of the exact C# input and the resolved system compiler identity. Write the cached bytes into a new private request directory each time.
- Cache up to 16 successful version and capability checks, keyed by that launcher key, canonical CLI path, volume, file ID, size, last-write time and change time. Concurrent callers share work. A cancelled waiter releases its own slot. If the owner is cancelled, another caller may retry once within its deadline. Failed checks leave no cached result.
- Keep login checks, account snapshots and inference per request. The current session's file login must still be private, unlinked, bounded and nonempty. Replacing it after the login check requires a new request. Credentials, prompts and inference results never enter these launch caches.

Node checks the executable on each invocation. Before creating the child, the launcher opens the path components without delete sharing, rejects reparse points, and holds the image without write or delete sharing. It compares the actual handle with Node's identity. This limits replacement races on local NTFS. Installation, the local user, compiler and administrators remain trusted. Identity checks do not authenticate a publisher. Updates must still pass the pinned version and capability checks.

Before inference the launcher checks that the restricted token cannot read each source file in the validated request snapshots, including files with independent access lists. A request-local path list stays outside the child's home. This is a bounded check. Other files explicitly shared with the token's groups may be readable. Keep the checkout private.

## AI status

The bridge retains `ready` for eligibility to dispatch. The optional `verification` field distinguishes `login-detected` from `inference-verified`. A login check costs no model call. Only a successful, validated response from the active provider marks inference verified. Locally filtered translation input, cached reads and edits pinned to a different provider cannot do that. Changing the selection, manually checking again or reporting provider unavailability clears the previous evidence. A confirmed response is evidence for that provider in this session. Other models, quota and future requests remain unverified.

## Validation

See [testing](../testing.md) and [progress](../progress.md) for sandbox regression coverage and the separate live check.
