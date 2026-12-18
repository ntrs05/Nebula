import { useCallback, useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { toast } from '@/shared/event-bus';
import { errorMessage } from '@/shared/http';
import { formatBytes, formatDateTime } from '@/shared/lib';
import { Button, IconButton } from '@/shared/ui';
import type { StorageUsage, UploadedFile } from '../application/ports';
import { chatService } from '../module';

/** Tab "Tệp của tôi" trong Cài đặt: dung lượng đã dùng và xóa bớt tệp. */
export function MyFiles() {
  const [usage, setUsage] = useState<StorageUsage | null>(null);
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [confirming, setConfirming] = useState<string | null>(null);

  const load = useCallback(() => {
    chatService()
      .myFiles()
      .then(({ usage: u, files: f }) => {
        setUsage(u);
        setFiles(f);
      })
      .catch((err) => toast.error(errorMessage(err)));
  }, []);
  useEffect(load, [load]);

  const remove = (id: string) =>
    chatService()
      .deleteFile(id)
      .then(() => {
        setConfirming(null);
        load();
      })
      .catch((err) => toast.error(errorMessage(err)));

  if (!usage) return <p className="text-sm text-muted">Đang tải…</p>;
  const percent = Math.min(100, Math.round((usage.usedBytes / Math.max(1, usage.limitBytes)) * 100));

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-white/5 bg-ink-750 p-5">
        <p className="text-sm text-slate-300">
          Đã dùng <b className="text-white">{formatBytes(usage.usedBytes)}</b> / {formatBytes(usage.limitBytes)} ({percent}%)
        </p>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-ink-700">
          <div className="h-full bg-brand-400" style={{ width: `${percent}%` }} />
        </div>
      </section>
      {files.length === 0 ? (
        <p className="text-sm text-muted">Bạn chưa tải tệp nào.</p>
      ) : (
        <ul className="divide-y divide-white/5 rounded-2xl border border-white/5 bg-ink-750">
          {files.map((f) => (
            <li key={f.id} className="flex items-center gap-3 px-4 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-slate-100">{f.name}</span>
                <span className="block text-xs text-muted">
                  {formatBytes(f.size)} · {formatDateTime(f.createdAt)}
                </span>
              </span>
              {confirming === f.id ? (
                <>
                  <span className="text-xs text-rose-200">Tệp sẽ mất khỏi mọi tin nhắn</span>
                  <Button size="sm" variant="danger" onClick={() => void remove(f.id)}>
                    Xóa
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirming(null)}>
                    Hủy
                  </Button>
                </>
              ) : (
                <IconButton label={`Xóa ${f.name}`} danger onClick={() => setConfirming(f.id)}>
                  <Trash2 size={16} />
                </IconButton>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
