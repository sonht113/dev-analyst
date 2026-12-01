import axios from 'axios';
import { clearSession, loadSession } from './session';

/** 401 を受け取ったときに AuthProvider へ通知するイベント名 */
export const SESSION_EXPIRED_EVENT = 'example:session-expired';

export const http = axios.create({ baseURL: '/api', timeout: 8000 });

http.interceptors.request.use((config) => {
  const session = loadSession();
  if (session) config.headers.set('Authorization', `Bearer ${session.token}`);
  return config;
});

http.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      clearSession();
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    }
    return Promise.reject(error);
  },
);

/** fetch を使うサービス用の認証ヘッダー */
export function authHeaders(): Record<string, string> {
  const session = loadSession();
  return session ? { Authorization: `Bearer ${session.token}` } : {};
}

export function errorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const data: unknown = error.response?.data;
    if (typeof data === 'object' && data !== null && 'message' in data) {
      if (typeof data.message === 'string') return data.message;
    }
    if (error.code === 'ECONNABORTED') return 'サーバーからの応答がありません。';
  }
  if (error instanceof Error && error.message) return error.message;
  return '通信エラーが発生しました。';
}
