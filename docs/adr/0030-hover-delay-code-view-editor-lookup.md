# ADR 0030: Hover delay, colored code and editor lookup

## Status

Accepted on 2026-12-15 by owner request. Extends [ADR 0012](0012-developer-configuration-cli-editor.md), [ADR 0014](0014-interactive-hover-and-commerce-playgrounds.md) and [ADR 0025](0025-component-hover-card.md).

## Decision

### Hover delay

Plain hover waits before the popup opens: 2 seconds by default, set with `inspector.hoverDelayMs` (0–10000). A small ring next to the pointer fills during the wait.

- One wait covers a component. Moving to another component restarts it; leaving, clicking and Escape cancel it. Nothing is selected or requested until the popup opens.
- Moving within the component that the open popup describes does not wait again. The original behavior of closing the popup before waiting for another component is superseded by [ADR 0064](0064-hover-preview-click.md).
- Alt+hover, Alt+Click and inspection mode are deliberate and do not wait.
- The ring ignores the pointer, is hidden from assistive technology and does not animate when reduced motion is requested.

### Hover area

Every area of a component opens its popup, including padding and gaps between its parts. ADR 0025 limited the popup to text and controls because it opened at once; with the delay, users instead read the silence over padding as a fault. This replaces that rule.

- A gap belongs to the component that declares it, so the space between two cards describes their parent.
- While a popup is open, moving over padding of the same component leaves it in place.
- Beside an area taller than 240 px the popup could be far from the pointer, with other components in between. It then opens next to the pointer.
- For an area without its own text, the request names the component's element and carries no text digest.
- The page outside every component stays quiet.

### Code in the popup

Code is shown with syntax colors, source line numbers, the file name and shared indentation removed. A small tokenizer in `@sonht113/inspector/code-view` does this in the browser; a highlighting library would add a dependency and far more code to every page. It splits text into spans and never changes it, and it only creates DOM text nodes, so source code cannot become markup. Copying a block does not include line numbers.

Variables, operators, properties, functions, types, keywords, strings and numbers have separate colors; brackets and separators keep the text color. It colors tokens, not grammar. Regular expressions and JSX text are not recognized as such and may be colored as code.

### Editor lookup

The editor button failed on machines where the editor is installed but its shell command is not. `openSource` now tries the fixed command from PATH and, only when it does not exist, the command inside the macOS application in `/Applications` and then `~/Applications`. `editor.command` also accepts `zed`.

The list of locations is fixed in the source and cannot be configured or sent by the browser. Arguments remain an array without a shell, and every check from ADR 0012 runs first. Zed receives `--add path:line:column`; VS Code and Cursor keep `--reuse-window --goto`.

## Limits

- On Linux and Windows the command must be in PATH.
- Opening real VS Code and Zed was checked by hand on macOS arm64. Cursor is covered by fixtures only.
