import type { AppEventBus } from '@/shared/event-bus';
import { tokenStore } from '@/shared/http';
import type { AuthSession, LoginInput, PendingRegistration, ProfileInput, RegisterInput, User, UserStatus } from '../domain/User';
import type { AuthRepository } from './ports';
import { useAuthStore } from './authStore';


// UC01 — Đăng ký / Đăng nhập.

export class AuthService {
  constructor(
    private readonly repo: AuthRepository,
    private readonly bus: AppEventBus,
  ) {}

  listenProfileChanges(): void {
    this.bus.subscribe('user.profileChanged', ({ user: changed }) => {
      const me = useAuthStore.getState().user;
      if (!me || me.id !== changed.id) return;
      if (me.displayName === changed.displayName && me.avatarUrl === changed.avatarUrl) return; // chính tab này vừa lưu
      const user = { ...me, displayName: changed.displayName, username: changed.username || me.username, avatarUrl: changed.avatarUrl };
      useAuthStore.setState({ user });
      this.bus.publish('auth.profileUpdated', { user });
    });
  }

  async restoreSession(): Promise<void> {
    const token = tokenStore.get();
    if (!token) {
      useAuthStore.setState({ status: 'anonymous', user: null, token: null });
      return;
    }
    try {
      const user = await this.repo.me();
      // token có thể vừa được làm mới trong lúc gọi me()
      this.applySession({ token: tokenStore.get() ?? token, user });
    } catch {
      tokenStore.set(null);
      tokenStore.setRefresh(null);
      useAuthStore.setState({ status: 'anonymous', user: null, token: null });
    }
  }

  async login(input: LoginInput): Promise<void> {
    const session = await this.repo.login({ email: input.email.trim().toLowerCase(), password: input.password });
    this.applySession(session);
  }

  /** Bước 1: xin mã OTP. */
  register(input: RegisterInput): Promise<PendingRegistration> {
    return this.repo.register({
      email: input.email.trim().toLowerCase(),
      displayName: input.displayName.trim(),
      password: input.password,
      avatarUrl: input.avatarUrl,
    });
  }

  resendRegistrationCode(ticket: string): Promise<void> {
    return this.repo.resendRegistrationCode(ticket);
  }

  /** Bước 2: nhập đúng mã thì tạo tài khoản và đăng nhập. */
  async verifyRegistration(ticket: string, code: string): Promise<void> {
    const session = await this.repo.verifyRegistration(ticket, code.trim());
    this.applySession(session);
    this.bus.publish('ui.toast', { kind: 'success', message: `Chào mừng ${session.user.displayName} đến với Nebula!` });
  }

  /** Đăng nhập / đăng ký bằng Google. */
  async loginWithGoogle(idToken: string): Promise<void> {
    this.applySession(await this.repo.loginWithGoogle(idToken));
  }

  /** Trang Cài đặt -> Hồ sơ. Cập nhật store ngay và báo các module khác. */
  async updateProfile(input: ProfileInput): Promise<void> {
    const user = await this.repo.updateProfile({
      displayName: input.displayName.trim(),
      avatarUrl: input.avatarUrl,
      bio: input.bio.trim(),
    });
    useAuthStore.setState({ user });
    this.bus.publish('auth.profileUpdated', { user });
  }

  async changePassword(input: { currentPassword: string; newPassword: string }): Promise<void> {
    await this.repo.changePassword(input);
    // Tài khoản Google vừa đặt mật khẩu lần đầu -> từ giờ phải nhập mật khẩu hiện tại khi đổi.
    const user = useAuthStore.getState().user;
    if (user && !user.hasPassword) useAuthStore.setState({ user: { ...user, hasPassword: true } });
  }

  async setStatus(status: UserStatus): Promise<void> {
    await this.repo.setStatus(status);
    this.patchUser({ status });
  }

  async setTypingIndicator(typingIndicator: boolean): Promise<void> {
    await this.repo.setTypingIndicator(typingIndicator);
    this.patchUser({ typingIndicator });
  }

  private patchUser(patch: Partial<User>): void {
    const user = useAuthStore.getState().user;
    if (user) useAuthStore.setState({ user: { ...user, ...patch } });
  }

  forgotPassword(email: string): Promise<void> {
    return this.repo.forgotPassword(email.trim().toLowerCase());
  }

  resetPassword(token: string, newPassword: string): Promise<void> {
    return this.repo.resetPassword(token, newPassword);
  }

  uploadAvatar(file: File): Promise<string> {
    return this.repo.uploadAvatar(file);
  }

  async logout(): Promise<void> {
    // Thông báo trước để voice/chat dọn dẹp khi token vẫn còn hiệu lực
    this.bus.publish('auth.loggingOut', {});
    try {
      await this.repo.logout();
    } finally {
      tokenStore.set(null);
      tokenStore.setRefresh(null);
      useAuthStore.setState({ status: 'anonymous', user: null, token: null });
      this.bus.publish('auth.loggedOut', {});
    }
  }

  private applySession(session: AuthSession) {
    tokenStore.set(session.token);
    if (session.refreshToken) tokenStore.setRefresh(session.refreshToken);
    useAuthStore.setState({ status: 'authenticated', user: session.user, token: session.token });
    this.bus.publish('auth.loggedIn', { user: session.user, token: session.token });
  }
}
