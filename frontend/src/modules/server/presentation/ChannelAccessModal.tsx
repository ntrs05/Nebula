import { useEffect, useState, type FormEvent } from 'react';
import { Lock, Trash2, UserMinus, UserPlus } from 'lucide-react';
import { toast } from '@/shared/event-bus';
import { errorMessage } from '@/shared/http';
import { Avatar, Button, Input, Modal } from '@/shared/ui';
import type { UserProfile } from '@/shared/types';
import { useServerStore } from '../application/serverStore';
import type { Channel } from '../domain/models';
import { serverAdminService, serverService } from '../module';

interface Props {
  channel: Channel;
  onClose: () => void;
}

/** Cài đặt một kênh: tên, chủ đề, quyền truy cập, xóa. */
export function ChannelAccessModal({ channel, onClose }: Props) {
  const members = useServerStore((s) => s.members[channel.serverId]) ?? [];
  const meId = useServerStore((s) => s.meId);
  const current = useServerStore((s) => s.channels[channel.serverId]?.find((c) => c.id === channel.id)) ?? channel;
  const isPrivate = current.isPrivate ?? false;
  const [allowed, setAllowed] = useState<UserProfile[]>([]);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState(channel.name);
  const [topic, setTopic] = useState(channel.topic);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const save = (e: FormEvent) => {
    e.preventDefault();
    void run(() => serverAdminService().updateChannel(current, { name, topic }));
  };

  useEffect(() => {
    if (!isPrivate) return setAllowed([]);
    serverService()
      .listChannelMembers(channel.id)
      .then(setAllowed)
      .catch((err) => toast.error(errorMessage(err)));
  }, [channel.id, isPrivate]);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const allowedIds = new Set(allowed.map((u) => u.id));
  const candidates = members.filter((m) => !allowedIds.has(m.user.id));

  return (
    <Modal open onClose={onClose} title={`Cài đặt kênh #${current.name}`}>
      <div className="max-h-[70vh] space-y-4 overflow-y-auto pr-1">
        <form onSubmit={save} className="space-y-3">
          <Input label="Tên kênh" value={name} onChange={(e) => setName(e.target.value)} />
          {current.type === 'text' && <Input label="Chủ đề" value={topic} maxLength={120} onChange={(e) => setTopic(e.target.value)} />}
          <Button type="submit" size="sm" loading={busy} disabled={name === current.name && topic === current.topic}>
            Lưu
          </Button>
        </form>
        <label className="flex items-center gap-3 rounded-xl border border-ink-600 bg-ink-900/50 p-3">
          <Lock size={20} className="text-slate-300" />
          <span className="flex-1">
            <span className="block font-semibold">Kênh riêng tư</span>
            <span className="block text-xs text-muted">Chỉ chủ server và những người bạn chọn mới thấy và đọc được kênh này.</span>
          </span>
          <input
            type="checkbox"
            checked={isPrivate}
            disabled={busy}
            onChange={(e) => void run(() => serverService().setChannelPrivacy(current, e.target.checked))}
            aria-label="Kênh riêng tư"
            className="h-5 w-5 accent-brand-400"
          />
        </label>

        {isPrivate && (
          <>
            <section>
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-300">Đang được vào ({allowed.length})</h3>
              <ul className="max-h-48 space-y-1 overflow-y-auto">
                {allowed.map((u) => (
                  <li key={u.id} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-white/5">
                    <Avatar src={u.avatarUrl} name={u.displayName} size={28} />
                    <span className="flex-1 truncate text-sm">{u.displayName}</span>
                    {u.id !== meId && (
                      <button
                        aria-label={`Bỏ ${u.displayName} khỏi kênh`}
                        title="Bỏ khỏi kênh"
                        disabled={busy}
                        onClick={() =>
                          void run(async () => {
                            await serverService().removeChannelMember(channel.id, u.id);
                            setAllowed((list) => list.filter((x) => x.id !== u.id));
                          })
                        }
                        className="rounded p-1 text-muted hover:text-rose-300"
                      >
                        <UserMinus size={16} />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
            <section>
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-300">Thêm thành viên</h3>
              {candidates.length === 0 ? (
                <p className="text-sm text-muted">Mọi thành viên server đều đã được vào.</p>
              ) : (
                <ul className="max-h-48 space-y-1 overflow-y-auto">
                  {candidates.map((m) => (
                    <li key={m.user.id} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-white/5">
                      <Avatar src={m.user.avatarUrl} name={m.user.displayName} size={28} />
                      <span className="flex-1 truncate text-sm">{m.user.displayName}</span>
                      <button
                        aria-label={`Thêm ${m.user.displayName} vào kênh`}
                        title="Thêm vào kênh"
                        disabled={busy}
                        onClick={() =>
                          void run(async () => {
                            await serverService().addChannelMember(channel.id, m.user.id);
                            setAllowed((list) => [...list, m.user]);
                          })
                        }
                        className="rounded p-1 text-muted hover:text-emerald-300"
                      >
                        <UserPlus size={16} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
        <div className="flex items-center gap-2 border-t border-white/5 pt-4">
          {confirmDelete ? (
            <>
              <span className="text-sm text-rose-200">Xóa kênh và toàn bộ tin nhắn?</span>
              <Button
                size="sm"
                variant="danger"
                loading={busy}
                onClick={() =>
                  void run(async () => {
                    await serverAdminService().deleteChannel(current);
                    onClose();
                  })
                }
              >
                Xóa hẳn
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>
                Không
              </Button>
            </>
          ) : (
            <Button size="sm" variant="ghost" icon={<Trash2 size={15} />} className="text-rose-300" onClick={() => setConfirmDelete(true)}>
              Xóa kênh
            </Button>
          )}
          <Button variant="ghost" className="ml-auto" onClick={onClose}>
            Đóng
          </Button>
        </div>
      </div>
    </Modal>
  );
}
