interface Loaders {
  readonly loaders: readonly {
    readonly loader: string;
    readonly options: { readonly socket: string; readonly workspaceRoot: string };
  }[];
}
export type LoaderRule =
  (Loaders & { readonly condition: 'browser' }) | { readonly browser: Loaders };
/**
 * Next 16 replaced the nested condition keys of Turbopack rules with a `condition` field. Next 15
 * ignores that field and would also instrument Server Components, which cannot take refs.
 */
export function browserRule(nextVersion: unknown, rule: Loaders): LoaderRule {
  return typeof nextVersion === 'string' && Number.parseInt(nextVersion, 10) < 16
    ? { browser: rule }
    : { condition: 'browser', ...rule };
}
