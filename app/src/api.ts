import type { Change, Me, SyncResponse } from '../../shared/types';

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...init,
    credentials: 'same-origin',
    headers: { ...(init.body ? { 'content-type': 'application/json' } : {}), ...init.headers },
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new ApiError(res.status, body.error ?? `Erreur ${res.status}`);
  return body as T;
}

const post = <T>(path: string, body: unknown) => call<T>(path, { method: 'POST', body: JSON.stringify(body) });

export const api = {
  me: () => call<Me>('/api/me'),
  requestLink: (email: string) => post<{ ok: true }>('/api/auth/request', { email }),
  verify: (token: string) => post<Me>('/api/auth/verify', { token }),
  logout: () => post<{ ok: true }>('/api/auth/logout', {}),
  pull: (since: number) => call<SyncResponse>(`/api/sync?since=${since}`),
  push: (changes: Change[]) => post<{ ok: true; now: number }>('/api/sync', { changes }),
  pushKey: () => call<{ key: string }>('/api/push/key'),
  subscribe: (sub: PushSubscriptionJSON) => post<{ ok: true }>('/api/push/subscribe', sub),
  unsubscribe: (endpoint: string) => post<{ ok: true }>('/api/push/unsubscribe', { endpoint }),
};
