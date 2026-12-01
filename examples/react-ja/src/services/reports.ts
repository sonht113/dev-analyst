import { http } from '../lib/http';
import type { SalesReportRow } from '../types';

export async function getSalesReport(signal?: AbortSignal): Promise<SalesReportRow[]> {
  const { data } = await http.get<SalesReportRow[]>('/reports/sales', { signal });
  return data;
}
