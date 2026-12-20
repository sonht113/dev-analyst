# ADR 0061 — DevAnalyst npm organization scope

Accepted on 2026-12-20 at the owner's request after creation of the `devanalyst` npm organization. This supersedes the personal scope in [ADR 0017](0017-mit-beta-publication.md).

The nine active libraries use `@devanalyst/<directory>` in package manifests, public imports, CLI output, examples and release tooling. Internal dependencies keep `workspace:*` and pnpm resolves them to exact versions when packing. The root, playgrounds and independent example stay private.

The product name, CLI command, configuration file, MIT license and GitHub repository stay unchanged. The npm organization and GitHub repository owner are separate identities.

Existing `@sonht113/*` releases retain their names and history. The new names require a separate publication and package-specific publishing permissions. See the [migration and release procedure](../releasing.md#npm-scope-migration). This change grants no permission to publish, deprecate or remove packages.
