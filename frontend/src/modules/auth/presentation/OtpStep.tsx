import { useEffect, useState, type FormEvent } from 'react';
import { MailCheck } from 'lucide-react';
import { toast } from '@/shared/event-bus';
import { errorMessage } from '@/shared/http';
import { Button, Input } from '@/shared/ui';
import type { PendingRegistration } from '../domain/User';
import { authService } from '../module';

/** Bước 2 của đăng ký: nhập mã OTP 6 số đã gửi tới email. */
export function OtpStep({ pending, onVerified, onBack }: { pending: PendingRegistration; onVerified: () => void; onBack: () => void }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [wait, setWait] = useState(pending.resendAfterSeconds);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (code.length !== 6) return setError('Mã gồm 6 chữ số');
    setLoading(true);
    setError('');
    try {
      await authService().verifyRegistration(pending.ticket, code);
      onVerified();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  async function resend() {
    setError('');
    try {
      await authService().resendRegistrationCode(pending.ticket);
      setWait(pending.resendAfterSeconds);
      setCode('');
      toast.success('Đã gửi mã mới');
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <>
      <h2 className="text-center font-display text-2xl font-bold">Nhập mã xác minh</h2>
      <p className="mt-2 text-center text-sm text-muted">
        Mã 6 số đã được gửi tới <b className="text-slate-200">{pending.email}</b>. Kiểm tra cả mục thư rác.
      </p>
      <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
        <Input
          label="Mã xác minh"
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="000000"
          className="text-center text-2xl tracking-[0.5em]"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          autoFocus
        />
        {error && (
          <div role="alert" className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">
            {error}
          </div>
        )}
        <Button type="submit" size="lg" className="w-full" loading={loading} icon={<MailCheck size={18} />}>
          Xác minh và tạo tài khoản
        </Button>
      </form>
      <div className="mt-4 flex items-center justify-between text-sm">
        <button type="button" onClick={onBack} className="text-muted hover:text-white">
          Đổi email
        </button>
        <button type="button" disabled={wait > 0} onClick={() => void resend()} className="font-semibold text-brand-300 hover:underline disabled:text-muted disabled:no-underline">
          {wait > 0 ? `Gửi lại mã (${wait}s)` : 'Gửi lại mã'}
        </button>
      </div>
    </>
  );
}
