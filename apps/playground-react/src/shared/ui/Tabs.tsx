import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { cx } from '@/shared/lib';

interface TabsState {
  active: string;
  select: (id: string) => void;
}
const TabsContext = createContext<TabsState | null>(null);

function useTabs(): TabsState {
  const tabs = useContext(TabsContext);
  if (!tabs) throw new Error('Tabs parts must be used inside Tabs.');
  return tabs;
}

function TabList({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {children}
    </div>
  );
}

function Tab({ id, children }: { id: string; children: ReactNode }) {
  const { active, select } = useTabs();
  return (
    <button
      type="button"
      role="tab"
      id={`tab-${id}`}
      aria-selected={active === id}
      aria-controls={`panel-${id}`}
      className={cx('tab', active === id && 'active')}
      onClick={() => select(id)}
    >
      {children}
    </button>
  );
}

function TabPanel({ id, children }: { id: string; children: ReactNode }) {
  const { active } = useTabs();
  if (active !== id) return null;
  return (
    <div role="tabpanel" id={`panel-${id}`} aria-labelledby={`tab-${id}`} className="tab-panel">
      {children}
    </div>
  );
}

function TabsRoot({ initial, children }: { initial: string; children: ReactNode }) {
  const [active, select] = useState(initial);
  const state = useMemo(() => ({ active, select }), [active]);
  return <TabsContext value={state}>{children}</TabsContext>;
}

export const Tabs = Object.assign(TabsRoot, { List: TabList, Tab, Panel: TabPanel });
