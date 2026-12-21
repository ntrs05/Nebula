import { useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { KeyRound } from 'lucide-react';
import { toast } from '@/shared/event-bus';
import { errorMessage } from '@/shared/http';
import { Button } from '@/shared/ui';
import { useAuthStore } from '../application/authStore';
import { authService } from '../module';
import { AuthLayout } from './AuthLayout';
import { PasswordInput } from './PasswordInput';

/** Bắt buộc sau khi đăng nhập Google lần đầu: đặt mật khẩu để cũng đăng nhập được bằng email. */
export function SetPasswordPage() {
  const user = useAuthStore((s) => s.user);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  if (!user) return null;
  // đặt xong (hoặc đã có sẵn) thì vào ứng dụng
  if (user.hasPassword) return <Navigate to="/app" replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password.length < 6) return setError('Mật khẩu tối thiểu 6 ký tự');
    if (password !== confirm) return setError('Mật khẩu nhập lại không khớp');
    setLoading(true);
    setError('');
    try {
      await authService().changePassword({ currentPassword: '', newPassword: password });
      toast.success('Đã đặt mật khẩu');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout>
      <h2 className="text-center font-display text-2xl font-bold">Đặt mật khẩu</h2>
      <p className="mt-2 text-center text-sm text-muted">
        Chào <b className="text-slate-200">{user.displayName}</b>! Đặt mật khẩu cho <b className="text-slate-200">{user.email}</b> để lần sau đăng nhập được bằng cả
        Google lẫn email và mật khẩu.
      </p>
      <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
        <PasswordInput label="Mật khẩu" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
        <PasswordInput label="Nhập lại mật khẩu" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        {error && (
          <div role="alert" className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">
            {error}
          </div>
        )}
        <Button type="submit" size="lg" className="w-full" loading={loading} icon={<KeyRound size={18} />}>
          Lưu và tiếp tục
        </Button>
      </form>
      <p className="mt-4 text-center text-sm">
        <button type="button" onClick={() => void authService().logout()} className="text-muted hover:text-white">
          Đăng xuất
        </button>
      </p>
    </AuthLayout>
  );
}
