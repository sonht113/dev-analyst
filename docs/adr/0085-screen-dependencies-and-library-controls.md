# 0085 · Screen dependencies, library controls and mutation traces

Accepted · 2026-12-24

## Context

A single named import of a shared control can lead the screen analyzer to load an entire component library. The file limit can then exclude a form's service. The component library may create the actual DOM node internally. Saved submit handlers, mutation wrappers and path builders further separate that control from the request.

## Decisions

Keep the existing file, byte, traversal, AST and time limits. For screen descriptions and test target discovery, propagate the names requested from a module. Narrow only named re-exports and type declarations in modules without executable statements. Follow type references and aliases. Merge additional requests for names from later consumers and cycles. Revisit deferred edges while counting each parsed source once. Use the full module for roots, namespace imports and ambiguous structures. Leave standalone whole-project analysis and edit checks unchanged. Retain hashes and missing resolution candidates for the traversed dependencies.

Extend ref-based React instrumentation to direct Ant Design Button imports. Skip ambiguous bindings and explicit links. Use the existing ref composition and require a native button before reporting a verified source. The location identifies the JSX that receives the ref, which can be inside a shared wrapper. A handler in a parent component needs separate evidence.

Extend [form tracing](0084-submit-controls-and-request-forwarding.md) to saved React Hook Form submissions and up to four local forwarding layers for a React Query mutation. Walk the called function body with the action's bounded traversal. Keep branch conditions, service locations and parameter placeholders. Use inferred evidence for forwarded relationships. Exclude nested declarations without a call. Resolve simple relative path templates from local constants and arrow functions without substituting runtime data. Default fetch to GET only when a string path is known and options cannot set the method.

## Limits

A complete traversal covers the requested static scope. Unrequested exports can have runtime effects. Dynamic imports, package internals and actual server responses remain outside this scope. A ref returning a handle, an anchor or a different element cannot establish a button mapping. Ambiguous wrapper logic and arbitrary path expressions can still leave an endpoint unresolved.
