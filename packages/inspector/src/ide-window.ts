type Dock = 'float' | 'left' | 'right';
type Frame = { x: number; y: number; width: number; height: number };
const storageKey = 'devanalyst.ide.v1';
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const edges = ['n', 'e', 's', 'w', 'ne', 'nw', 'sw', 'se'] as const;
type Handle = (typeof edges)[number] | 'move';

export function createIdeWindow(
  panel: HTMLElement,
  title: HTMLButtonElement,
  notice: () => void,
  onWidth?: (width: number) => void,
) {
  let dock: Dock = 'float';
  let state: 'normal' | 'min' | 'max' = 'normal';
  let frame: Frame | null = null;
  // Moving the minimized title bar must leave the restored layout intact.
  let minimized: Pick<Frame, 'x' | 'y'> | null = null;
  let dockWidth = 480;
  let drag: {
    id: number;
    start: Frame;
    x: number;
    y: number;
    handle: Handle;
    node: HTMLElement;
  } | null = null;
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    if (saved && typeof saved === 'object') {
      if ('dock' in saved && (saved.dock === 'left' || saved.dock === 'right')) dock = saved.dock;
      if (
        'dockWidth' in saved &&
        typeof saved.dockWidth === 'number' &&
        Number.isFinite(saved.dockWidth)
      )
        dockWidth = saved.dockWidth;
      if (
        'frame' in saved &&
        Array.isArray(saved.frame) &&
        saved.frame.length === 4 &&
        saved.frame.every(Number.isFinite)
      ) {
        const [x, y, width, height] = saved.frame.map(Number);
        if (x !== undefined && y !== undefined && width !== undefined && height !== undefined)
          frame = { x, y, width, height };
      }
    }
  } catch {
    notice();
  }
  function save() {
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          dock,
          dockWidth,
          frame: frame && [frame.x, frame.y, frame.width, frame.height],
        }),
      );
    } catch {
      notice();
    }
  }
  const bounds = () => {
    const viewport =
      document.compatMode === 'BackCompat' ? document.body : document.documentElement;
    return { right: viewport.clientWidth - 8, bottom: viewport.clientHeight - 8 };
  };
  let avoid: DOMRect | undefined;
  function fit() {
    const { right, bottom } = bounds();
    const width = clamp(dock === 'float' ? (frame?.width ?? 540) : dockWidth, 360, right - 8);
    const height = clamp(frame?.height ?? 670, 300, bottom - 8);
    const x = clamp(frame?.x ?? right - width - 20, 8, right - width);
    const y = clamp(frame?.y ?? (bottom - height) / 2, 8, bottom - height);
    const box = { x, y, width, height };
    if (avoid && dock === 'float' && state === 'normal') {
      const target = avoid;
      const overlap = (a: number, b: number) =>
        Math.max(0, Math.min(a + width, target.right + 10) - Math.max(a, target.left - 10)) *
        Math.max(0, Math.min(b + height, target.bottom + 10) - Math.max(b, target.top - 10));
      let best = overlap(x, y),
        distance = 0;
      if (best > 0)
        for (const a of [
          x,
          clamp(target.left - width - 10, 8, right - width),
          clamp(target.right + 10, 8, right - width),
        ]) {
          for (const b of [
            y,
            clamp(target.top - height - 10, 8, bottom - height),
            clamp(target.bottom + 10, 8, bottom - height),
          ]) {
            const area = overlap(a, b),
              move = Math.hypot(x - a, y - b);
            if (area < best || (area === best && move < distance)) {
              best = area;
              distance = move;
              box.x = a;
              box.y = b;
            }
          }
        }
    }
    if (dock !== 'float') {
      box.x = dock === 'left' ? 8 : right - width;
      box.y = 8;
      box.height = bottom - 8;
    }
    if (state === 'max') Object.assign(box, { x: 8, y: 8, width: right - 8, height: bottom - 8 });
    if (state === 'min') {
      box.height = 46;
      box.width = Math.min(360, width);
      box.x = clamp(
        minimized?.x ?? (dock === 'right' ? right - box.width : box.x),
        8,
        right - box.width,
      );
      box.y = clamp(minimized?.y ?? box.y, 8, bottom - box.height);
    }
    panel.dataset['dock'] = dock;
    panel.dataset['window'] = state;
    panel.toggleAttribute('data-short', box.height < 370);
    title.disabled = state === 'max' || (state === 'normal' && dock !== 'float');
    for (const [name, value] of Object.entries(box))
      panel.style.setProperty('--ide-' + name, value + 'px');
    onWidth?.(box.width);
    return box;
  }
  function resize(start: Frame, handle: Handle, dx: number, dy: number) {
    avoid = undefined;
    const { right, bottom } = bounds();
    if (handle === 'move') {
      const position = {
        x: clamp(start.x + dx, 8, right - start.width),
        y: clamp(start.y + dy, 8, bottom - start.height),
      };
      if (state === 'min') minimized = position;
      else frame = { ...start, ...position };
    } else if (dock !== 'float') {
      dockWidth = clamp(start.width + (dock === 'left' ? dx : -dx), 360, right - 8);
    } else {
      const endX = start.x + start.width,
        endY = start.y + start.height;
      const x = handle.includes('w') ? clamp(start.x + dx, 8, Math.max(8, endX - 360)) : start.x;
      const y = handle.includes('n') ? clamp(start.y + dy, 8, Math.max(8, endY - 300)) : start.y;
      frame = {
        x,
        y,
        width: handle.includes('e') ? clamp(start.width + dx, 360, right - x) : endX - x,
        height: handle.includes('s') ? clamp(start.height + dy, 300, bottom - y) : endY - y,
      };
    }
    fit();
  }
  function stop() {
    if (!drag) return;
    const { id, node } = drag;
    drag = null;
    if (node.hasPointerCapture(id)) node.releasePointerCapture(id);
    if (state !== 'min') save();
  }
  function bind(node: HTMLElement, handle: Handle) {
    const enabled = () =>
      handle === 'move' ? !title.disabled : state === 'normal' && !node.hidden;
    node.addEventListener('pointerdown', (event) => {
      if (!enabled() || !event.isPrimary || event.button !== 0 || drag) return;
      node.setPointerCapture(event.pointerId);
      drag = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        start: fit(),
        handle,
        node,
      };
    });
    node.addEventListener('pointermove', (event) => {
      if (drag?.id === event.pointerId)
        resize(drag.start, drag.handle, event.clientX - drag.x, event.clientY - drag.y);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
      node.addEventListener(type, (event) => {
        if (drag?.id === event.pointerId) stop();
      });
    node.addEventListener('keydown', (event) => {
      if (!enabled() || drag) return;
      const dx = event.key === 'ArrowLeft' ? -16 : event.key === 'ArrowRight' ? 16 : 0;
      const dy = event.key === 'ArrowUp' ? -16 : event.key === 'ArrowDown' ? 16 : 0;
      if (!dx && !dy) return;
      event.preventDefault();
      resize(fit(), handle, dx, dy);
      if (state !== 'min') save();
    });
  }
  bind(title, 'move');
  const handles = edges.map((edge) => {
    const node = document.createElement('div');
    node.className = 'ide-grip';
    node.dataset['edge'] = edge;
    node.style.cursor = edge + '-resize';
    panel.append(node);
    bind(node, edge);
    return node;
  });
  return {
    fit,
    avoid(element: Element | null) {
      avoid = element?.ownerDocument === document ? element.getBoundingClientRect() : undefined;
    },
    stop,
    get dock() {
      return dock;
    },
    get state() {
      return state;
    },
    position(value: Dock) {
      avoid = undefined;
      dock = value;
      state = 'normal';
      save();
    },
    toggle(value: 'min' | 'max') {
      stop();
      minimized = null;
      state = state === value ? 'normal' : value;
    },
    restore() {
      stop();
      minimized = null;
      state = 'normal';
    },
    reset() {
      avoid = undefined;
      frame = null;
      dockWidth = 480;
      dock = 'float';
      state = 'normal';
      save();
    },
    handles(label: string) {
      const edge = dock === 'left' ? 'e' : dock === 'right' ? 'w' : 'se';
      for (const node of handles) {
        const key = node.dataset['edge'];
        node.hidden = state !== 'normal' || (dock !== 'float' && edge !== key);
        if (key === edge) {
          node.tabIndex = 0;
          node.setAttribute('role', 'group');
          node.setAttribute('aria-label', label);
          node.title = label;
        } else {
          node.removeAttribute('tabindex');
          node.removeAttribute('role');
          node.removeAttribute('aria-label');
          node.removeAttribute('title');
        }
      }
    },
  };
}
