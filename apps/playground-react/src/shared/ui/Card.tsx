import { useId, type ReactNode } from 'react';
import { cx } from '@/shared/lib';

function CardHeader({ title, note, action }: { title: string; note?: string; action?: ReactNode }) {
  return (
    <div className="section-heading">
      <h2>{title}</h2>
      {note && <span className="muted">{note}</span>}
      {action}
    </div>
  );
}

function CardBody({ children, flush = false }: { children: ReactNode; flush?: boolean }) {
  return <div className={cx('card-body', flush && 'flush')}>{children}</div>;
}

function CardRoot({ children, className }: { children: ReactNode; className?: string }) {
  const id = useId();
  return (
    <section className={cx('card', className)} id={id}>
      {children}
    </section>
  );
}

/** Compound component: `<Card><Card.Header /><Card.Body /></Card>`. */
export const Card = Object.assign(CardRoot, { Header: CardHeader, Body: CardBody });
