import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Check, X } from 'lucide-react';
import { serverIcons } from '@/shared/assets';
import { toast } from '@/shared/event-bus';
import { errorMessage } from '@/shared/http';
import { cn, formatDateTime } from '@/shared/lib';
import { Avatar, Button, Input, Modal, Textarea } from '@/shared/ui';
import { selectMyRole, useServerStore } from '../application/serverStore';
import type { BanEntry, JoinPolicy, JoinRequest, Server } from '../domain/models';
import { permissions } from '../domain/rules';
import { serverAdminService, serverService } from '../module';
import { MemberActions } from './MemberActions';

export type ServerSettingsTab = 'overview' | 'members' | 'bans' | 'requests';

const POLICIES: Array<{ id: JoinPolicy; title: string; hint: string }> = [
  { id: 'invite', title: 'Chỉ được mời', hint: 'Vào bằng lời mời hoặc mã mời.' },
  { id: 'request', title: 'Xin vào, chờ duyệt', hint: 'Hiện ở Khám phá, chủ / quản trị viên duyệt.' },
  { id: 'open', title: 'Công khai', hint: 'Hiện ở Khám phá, ai cũng vào được.' },
];

export function ServerSettingsModal({ server, initialTab, onClose }: { server: Server; initialTab: ServerSettingsTab; onClose: () => void }) {
  const role = useServerStore(selectMyRole(server.id));
  const isOwner = permissions.canManageServer(role);
  const canManageMembers = permissions.canManageMembers(role);
  const [tab, setTab] = useState<ServerSettingsTab>(initialTab);

  useEffect(() => {
    void serverService().ensureServerData(server.id).catch((err) => toast.error(errorMessage(err)));
  }, [server.id]);

  const tabs: Array<{ id: ServerSettingsTab; label: string; show: boolean }> = [
    { id: 'overview', label: 'Tổng quan', show: isOwner },
    { id: 'members', label: 'Thành viên', show: true },
    { id: 'bans', label: 'Bị cấm', show: canManageMembers },
    { id: 'requests', label: 'Yêu cầu vào', show: canManageMembers },
  ];
  const visible = tabs.filter((t) => t.show);
  const current = visible.some((t) => t.id === tab) ? tab : visible[0]!.id;

  return (
    <Modal open onClose={onClose} size="lg" title={`Cài đặt · ${server.name}`}>
      <nav role="tablist" className="mb-4 flex flex-wrap gap-1">
        {visible.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={current === t.id}
            onClick={() => setTab(t.id)}
            className={cn('rounded-lg px-3 py-1.5 text-sm font-medium', current === t.id ? 'bg-brand-400/15 text-white' : 'text-muted hover:bg-white/5 hover:text-white')}
          >
            {t.label}
          </button>
        ))}
      </nav>
      <div className="max-h-[60vh] overflow-y-auto pr-1">
        {current === 'overview' && <Overview server={server} onDeleted={onClose} />}
        {current === 'members' && <Members serverId={server.id} />}
        {current === 'bans' && <Bans serverId={server.id} />}
        {current === 'requests' && <Requests serverId={server.id} />}
      </div>
    </Modal>
  );
}

