const ACCESS = 'nebula.token';
const REFRESH = 'nebula.refresh';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    /* bỏ qua: chế độ riêng tư */
  }
}

/** Nơi lưu access token + refresh token (localStorage: giữ đăng nhập giữa các tab). */
export const tokenStore = {
  get: (): string | null => read(ACCESS),
  set: (token: string | null) => write(ACCESS, token),
  getRefresh: (): string | null => read(REFRESH),
  setRefresh: (token: string | null) => write(REFRESH, token),
};
