# ADR 0039: Feature components in the standalone Japanese React example

Status: Accepted, owner-requested, 2026-12-16.

## Context

The owner requested a more realistic frontend structure in `examples/react-ja` to exercise component ownership and cross-file analysis. Existing routes, mock HTTP services, authentication and cart state already provide business workflows, but the dashboard, catalog, orders and checkout pages combine their handlers and presentation in large files.

## Decision

Keep the independent npm consumer and existing service contracts. Introduce `layouts/` for the application shell, header, sidebar and breadcrumbs. Lazy-load authenticated route pages within the shell's Suspense boundary. Keep login and route guards synchronous.

Group the four main workflows under `features/`. Pages compose typed components; catalog, order-list and checkout hooks own request/state/navigation coordination. Shared context owns authentication/cart state, services own HTTP calls, and utilities own formatting/pricing. Components retain concrete JSX and named callbacks so source ownership and cross-file relationships can be inspected. Other smaller pages retain their existing implementations.

The catalog now offers card and table views sharing the same stock-aware action component and cart context. This creates two real render paths for identical business constraints. The shell adds a skip link, breadcrumbs and contained horizontal scrolling for wide tables.

## Verification and limits

The example has independent Vitest and Playwright commands; root workspace membership and active package/test scopes do not change. Unit checks cover stock limits in both catalog views and order action permissions. Browser checks exercise checkout, coupon totals, order shipping, staff route guards, empty/error/retry states, mobile width and exact source ownership of the nested catalog action. Production assets are scanned for inspector markers and workspace paths.

These checks validate the example against its installed npm plugin, not unpublished library changes. AI remains disabled; no translation quality, live inference, complete mapping coverage or product-wide completion is claimed. The in-memory API still resets on server restart and exists only in development; production preview has no backend.
