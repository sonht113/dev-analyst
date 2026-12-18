# 0052. Business tab and source-backed flows

Accepted on 2026-12-18 for the beta.8 IDE preview.

## Context

A developer can select one button, a form or an entire page. A single sequence connecting unrelated handlers could imply that one action triggers another. AI explanations can be incomplete or unavailable.

## Decision

The Business tab keeps the AI explanation of the selection separate from the diagram. The diagram uses the existing component controls request. It matches a selected JSX range by file and position. Component scope includes analyzed descendants and automatic effects, with one diagram per independent action. A container with children but no local actions defaults to the named component scope, with an explicit notice. Controls related only by possible shared state are excluded. The UI displays available conditions, immediate effects, completion, error and cleanup groups. Missing branches stay absent. A step reveals its expression and source position and can use existing guarded editor navigation.

The diagram is inferred from static source. It includes analysis time, reuse information and partial or ambiguous scope notices when available. Zoom and pan are local, the expand control uses the IDE window, and the view resets with the selection. The classic layout retains its existing separate sections.

An expanded container's opted-in AI explanation and follow-ups can include up to 12 additional mapped handler, restriction and navigation findings within that JSX range in the same file and component. Only positive non-private inspection origins are eligible. The existing 24-finding total, source validation, provider permissions and read-only controls remain in force. The cache version for selected explanations changes. Opening the diagram or changing its scope does not send the graph to a provider or extend edit permissions.

## Consequences

Dynamic dispatch, unsupported code, ambiguous instances and analysis limits can leave gaps. The diagram represents possible source paths. It cannot confirm runtime execution, the success of a request or a sequence between independent actions. See the [user guide](../inspector-ui.md#nghiệp-vụ) and [testing policy](../testing.md).
