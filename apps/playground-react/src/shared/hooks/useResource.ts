import { useCallback, useEffect, useState } from 'react';

type Resource<T> =
  | { status: 'loading'; data: null; error: null }
  | { status: 'ready'; data: T; error: null }
  | { status: 'failed'; data: null; error: string };

/** Loads once per mount and again on reload. `load` must be a stable function. */
export function useResource<T>(load: (signal: AbortSignal) => Promise<T>) {
  const [resource, setResource] = useState<Resource<T>>({
    status: 'loading',
    data: null,
    error: null,
  });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setResource({ status: 'ready', data, error: null });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        const message = error instanceof Error ? error.message : '読み込みに失敗しました。';
        setResource({ status: 'failed', data: null, error: message });
      },
    );
    return () => controller.abort();
  }, [load, revision]);
  const reload = useCallback(() => {
    setResource({ status: 'loading', data: null, error: null });
    setRevision((value) => value + 1);
  }, []);
  const replace = useCallback((data: T) => setResource({ status: 'ready', data, error: null }), []);
  return { ...resource, reload, replace };
}
