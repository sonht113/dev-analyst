import type { ReactNode } from 'react';

export function PatternCard({
  name,
  description,
  children,
}: {
  name: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <article className="card pattern" data-pattern={name}>
      <code>{name}</code>
      <p className="muted">{description}</p>
      <div className="pattern-demo">{children}</div>
    </article>
  );
}
