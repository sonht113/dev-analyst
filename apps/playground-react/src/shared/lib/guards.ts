export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
export const isText = (value: unknown, max = 100): value is string =>
  typeof value === 'string' && value.length <= max;
export const isCount = (value: unknown, max = 1_000_000): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max;

/** Reads a bounded list from `{ [key]: [...] }` and rejects the response if one item is invalid. */
export function listOf<T>(
  value: unknown,
  key: string,
  valid: (item: unknown) => item is T,
): readonly T[] {
  const items = isRecord(value) ? value[key] : undefined;
  if (!Array.isArray(items) || items.length > 200 || !items.every(valid))
    throw new Error('デモAPIから無効なデータが返されました。');
  return items;
}
