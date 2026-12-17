/**
 * Kiểm thử tích hợp API cho phần bảo mật và quản lý server. Cần backend đang chạy:
 * Đăng ký cần mã OTP: đặt VITE_NEBULA_API_LOG = file log của API và chạy API với REGISTER_EMAIL_DOMAINS=*.
 *   VITE_NEBULA_TEST_URL=http://localhost:5000 npx vitest run src/integration/nebula-features.integration.test.ts
 * Phần admin chỉ chạy khi đặt thêm VITE_NEBULA_ADMIN_EMAIL / VITE_NEBULA_ADMIN_PASSWORD (trùng ADMIN_EMAILS / ADMIN_PASSWORD).
 */
import { describe, expect, it } from 'vitest';

const BASE = import.meta.env.VITE_NEBULA_TEST_URL;
const ADMIN_EMAIL = import.meta.env.VITE_NEBULA_ADMIN_EMAIL;
const ADMIN_PASSWORD = import.meta.env.VITE_NEBULA_ADMIN_PASSWORD;

// Chưa cấu hình SMTP thì API (Development) in mã OTP ra log: đọc mã từ file log đó.
const API_LOG = import.meta.env.VITE_NEBULA_API_LOG;

async function otpFor(email: string): Promise<string> {
  // @ts-expect-error môi trường test chạy trên Node, project không cài @types/node
  const { readFileSync } = await import('node:fs');
  const pattern = new RegExp(`${email.toLowerCase().replace(/[.+]/g, '\\$&')}: (\\d{6})`, 'g');
  for (let i = 0; i < 40; i++) {
    const found = [...String(readFileSync(API_LOG, 'utf8')).matchAll(pattern)].pop();
    if (found) return found[1]!;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Không thấy mã OTP của ${email} trong VITE_NEBULA_API_LOG`);
}

interface Session {
  accessToken: string;
  refreshToken: string;
  user: { id: string; userCode: string; systemRole: string; preferredStatus: string };
}

async function api<T = any>(method: string, path: string, token?: string, body?: unknown): Promise<{ status: number; data: T }> {
  const res = await fetch(`${BASE}/api${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data: any = text;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    /* không phải JSON */
  }
  return { status: res.status, data };
}

const random = () => Math.random().toString(36).slice(2, 8);

async function register(name: string): Promise<Session & { email: string; name: string }> {
  const tag = random();
  const email = `${tag}@t.vn`;
  const displayName = `${name} ${tag}`;
  const pending = await api('POST', '/auth/register', undefined, { email, displayName, password: '123456' });
  expect(pending.status).toBe(200);
  const r = await api<Session>('POST', '/auth/register/verify', undefined, { ticket: pending.data.ticket, code: await otpFor(email) });
  expect(r.status).toBe(200);
  return { ...r.data, email, name: displayName };
}

async function befriend(a: Session, b: Session & { name: string }) {
  await api('POST', '/friends/requests/by-tag', a.accessToken, { displayName: b.name, userCode: b.user.userCode });
  const incoming = (await api('GET', '/friends/requests', b.accessToken)).data.incoming;
  expect((await api('POST', `/friends/requests/${incoming[0].id}/accept`, b.accessToken)).status).toBeLessThan(300);
}

async function createServer(owner: Session, joinPolicy = 'Open') {
  const server = (await api('POST', '/servers', owner.accessToken, { name: `S ${random()}`, description: '', joinPolicy })).data;
  let channels: any;
  for (let i = 0; i < 20; i++) {
    channels = (await api('GET', `/servers/${server.id}/channels`, owner.accessToken)).data;
    if (channels.categories.length) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  const all = channels.categories.flatMap((c: any) => c.channels);
  return { id: server.id as string, general: all.find((c: any) => c.kind === 'Text').id as string };
}

describe.skipIf(!BASE || !API_LOG)('bảo mật', () => {
  it('đăng ký phải nhập đúng mã OTP gửi về email, sai quá 5 lần thì khóa mã', async () => {
    const email = `${random()}@t.vn`;
    const body = { email, displayName: `Otp ${random()}`, password: '123456' };
    const first = await api('POST', '/auth/register', undefined, body);
    expect(first.status).toBe(200);
    // chưa xác minh thì chưa có tài khoản, và không xin mã liên tục được
    expect((await api('POST', '/auth/login', undefined, { email, password: '123456' })).status).toBe(403);
    expect((await api('POST', '/auth/register', undefined, body)).status).toBe(409);
    expect((await api('POST', '/auth/register/resend', undefined, { ticket: first.data.ticket })).status).toBe(409);

    const code = await otpFor(email);
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++)
      expect((await api('POST', '/auth/register/verify', undefined, { ticket: first.data.ticket, code: wrong })).data.title).toBe('Auth.WrongCode');
    expect((await api('POST', '/auth/register/verify', undefined, { ticket: first.data.ticket, code })).data.title).toBe('Auth.TooManyAttempts');
    expect((await api('POST', '/auth/register/verify', undefined, { ticket: 'bia-dat', code })).status).toBe(403);
  });

  it('refresh token chỉ dùng một lần, đăng xuất thu hồi, đổi mật khẩu đuổi thiết bị khác', async () => {
    const a = await register('Phien');
    const second = await api<Session>('POST', '/auth/refresh', undefined, { refreshToken: a.refreshToken });
    expect(second.status).toBe(200);
    expect(second.data.refreshToken).not.toBe(a.refreshToken);
    expect((await api('POST', '/auth/refresh', undefined, { refreshToken: a.refreshToken })).status).toBe(403);

    const other = (await api<Session>('POST', '/auth/login', undefined, { email: a.email, password: '123456' })).data;
    await api('PUT', '/users/me/password', second.data.accessToken, {
      currentPassword: '123456',
      newPassword: 'matkhaumoi',
      refreshToken: second.data.refreshToken,
    });
    expect((await api('POST', '/auth/refresh', undefined, { refreshToken: other.refreshToken })).status).toBe(403);
    const third = await api<Session>('POST', '/auth/refresh', undefined, { refreshToken: second.data.refreshToken });
    expect(third.status).toBe(200);

    await api('POST', '/auth/logout', undefined, { refreshToken: third.data.refreshToken });
    expect((await api('POST', '/auth/refresh', undefined, { refreshToken: third.data.refreshToken })).status).toBe(403);
  });

  it('quên mật khẩu không tiết lộ email có tồn tại, mã bịa bị từ chối', async () => {
    const a = await register('Quen');
    expect((await api('POST', '/auth/forgot-password', undefined, { email: a.email })).status).toBe(204);
    expect((await api('POST', '/auth/forgot-password', undefined, { email: 'khong-co@t.vn' })).status).toBe(204);
    expect((await api('POST', '/auth/reset-password', undefined, { token: 'bia-dat', newPassword: '1234567' })).status).toBe(403);
  });

  it('file chỉ tải được khi đọc được tin đính kèm; kết bạn bằng tên + ID bị giới hạn tần suất', async () => {
    const [owner, member, stranger] = [await register('Chu'), await register('Ban'), await register('La')];
    const server = await createServer(owner);
    await api('POST', `/servers/${server.id}/join`, member.accessToken);

    const form = new FormData();
    form.append('file', new File(['noi dung rieng'], 'rieng.txt', { type: 'text/plain' }));
    const file = await (await fetch(`${BASE}/api/files`, { method: 'POST', headers: { Authorization: `Bearer ${owner.accessToken}` }, body: form })).json();
    const download = async (s: Session) => (await fetch(`${BASE}/api/files/${file.id}`, { headers: { Authorization: `Bearer ${s.accessToken}` } })).status;

    expect(await download(member)).toBe(404); // chưa gửi vào đâu
    await api('POST', `/conversations/${server.general}/messages`, owner.accessToken, { content: '', attachmentIds: [file.id] });
    expect(await download(member)).toBe(200);
    expect(await download(stranger)).toBe(404);
    await api('DELETE', `/servers/${server.id}/members/${member.user.id}`, owner.accessToken);
    expect(await download(member)).toBe(404); // bị xóa khỏi server thì hết quyền

    const statuses: number[] = [];
    for (let i = 0; i < 12; i++)
      statuses.push((await api('POST', '/friends/requests/by-tag', stranger.accessToken, { displayName: 'ai do', userCode: '0000' })).status);
    expect(statuses).toContain(429);
  });
});

describe.skipIf(!BASE || !API_LOG)('quản lý server và chat', () => {
  it('phong quyền, cấm, gỡ cấm, chuyển chủ, duyệt yêu cầu, sửa và xóa kênh', async () => {
    const [owner, b, c] = [await register('Owner'), await register('Bee'), await register('Cee')];
    const server = await createServer(owner, 'RequestToJoin');

    await api('POST', `/servers/${server.id}/join-requests`, b.accessToken);
    const requests = (await api('GET', `/servers/${server.id}/join-requests`, owner.accessToken)).data;
    expect(requests).toMatchObject([{ userId: b.user.id, displayName: b.name }]);
    await api('POST', `/join-requests/${requests[0].id}/respond`, owner.accessToken, { accept: true });

    expect((await api('PUT', `/servers/${server.id}/members/${b.user.id}/role`, owner.accessToken, { role: 'Moderator' })).status).toBeLessThan(300);
    await api('POST', `/servers/${server.id}/bans`, b.accessToken, { userId: c.user.id, reason: 'spam' });
    const bans = (await api('GET', `/servers/${server.id}/bans`, owner.accessToken)).data;
    expect(bans).toMatchObject([{ userId: c.user.id, displayName: c.name, reason: 'spam' }]);
    expect((await api('DELETE', `/servers/${server.id}/bans/${c.user.id}`, owner.accessToken)).status).toBeLessThan(300);

    expect((await api('PUT', `/channels/${server.general}`, owner.accessToken, { name: 'sanh-chung', topic: 'x' })).data.name).toBe('sanh-chung');
    const category = (await api('POST', `/servers/${server.id}/categories`, owner.accessToken, { name: 'Moi' })).data;
    expect((await api('DELETE', `/categories/${category.id}`, owner.accessToken)).status).toBeLessThan(300);
    expect((await api('DELETE', `/channels/${server.general}`, owner.accessToken)).status).toBeLessThan(300);

    expect((await api('PUT', `/servers/${server.id}/owner`, owner.accessToken, { userId: b.user.id })).status).toBeLessThan(300);
    expect((await api('POST', `/servers/${server.id}/leave`, owner.accessToken)).status).toBeLessThan(300);
  });

  it('đánh dấu đã đọc cùng lúc nhiều lần không bị lỗi', async () => {
    const owner = await register('Doc');
    const server = await createServer(owner);
    // mỗi kênh mới là một lần "chưa đọc bao giờ": các yêu cầu cùng tranh nhau tạo dòng đầu tiên
    const statuses = new Set<number>();
    for (let round = 0; round < 15; round++) {
      const channel = (await api('POST', `/servers/${server.id}/channels`, owner.accessToken, { name: `k${round}`, kind: 'Text' })).data;
      const results = await Promise.all(Array.from({ length: 6 }, () => api('PUT', `/conversations/${channel.id}/read`, owner.accessToken)));
      results.forEach((r) => statuses.add(r.status));
    }
    expect([...statuses]).toEqual([204]);
  });

  it('nhắc tên, trả lời tin và số chưa đọc', async () => {
    const [owner, b] = [await register('Lan'), await register('Minh')];
    const server = await createServer(owner);
    await api('POST', `/servers/${server.id}/join`, b.accessToken);

    const first = (await api('POST', `/conversations/${server.general}/messages`, owner.accessToken, { content: `chào <@${b.user.id}>` })).data;
    expect(first.mentionedUsers).toEqual([{ id: b.user.id, displayName: b.name }]);
    const reply = (await api('POST', `/conversations/${server.general}/messages`, owner.accessToken, { content: 'nhắc lại', replyToId: first.id })).data;
    expect(reply.replyTo).toMatchObject({ id: first.id, authorName: owner.name, content: `chào @${b.name}`, isDeleted: false });

    const unread = (await api('GET', '/unread', b.accessToken)).data;
    expect(unread).toContainEqual({ channelId: server.general, serverId: server.id, count: 2, mentions: 1 });
    await api('PUT', `/conversations/${server.general}/read`, b.accessToken);
    expect((await api('GET', '/unread', b.accessToken)).data).toEqual([]);
  });

  it('ẩn chat 1-1 rồi có tin mới thì hiện lại; trạng thái tự chọn được lưu', async () => {
    const [a, b] = [await register('Ha'), await register('Khoi')];
    await befriend(a, b);
    const chat = (await api('POST', '/direct', a.accessToken, { userId: b.user.id })).data;
    await api('POST', `/conversations/${chat.conversationId}/messages`, a.accessToken, { content: 'hi' });

    await api('PUT', `/direct/${chat.conversationId}/archive`, b.accessToken, { archived: true });
    expect((await api('GET', '/direct', b.accessToken)).data).toHaveLength(0);
    expect((await api('GET', '/direct?archived=true', b.accessToken)).data).toHaveLength(1);
    await api('POST', `/conversations/${chat.conversationId}/messages`, a.accessToken, { content: 'còn đó không' });
    expect((await api('GET', '/direct', b.accessToken)).data).toHaveLength(1);

    await api('PUT', '/users/me/status', a.accessToken, { status: 'DoNotDisturb' });
    expect((await api('GET', '/users/me', a.accessToken)).data.preferredStatus).toBe('DoNotDisturb');
  });
});

describe.skipIf(!BASE || !API_LOG || !ADMIN_EMAIL || !ADMIN_PASSWORD)('admin hệ thống', () => {
  it('email admin không đăng ký công khai được; admin tạo sẵn đăng nhập và đổi cài đặt', async () => {
    const taken = await api('POST', '/auth/register', undefined, { email: ADMIN_EMAIL, displayName: 'Gia danh', password: '123456' });
    expect(taken.status).toBe(403);

    const admin = (await api<Session>('POST', '/auth/login', undefined, { email: ADMIN_EMAIL, password: ADMIN_PASSWORD })).data;
    expect(admin.user.systemRole).toBe('Admin');
    const user = await register('Thuong');
    try {
      await api('PUT', '/admin/settings/AllowUserCreateServers', admin.accessToken, { value: 'false' });
      expect((await api('POST', '/servers', user.accessToken, { name: 'x', joinPolicy: 'Open' })).status).toBe(403);
    } finally {
      await api('PUT', '/admin/settings/AllowUserCreateServers', admin.accessToken, { value: 'true' });
    }
  });
});
