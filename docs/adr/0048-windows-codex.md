# 0048. Native Windows Codex CLI

Accepted 2026-12-17. This extends the platform support in [ADR 0043](0043-cli-provider-routing.md) to Windows x64. The provider choices, consent, routing, budgets and reviewed edit protocol stay the same.

## Decision

Use native `codex.exe` 0.177.4 with a ChatGPT file login. [ADR 0050](0050-codex-diagnostics.md) adds 0.177.3 for Windows x64. The Windows adapter requires a trusted installation, private local NTFS project and temporary directories, and the x64 .NET Framework compiler. It rejects batch wrappers. Discovery, login checks and inference all run with Windows restrictions. There is no unrestricted fallback.

AppContainer blocked the DOS path resolution that the native CLI needs to open its private home. Changing system access lists would affect other processes. The launcher instead uses a [restricted token](https://learn.microsoft.com/en-us/windows/win32/api/securitybaseapi/nf-securitybaseapi-createrestrictedtoken) with [low integrity](https://learn.microsoft.com/en-us/windows/win32/secauthz/mandatory-integrity-control). This enforces a second access check and prevents writes to ordinary medium-integrity files.

- [ADR 0049](0049-codex-direct-launch.md) replaces per-request compilation and executable staging. Windows runs the installed CLI in place, reuses launcher bytes and verified capabilities, and checks the source files included in the current request.
- Each launch gets a fresh SID and private writable home. The restricting list also includes RESTRICTED, Users, Everyone and the current logon SID for Windows runtime files, volume access and DNS. The launcher checks that this token cannot list the workspace or request directory, or read the original login. It rejects reparse points in the login directory and file. The CLI can still read files explicitly shared with these groups. Use private inherited permissions throughout the project. The checks cover the roots, login and selected source files. Other descendants with custom permissions require separate review.
- Use `auth.json` under the session's `CODEX_HOME` when set, or `%USERPROFILE%\.codex` otherwise. The directory must be an absolute local path inside the user profile and outside the project. Reject redirected paths and unavailable accounts. The private CLI environment never inherits the original `CODEX_HOME`.
- Only login checks and inference receive a read-only, ACL-protected snapshot of the chosen login, bounded to 64 KiB and opened with delete-on-close. Login refresh belongs to the normal CLI. The launcher strips its internal paths before creating the child. Projects, the CLI installation, the current user, system binaries and local administration remain trust boundaries.
- A [process attribute list](https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/nf-processthreadsapi-updateprocthreadattribute) restricts inherited handles to the three pipes, blocks children and attaches a single-process kill-on-close job at creation. The Node deadline covers compilation and execution. Shell execution, user configuration, hooks, tools and Code Mode hosting stay disabled. The JSONL decoder permits one exact disabled-host notice before the turn on Windows. Unexpected events still stop processing.
- The restricted CLI could not refresh its catalog with the Windows certificate store alone. A read-only PEM file containing Node's bundled public roots supplies `CODEX_CA_CERTIFICATE`. TLS verification stays enabled. Private enterprise roots are outside this configuration.
- As on macOS, the provider needs network access and receives only the permitted request payload from DevAnalyst. Source changes require separate approval in the review UI.

## Verification

[Testing](../testing.md) covers the Windows executable fixture, routing, cancellation and browser behavior. The fixture uses a synthetic login and controlled answers. Live account results are recorded separately in [progress](../progress.md).
