import { useEffect, useRef, type KeyboardEvent } from 'react';

const focusable =
  'a[href],button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled)';

/** Keeps keyboard focus in a dialog, then returns it to the control that opened the dialog. */
export function useFocusTrap(onEscape: () => void) {
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement;
    const root = container.current;
    (
      root?.querySelector<HTMLElement>('input:not(:disabled),textarea:not(:disabled)') ??
      root?.querySelector<HTMLElement>(focusable)
    )?.focus();
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onEscape();
    }
    if (event.key !== 'Tab') return;
    const elements = event.currentTarget.querySelectorAll<HTMLElement>(focusable);
    const first = elements[0],
      last = elements[elements.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }
  return { container, onKeyDown };
}
