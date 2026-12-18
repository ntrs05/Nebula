import type { AuthSession, LoginInput, PendingRegistration, ProfileInput, RegisterInput, User, UserStatus } from '../domain/User';

export interface AuthRepository {
  login(input: LoginInput): Promise<AuthSession>;
  /** Gửi mã OTP tới email; tài khoản chỉ được tạo sau verifyRegistration. */
  register(input: Omit<RegisterInput, 'confirmPassword'>): Promise<PendingRegistration>;
  verifyRegistration(ticket: string, code: string): Promise<AuthSession>;
  resendRegistrationCode(ticket: string): Promise<void>;
  loginWithGoogle(idToken: string): Promise<AuthSession>;
  me(): Promise<User>;
  logout(): Promise<void>;
  setStatus(status: UserStatus): Promise<void>;
  setTypingIndicator(enabled: boolean): Promise<void>;
  forgotPassword(email: string): Promise<void>;
  resetPassword(token: string, newPassword: string): Promise<void>;
  updateProfile(input: ProfileInput): Promise<User>;
  changePassword(input: { currentPassword: string; newPassword: string }): Promise<void>;
  uploadAvatar(file: File): Promise<string>;
}
