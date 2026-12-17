import { useState } from 'react';
import { toast } from '@/shared/event-bus';
import { errorMessage } from '@/shared/http';
import { adminService } from '../module';
import { useLoad } from './useLoad';

/** Cài đặt hệ thống. */
export function SettingsTab() {
  const { data, error, reload } = useLoad(() => adminService().getAllowServerCreation(), []);
  const [busy, setBusy] = useState(false);

  const change = async (value: boolean) => {
    setBusy(true);
    try {
      await adminService().setAllowServerCreation(value);
      toast.success('Đã cập nhật cài đặt');
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (error) return <p className="text-sm text-rose-300">{error}</p>;
  return (
    <section className="rounded-xl border border-white/5 bg-ink-850 p-4">
      <label className="flex items-start gap-3 text-sm text-slate-200">
        <input
          type="checkbox"
          className="mt-0.5 h-4 w-4 accent-brand-400"
          checked={data === true}
          disabled={busy || typeof data !== 'boolean'}
          onChange={(e) => void change(e.target.checked)}
        />
        <span>
          <b className="block text-white">Cho phép người dùng tạo server</b>
          <span className="text-muted">Tắt thì chỉ admin hệ thống tạo được server mới.</span>
        </span>
      </label>
    </section>
  );
}
