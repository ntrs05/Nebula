import { config } from '../config';
import { ApiError } from './ApiError';
import { tokenStore } from './tokenStore';

/**
 * Làm mới phiên đăng nhập bằng refresh token. Mỗi refresh token chỉ dùng được một lần nên
 * chỉ cho MỘT yêu cầu chạy tại một thời điểm (trong tab này và, nếu trình duyệt hỗ trợ, giữa các tab).
 */
let pending: Promise<boolean> | null = null;

export function refreshSession(): Promise<boolean> {
  return (pending ??= withTabLock(rotate).finally(() => (pending = null)));
}

function withTabLock(work: (before: string | null) => Promise<boolean>): Promise<boolean> {
  const before = tokenStore.getRefresh();
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  return locks ? (locks.request('nebula.refresh', () => work(before)) as Promise<boolean>) : work(before);
}

async function rotate(before: string | null): Promise<boolean> {
  const current = tokenStore.getRefresh();
  if (!current) return false;
  if (current !== before) return true; // tab khác vừa làm mới xong
  const res = await fetch(`${config.apiBaseUrl}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken: current }),
  });
  if (res.ok) {
    const data = (await res.json()) as { accessToken: string; refreshToken: string };
    tokenStore.set(data.accessToken);
    tokenStore.setRefresh(data.refreshToken);
    return true;
  }
  // 400/401/403 = phiên hết hạn thật; lỗi máy chủ thì giữ phiên để thử lại sau
  if (res.status >= 500 || res.status === 429) throw new ApiError('Máy chủ đang bận, hãy thử lại', res.status);
  return tokenStore.getRefresh() !== current;
}

/** Thời điểm hết hạn (ms) ghi trong JWT; không đọc được thì coi như còn hạn. */
function expiresAt(token: string): number {
  try {
    const payload = JSON.parse(atob(token.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/'))) as { exp?: number };
    return payload.exp ? payload.exp * 1000 : Number.POSITIVE_INFINITY;
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

const stillValid = (token: string) => expiresAt(token) - Date.now() > 30_000;

/**
 * Token cho kết nối SignalR: dùng `token` lúc kết nối khi còn hạn,
 * sắp hết hạn (vd tự kết nối lại sau nhiều giờ) thì lấy token đã làm mới.
 */
export async function usableAccessToken(token: string): Promise<string> {
  if (stillValid(token)) return token;
  const stored = tokenStore.get();
  if (!stored || !stillValid(stored)) await refreshSession().catch(() => false);
  return tokenStore.get() ?? token;
}
