import { http, tokenStore, uploadWithProgress } from '@/shared/http';
import { wire } from '@/shared/realtime';
import { fallbackAvatar } from '@/shared/assets';
import type { AuthRepository } from '../application/ports';
import type { AuthSession, LoginInput, PendingRegistration, ProfileInput, RegisterInput, User, UserStatus } from '../domain/User';

/** Dạng JSON backend Nebula trả về (check LoginResponse / UserDto). */
interface UserDto {
  id: string;
  email: string;
  displayName: string;
  username?: string;
  avatarUrl: string | null;
  createdAt: string;
  userCode?: string;
  bio?: string | null;
  coverUrl?: string | null;
  phone?: string | null;
  hasPassword?: boolean;
  systemRole?: string;
  preferredStatus?: string;
  typingIndicatorEnabled?: boolean;
}

const STATUS_DTO = { online: 'Online', idle: 'Idle', dnd: 'DoNotDisturb' } as const;
interface LoginResponse {
  accessToken: string;
  refreshToken?: string;
  user: UserDto;
}

export function toUser(dto: UserDto): User {
  return {
    id: dto.id,
    email: dto.email,
    displayName: dto.displayName,
    username: dto.username || dto.email.split('@')[0],
    avatarUrl: dto.avatarUrl || fallbackAvatar(dto.id),
    createdAt: dto.createdAt,
    userCode: dto.userCode ?? '',
    bio: dto.bio ?? '',
    hasPassword: dto.hasPassword ?? true,
    isAdmin: dto.systemRole === 'Admin',
    status: dto.preferredStatus === 'DoNotDisturb' ? 'dnd' : dto.preferredStatus === 'Idle' ? 'idle' : 'online',
    typingIndicator: dto.typingIndicatorEnabled ?? true,
  };
}

const toSession = (r: LoginResponse): AuthSession => ({ token: r.accessToken, refreshToken: r.refreshToken, user: toUser(r.user) });

/** Hiện thực AuthRepository bằng REST API của backend. */
export class HttpAuthRepository implements AuthRepository {
  async login(input: LoginInput): Promise<AuthSession> {
    return toSession(await http<LoginResponse>('/auth/login', { method: 'POST', body: input }));
  }

  register(input: Omit<RegisterInput, 'confirmPassword'>): Promise<PendingRegistration> {
    return http<PendingRegistration>('/auth/register', {
      method: 'POST',
      body: { email: input.email, displayName: input.displayName, password: input.password, avatarUrl: input.avatarUrl },
    });
  }

  async verifyRegistration(ticket: string, code: string): Promise<AuthSession> {
    return toSession(await http<LoginResponse>('/auth/register/verify', { method: 'POST', body: { ticket, code } }));
  }

  resendRegistrationCode(ticket: string): Promise<void> {
    return http<void>('/auth/register/resend', { method: 'POST', body: { ticket } });
  }

  async loginWithGoogle(idToken: string): Promise<AuthSession> {
    return toSession(await http<LoginResponse>('/auth/google', { method: 'POST', body: { idToken } }));
  }

  async me(): Promise<User> {
    return toUser(await http<UserDto>('/users/me'));
  }

  async updateProfile(input: ProfileInput): Promise<User> {
    const current = await http<UserDto>('/users/me');
    const updated = await http<UserDto>('/users/me', {
      method: 'PUT',
      body: {
        displayName: input.displayName,
        avatarUrl: input.avatarUrl || null,
        coverUrl: current.coverUrl ?? null,
        bio: input.bio || null,
        phone: current.phone ?? null,
      },
    });
    return toUser(updated);
  }

  async changePassword(input: { currentPassword: string; newPassword: string }): Promise<void> {
    await http('/users/me/password', {
      method: 'PUT',
      body: { currentPassword: input.currentPassword || null, newPassword: input.newPassword, refreshToken: tokenStore.getRefresh() },
    });
  }

  setStatus(status: UserStatus): Promise<void> {
    return http<void>('/users/me/status', { method: 'PUT', body: { status: STATUS_DTO[status] } });
  }

  async setTypingIndicator(enabled: boolean): Promise<void> {
    await http('/users/me/settings', { method: 'PUT', body: { typingIndicatorEnabled: enabled } });
  }

  forgotPassword(email: string): Promise<void> {
    return http<void>('/auth/forgot-password', { method: 'POST', body: { email } });
  }

  resetPassword(token: string, newPassword: string): Promise<void> {
    return http<void>('/auth/reset-password', { method: 'POST', body: { token, newPassword } });
  }

  async uploadAvatar(file: File): Promise<string> {
    const form = new FormData();
    form.append('file', file);
    return (await uploadWithProgress<{ url: string }>('/avatars', form)).url;
  }

  /** Thu hồi refresh token ở server. Lỗi mạng thì vẫn đăng xuất ở client. */
  async logout(): Promise<void> {
    const refreshToken = tokenStore.getRefresh();
    if (refreshToken) await http<void>('/auth/logout', { method: 'POST', body: { refreshToken } }).catch(() => {});
  }
}

export function registerAuthWire(): void {
  wire.onServerEvent<{ userId: string; displayName: string; username: string; avatarUrl: string | null }>(
    'ProfileChanged',
    'user.profileChanged',
    (p) => ({ user: { id: p.userId, displayName: p.displayName, username: p.username, avatarUrl: p.avatarUrl || fallbackAvatar(p.userId) } }),
  );
  wire.onServerEvent<{ userId: string; status: string }>('StatusChanged', 'user.statusChanged', (s) => ({ userId: s.userId, status: s.status }));
}
