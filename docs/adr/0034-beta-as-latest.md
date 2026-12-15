# ADR 0034: The current beta is the `latest` version on npm

## Status

Accepted on 2026-12-15 by owner decision. Replaces the tag policy of [ADR 0017](0017-mit-beta-publication.md).

## Context

npm assigned `latest` to `0.1.0-beta.1` at the first publication, and that tag cannot be removed. Installing without a tag therefore gave the oldest version, including a vulnerable `ws` in `next-plugin`.

## Decision

- All nine packages are released together as `0.1.0-beta.3` with `publishConfig.tag: latest`.
- The release script also moves `beta` to the same version. npm trusted publishing cannot move tags, so the script prints the commands when npm refuses.
- The version keeps its `-beta` suffix. This is not a stable release, and documentation continues to say so.

## Consequences

Documentation installs packages without a tag. Every published beta becomes the default version, so the release checks in [releasing](../releasing.md) apply to all users at once.
