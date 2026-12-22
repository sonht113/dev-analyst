import { forwardRef, useRef } from 'react';

const RefButton = forwardRef<HTMLButtonElement, { onPress: () => void }>(({ onPress }, ref) => (
  <button type="button" className="small" data-sample="forward-ref" ref={ref} onClick={onPress}>
    自分にフォーカス
  </button>
));
RefButton.displayName = 'RefButton';

export default function ForwardRefSample() {
  const target = useRef<HTMLButtonElement>(null);
  return <RefButton ref={target} onPress={() => target.current?.focus()} />;
}
