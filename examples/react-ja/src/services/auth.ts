import { http } from '../lib/http';
import type { Session } from '../types';

export async function login(email: string, password: string): Promise<Session> {
  const { data } = await http.post<Session>('/auth/login', { email, password });
  return data;
}