function Overview({ server, onDeleted }: { server: Server; onDeleted: () => void }) {
  const [form, setForm] = useState({ name: server.name, description: server.description, iconUrl: server.iconUrl, joinPolicy: server.joinPolicy });
  const [saving, setSaving] = useState(false);
  const [confirmName, setConfirmName] = useState('');
  const [deleting, setDeleting] = useState(false);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await serverAdminService().updateServer(server.id, form);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    setDeleting(true);
    try {
      await serverAdminService().deleteServer(server.id);
      onDeleted();
    } catch (err) {
      toast.error(errorMessage(err));
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={save} className="space-y-4">
        <Input label="Tên server" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <Textarea label="Mô tả" rows={2} maxLength={200} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        <div>
          <span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-300">Biểu tượng</span>
          <div className="flex flex-wrap gap-2">
            {serverIcons.map((src) => (
              <button
                key={src}
                type="button"
                aria-label="Chọn biểu tượng"
                aria-pressed={form.iconUrl === src}
                onClick={() => setForm({ ...form, iconUrl: src })}
                className={cn('rounded-xl border-2 p-1.5', form.iconUrl === src ? 'border-brand-400 bg-ink-700' : 'border-transparent hover:border-ink-500')}
              >
                <img src={src} alt="" className="h-9 w-9" />
              </button>
            ))}
          </div>
        </div>
        <fieldset className="space-y-2">
          <legend className="mb-1.5 text-xs font-bold uppercase tracking-wide text-slate-300">Cách tham gia</legend>
          {POLICIES.map((p) => (
            <label key={p.id} className="flex cursor-pointer items-center gap-3 rounded-xl border border-ink-600 bg-ink-900/50 p-3">
              <input type="radio" name="joinPolicy" checked={form.joinPolicy === p.id} onChange={() => setForm({ ...form, joinPolicy: p.id })} className="accent-brand-400" />
              <span>
                <span className="block text-sm font-semibold">{p.title}</span>
                <span className="block text-xs text-muted">{p.hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <Button type="submit" loading={saving}>
          Lưu thay đổi
        </Button>
      </form>

      <section className="space-y-3 rounded-xl border border-rose-400/30 bg-rose-500/5 p-4">
        <h3 className="font-semibold text-rose-200">Xóa server</h3>
        <p className="text-sm text-muted">Toàn bộ kênh và tin nhắn bị xóa, không hoàn tác được. Nhập đúng tên server để xác nhận.</p>
        <Input aria-label="Nhập tên server để xác nhận" value={confirmName} placeholder={server.name} onChange={(e) => setConfirmName(e.target.value)} />
        <Button variant="danger" loading={deleting} disabled={confirmName.trim() !== server.name} onClick={() => void remove()}>
          Xóa server
        </Button>
      </section>
    </div>
  );
}

function Members({ serverId }: { serverId: string }) {
  const members = useServerStore((s) => s.members[serverId]) ?? [];
  const meId = useServerStore((s) => s.meId);
  return (
    <ul className="space-y-1">
      {members.map((m) => (
        <li key={m.user.id} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-white/5">
          <Avatar src={m.user.avatarUrl} name={m.user.displayName} size={32} />
          <span className="min-w-0 flex-1 truncate text-sm">
            {m.user.displayName}
            {m.user.id === meId && <span className="ml-1 text-xs text-muted">(bạn)</span>}
          </span>
          <span className="text-xs text-muted">{m.role === 'owner' ? 'Chủ server' : m.role === 'moderator' ? 'Quản trị viên' : 'Thành viên'}</span>
          <MemberActions member={m} />
        </li>
      ))}
    </ul>
  );
}

function useList<T>(load: () => Promise<T[]>) {
  const [items, setItems] = useState<T[] | null>(null);
  const reload = useCallback(() => {
    load()
      .then(setItems)
      .catch((err) => {
        toast.error(errorMessage(err));
        setItems([]);
      });
    // load phụ thuộc serverId, được cố định bằng key của tab
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(reload, [reload]);
  return { items, reload };
}

function Bans({ serverId }: { serverId: string }) {
  const { items, reload } = useList<BanEntry>(() => serverAdminService().listBans(serverId));
  const unban = (userId: string) =>
    serverAdminService()
      .unban(serverId, userId)
      .then(reload)
      .catch((err) => toast.error(errorMessage(err)));

  if (!items) return <p className="text-sm text-muted">Đang tải…</p>;
  if (items.length === 0) return <p className="text-sm text-muted">Chưa cấm ai.</p>;
  return (
    <ul className="space-y-1">
      {items.map((b) => (
        <li key={b.userId} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-white/5">
          <Avatar src={b.avatarUrl} name={b.displayName} size={32} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm">{b.displayName}</span>
            <span className="block truncate text-xs text-muted">
              {formatDateTime(b.bannedAt)}
              {b.reason && ` · ${b.reason}`}
            </span>
          </span>
          <Button size="sm" variant="secondary" onClick={() => void unban(b.userId)}>
            Gỡ cấm
          </Button>
        </li>
      ))}
    </ul>
  );
}

function Requests({ serverId }: { serverId: string }) {
  const { items, reload } = useList<JoinRequest>(() => serverAdminService().listJoinRequests(serverId));
  const respond = (id: string, accept: boolean) =>
    serverAdminService()
      .respondRequest(id, accept)
      .then(reload)
      .catch((err) => toast.error(errorMessage(err)));

  if (!items) return <p className="text-sm text-muted">Đang tải…</p>;
  if (items.length === 0) return <p className="text-sm text-muted">Không có yêu cầu nào đang chờ.</p>;
  return (
    <ul className="space-y-1">
      {items.map((r) => (
        <li key={r.id} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-white/5">
          <Avatar src={r.avatarUrl} name={r.displayName} size={32} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm">{r.displayName}</span>
            <span className="block text-xs text-muted">{formatDateTime(r.createdAt)}</span>
          </span>
          <Button size="sm" icon={<Check size={15} />} onClick={() => void respond(r.id, true)}>
            Duyệt
          </Button>
          <Button size="sm" variant="ghost" icon={<X size={15} />} onClick={() => void respond(r.id, false)}>
            Từ chối
          </Button>
        </li>
      ))}
    </ul>
  );
}
