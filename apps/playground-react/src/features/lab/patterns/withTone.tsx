import type { ComponentType } from 'react';

/** Higher-order component: adds a fixed tone to the wrapped component. */
function withTone<Props extends { tone: string }>(Wrapped: ComponentType<Props>, tone: string) {
  return function WithTone(props: Omit<Props, 'tone'>) {
    return <Wrapped {...({ ...props, tone } as Props)} />;
  };
}

function Label({ tone, text }: { tone: string; text: string }) {
  return (
    <span className={`status ${tone}`} data-sample="hoc">
      {text}
    </span>
  );
}

export const ApprovedLabel = withTone(Label, 'approved');
