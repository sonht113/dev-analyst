# ADR 0019 — Automated npm releases through trusted publishing

Status: accepted by explicit owner request. This supersedes ADR 0017's "no automated release pipeline" restriction for the publication mechanism only.

## Context

Manual publication from a developer machine requires an npm one-time password for every run. An agent cannot complete it, and a short-lived code can expire partway through publishing eight or eleven packages. Long-lived publish tokens that bypass 2FA would sit on a workstation or in CI secrets.

## Decision

- `.github/workflows/release.yml` publishes through [npm trusted publishing](https://docs.npmjs.com/trusted-publishers). GitHub Actions OIDC (`id-token: write`, GitHub-hosted runner, `environment: npm`) replaces tokens and OTPs. npm generates provenance automatically for this public repository.
- A release starts only when a **`vX.Y.Z[-prerelease]` tag is pushed on a commit already in `master`**. Pushing the tag is the owner's explicit publication decision. A manual `workflow_dispatch` run is always a dry run.
- The job runs lint, typecheck, unit/integration tests and package verification before publishing. Browser E2E stays in the regular CI workflow, which also runs for the tag push.
- `scripts/publish-packages.mjs` packs each package with pnpm, so `workspace:*` becomes the exact release version. It uploads with npm CLI 11.21.0 (≥ 11.5.1 is required for OIDC). Packages whose version equals the tag are published in dependency order with their `publishConfig.tag`. Versions already on npm are skipped, so a failed run can be re-run. Any other unpublished version fails the run. Prereleases cannot go to `latest`.
- No npm token is stored in the repository or in GitHub secrets.

## Owner setup (once per package, on npmjs.com)

Package → Settings → Trusted publishing → GitHub Actions: organization/user `sonht113`, repository `dev-analyst`, workflow filename `release.yml`, environment `npm`. npm does not validate this on save, and a new configuration expires if its first publish does not succeed within 2 days. After a verified publish, set Publishing access to "Require two-factor authentication and disallow tokens"; OIDC publishing is unaffected.

## Not verified yet

Before the first tagged run, the tarball upload path was exercised only as a local `--dry-run`. The OIDC exchange and provenance can only be proven by a real GitHub Actions publish. Record its result in `docs/releasing.md`.
