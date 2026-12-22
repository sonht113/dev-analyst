export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

let failing = false;
/** Asks the demo API to answer with 503 until it is switched off. */
export function simulateFailure(enabled: boolean): void {
  failing = enabled;
}

function messageFor(status: number): string {
  if (status === 503)
    return 'デモAPIで503エラーを再現しています。設定で解除するか、再試行してください。';
  if (status === 409) return 'データが更新されています。再読み込みしてから続けてください。';
  return 'リクエストを完了できませんでした。再試行してください。';
}

async function read(response: Response): Promise<unknown> {
  if (!response.ok) throw new ApiError(response.status, messageFor(response.status));
  return response.json();
}

export const http = {
  async get(path: string, signal?: AbortSignal): Promise<unknown> {
    const response = await fetch(path, {
      cache: 'no-store',
      headers: { 'x-demo-failure': String(failing) },
      ...(signal ? { signal } : {}),
    });
    return read(response);
  },
  async post(path: string, body: unknown): Promise<unknown> {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-demo-failure': String(failing) },
      body: JSON.stringify(body),
    });
    return read(response);
  },
  async patch(path: string, body: unknown): Promise<unknown> {
    const response = await fetch(path, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', 'x-demo-failure': String(failing) },
      body: JSON.stringify(body),
    });
    return read(response);
  },
};
