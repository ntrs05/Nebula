import { useState } from 'react';
import { toast } from '@/shared/event-bus';
import { errorMessage } from '@/shared/http';
import { cn } from '@/shared/lib';
import type { User, UserStatus } from '../domain/User';
import { authService } from '../module';

const OPTIONS: Array<{ id: UserStatus; label: string; hint: string; dot: string }> = [
  { id: 'online', label: 'Trực tuyến', hint: 'Mọi người thấy bạn đang hoạt động.', dot: 'bg-emerald-400' },
  { id: 'idle', label: 'Vắng mặt', hint: 'Đang online nhưng không ngồi máy.', dot: 'bg-amber-400' },
  { id: 'dnd', label: 'Không làm phiền', hint: 'Không bật thông báo tức thời.', dot: 'bg-rose-500' },
];

/** Trạng thái hiện diện + bật/tắt "đang soạn tin". */
export function PresenceCard({ user }: { user: User }) {
  const [busy, setBusy] = useState(false);
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-white/5 bg-ink-750 p-5">
      <h2 className="mb-4 font-display text-lg font-bold text-white">Trạng thái</h2>
      <div role="radiogroup" aria-label="Trạng thái" className="grid gap-2 sm:grid-cols-3">
        {OPTIONS.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={user.status === o.id}
            disabled={busy}
            onClick={() => void run(() => authService().setStatus(o.id))}
            className={cn('rounded-xl border p-3 text-left', user.status === o.id ? 'border-brand-400 bg-brand-400/10' : 'border-ink-600 hover:border-ink-500')}
          >
            <span className="flex items-center gap-2 text-sm font-semibold text-white">
              <span className={cn('h-2.5 w-2.5 rounded-full', o.dot)} />
              {o.label}
            </span>
            <span className="mt-1 block text-xs text-muted">{o.hint}</span>
          </button>
        ))}
      </div>
      <label className="mt-4 flex items-center gap-3 text-sm text-slate-200">
        <input
          type="checkbox"
          className="h-4 w-4 accent-brand-400"
          checked={user.typingIndicator}
          disabled={busy}
          onChange={(e) => void run(() => authService().setTypingIndicator(e.target.checked))}
        />
        Cho người khác thấy khi mình đang soạn tin
      </label>
    </section>
  );
}
