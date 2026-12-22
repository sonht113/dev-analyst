import type { ReactNode } from 'react';

export function StatCard({
  icon,
  title,
  value,
  note,
}: {
  icon: string;
  title: string;
  value: ReactNode;
  note: string;
}) {
  return (
    <article className="card kpi">
      <span className="kpi-icon" aria-hidden="true">
        {icon}
      </span>
      <div className="kpi-title">{title}</div>
      <div className="kpi-value">{value}</div>
      <span className="kpi-note">{note}</span>
    </article>
  );
}
