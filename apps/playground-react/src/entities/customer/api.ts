import { http } from '@/shared/api';
import { isRecord, isText, listOf } from '@/shared/lib';
import { rankLabels, type Customer } from './model';

function isCustomer(value: unknown): value is Customer {
  return (
    isRecord(value) &&
    isText(value['id']) &&
    isText(value['name']) &&
    isText(value['region']) &&
    isText(value['rank']) &&
    Object.hasOwn(rankLabels, value['rank']) &&
    isText(value['since'], 10)
  );
}

export async function fetchCustomers(signal?: AbortSignal) {
  return listOf(await http.get('/api/customers', signal), 'customers', isCustomer);
}
