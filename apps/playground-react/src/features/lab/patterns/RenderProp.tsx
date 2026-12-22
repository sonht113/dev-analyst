import type { ReactNode } from 'react';
import { useDisclosure } from '@/shared/hooks';

function Toggle({ children }: { children: (opened: boolean, toggle: () => void) => ReactNode }) {
  const { opened, toggle } = useDisclosure();
  return <>{children(opened, toggle)}</>;
}

export function RenderPropSample() {
  return (
    <Toggle>
      {(opened, toggle) => (
        <button
          type="button"
          className="small"
          data-sample="render-prop"
          aria-expanded={opened}
          onClick={toggle}
        >
          {opened ? '説明を隠す' : '説明を表示'}
        </button>
      )}
    </Toggle>
  );
}
