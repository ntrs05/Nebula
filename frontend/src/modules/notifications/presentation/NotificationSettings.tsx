import { useEffect, useState } from 'react';
import { toast } from '@/shared/event-bus';
import { errorMessage } from '@/shared/http';
import { notificationService } from '../module';

/** Tab "Thông báo" trong Cài đặt: cài đặt chung cho tài khoản. */
export function NotificationSettings() {
  const [mentionsOnly, setMentionsOnly] = useState<boolean | null>(null);

  useEffect(() => {
    notificationService()
      .getMentionsOnly()
      .then(setMentionsOnly)
      .catch((err) => toast.error(errorMessage(err)));
  }, []);

  const change = (value: boolean) => {
    setMentionsOnly(value);
    notificationService()
      .setMentionsOnly(value)
      .catch((err) => {
        setMentionsOnly(!value);
        toast.error(errorMessage(err));
      });
  };

  return (
    <section className="rounded-2xl border border-white/5 bg-ink-750 p-5">
      <label className="flex items-start gap-3 text-sm text-slate-200">
        <input
          type="checkbox"
          className="mt-0.5 h-4 w-4 accent-brand-400"
          checked={mentionsOnly ?? false}
          disabled={mentionsOnly === null}
          onChange={(e) => change(e.target.checked)}
        />
        <span>
          <b className="block text-white">Chỉ báo khi được @nhắc tên</b>
          <span className="text-muted">Tin nhắn thường sẽ không tạo thông báo. Cài đặt riêng của từng server: chuột phải vào biểu tượng server.</span>
        </span>
      </label>
    </section>
  );
}
