import type { ComponentType } from 'react';

export interface RouteParams {
  id?: string;
}
export interface Route {
  path: string;
  title: string;
  page: ComponentType<{ params: RouteParams }>;
}

/** Matches `/orders/:id` style paths. The first matching route wins. */
export function matchRoute(routes: readonly Route[], path: string) {
  const parts = path.split('/').filter(Boolean);
  for (const route of routes) {
    const pattern = route.path.split('/').filter(Boolean);
    if (pattern.length !== parts.length) continue;
    const params: RouteParams = {};
    const matches = pattern.every((segment, index) => {
      const value = parts[index] ?? '';
      if (segment !== ':id') return segment === value;
      params.id = value;
      return value !== '';
    });
    if (matches) return { route, params };
  }
  return null;
}
