import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { KeyRound, Mail } from 'lucide-react';
import { toast } from '@/shared/event-bus';
import { errorMessage } from '@/shared/http';
import { Button, Input } from '@/shared/ui';
import { authService } from '../module';
import { AuthLayout } from './AuthLayout';
import { PasswordInput } from './PasswordInput';

const errorBox = 'rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-200';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!email.includes('@')) return setError('Email không hợp lệ');
    setLoading(true);
    setError('');
    try {
      await authService().forgotPassword(email);
      setSent(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout>
      <h2 className="text-center font-display text-2xl font-bold">Quên mật khẩu</h2>
      {sent ? (
        <p role="status" className="mt-5 text-center text-sm text-slate-300">
          Nếu <b>{email}</b> đã đăng ký, bạn sẽ nhận được thư chứa liên kết đặt lại mật khẩu (hết hạn sau 30 phút).
        </p>
      ) : (
        <form onSubmit={submit} className="mt-7 space-y-4" noValidate>
          <Input label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
          {error && <div role="alert" className={errorBox}>{error}</div>}
          <Button type="submit" size="lg" className="w-full" loading={loading} icon={<Mail size={18} />}>
            Gửi liên kết
          </Button>
        </form>
      )}
      <p className="mt-5 text-center text-sm">
        <Link to="/login" className="font-semibold text-brand-300 hover:underline">
          Quay lại đăng nhập
        </Link>
      </p>
    </AuthLayout>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password.length < 6) return setError('Mật khẩu tối thiểu 6 ký tự');
    if (password !== confirm) return setError('Mật khẩu nhập lại không khớp');
    setLoading(true);
    setError('');
    try {
      await authService().resetPassword(token, password);
      // đang đăng nhập thì phiên cũ đã bị thu hồi
      await authService().logout();
      toast.success('Đã đặt mật khẩu mới, hãy đăng nhập lại');
      navigate('/login', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout>
      <h2 className="text-center font-display text-2xl font-bold">Đặt mật khẩu mới</h2>
      {!token ? (
        <p role="alert" className="mt-5 text-center text-sm text-rose-200">Liên kết không hợp lệ.</p>
      ) : (
        <form onSubmit={submit} className="mt-7 space-y-4" noValidate>
          <PasswordInput label="Mật khẩu mới" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
          <PasswordInput label="Nhập lại mật khẩu mới" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          {error && <div role="alert" className={errorBox}>{error}</div>}
          <Button type="submit" size="lg" className="w-full" loading={loading} icon={<KeyRound size={18} />}>
            Lưu mật khẩu
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
