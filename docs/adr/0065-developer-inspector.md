# 0065. Keep the inspector focused on developers

Accepted on 2026-12-21 by owner direction. Updates [the analysis switch](0016-floating-analysis-toggle.md) and the browser experience described in [manual QA](0042-manual-qa.md).

## Decision

The IDE opens Overview directly. Its other tabs are Business, Source and AI Chat. Remove the role picker, manual test cases, draft actions and the QA model selector from the browser. The compact and classic views keep visibility, business flow and API impact. No other role is planned. The demo application's reviewer and viewer roles are independent of inspector controls.

Read window placement and size from the existing preference key, ignoring the previous role. Subsequent layout writes omit that field. Retain the existing shared model schema, component protocol and provider contracts for compatibility. The inspector no longer initiates QA requests.

The analysis switch occupies a 32 px square in a viewport corner. Dragging or using arrow keys changes the corner. Dismissing it frees that area for the host application while preserving the analysis state. Keyboard focus restores it even when analysis is off. The IDE footer reuses the same button with its full label. Placement and dismissal are local to the document.

The pinned panel tracks the presence of the HTML boolean attribute `disabled` and the separate value of `aria-disabled`. The panel must distinguish an empty attribute from an absent attribute when deciding whether to refresh. This observation is separate from evidence about the source expression.
