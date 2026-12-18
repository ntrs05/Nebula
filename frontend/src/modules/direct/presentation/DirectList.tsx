import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { EyeOff, MoreVertical, Trash2 } from 'lucide-react';
import { toast } from '@/shared/event-bus';
import { errorMessage } from '@/shared/http';
import { Avatar, Button, ContextMenu, Modal } from '@/shared/ui';
import { cn } from '@/shared/lib';
import { useDirectStore } from '../application/directStore';
import type { DirectChat } from '../domain/models';
import { directService } from '../module';

const fail = (err: unknown) => toast.error(errorMessage(err));

/** Danh sách chat 1-1 (hiện ở thanh bên của Trang chủ). */
export function DirectList({ onNavigate }: { onNavigate?: () => void }) {
  const navigate = useNavigate();
  const chats = useDirectStore((s) => s.chats);
  const activeId = useDirectStore((s) => s.activeId);
  const [menu, setMenu] = useState<{ chat: DirectChat; x: number; y: number } | null>(null);
  const [clearing, setClearing] = useState<DirectChat | null>(null);
  const [hidden, setHidden] = useState<DirectChat[] | null>(null);

  const open = (id: string) => {
    navigate(`/app/dm/${id}`);
    onNavigate?.();
  };

  const leaveIfViewing = (id: string) => {
    if (id === activeId) navigate('/app');
  };

  const hide = (chat: DirectChat) =>
    directService()
      .hide(chat.id)
      .then(() => {
        leaveIfViewing(chat.id);
        setHidden(null);
      })
      .catch(fail);

  const clear = (chat: DirectChat) =>
    directService()
      .clearHistory(chat.id)
      .then(() => leaveIfViewing(chat.id))
      .catch(fail)
      .finally(() => setClearing(null));

  const toggleHidden = () => {
    if (hidden) return setHidden(null);
    directService().listHidden().then(setHidden).catch(fail);
  };

  return (
    <div className="mt-4 flex min-h-0 flex-1 flex-col">
      <h3 className="px-4 pb-1 text-[11px] font-bold uppercase tracking-wider text-muted">Tin nhắn trực tiếp</h3>
      {chats.length === 0 && <p className="px-4 py-2 text-xs text-muted">Chưa có cuộc trò chuyện nào. Mở tab Bạn bè và bấm “Nhắn tin”.</p>}
      <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pb-2">
        {chats.map((c) => (
          <li
            key={c.id}
            className="group relative"
            onContextMenu={(e) => {
              e.preventDefault();
              setMenu({ chat: c, x: e.clientX, y: e.clientY });
            }}
          >
            <button
              onClick={() => open(c.id)}
              aria-current={c.id === activeId ? 'page' : undefined}
              className={cn(
                'flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition',
                c.id === activeId ? 'bg-brand-400/15 text-white' : c.hasUnread ? 'text-white hover:bg-white/5' : 'text-muted hover:bg-white/5 hover:text-slate-200',
              )}
            >
              <Avatar src={c.user.avatarUrl} name={c.user.displayName} size={32} />
              <span className={cn('min-w-0 flex-1 truncate text-[15px]', c.hasUnread && 'font-semibold')}>{c.user.displayName}</span>
              {c.hasUnread && <span aria-label="Có tin chưa đọc" className="h-2.5 w-2.5 shrink-0 rounded-full bg-nova-500" />}
            </button>
            <button
              type="button"
              aria-label={`Tùy chọn cuộc trò chuyện với ${c.user.displayName}`}
              onClick={(e) => setMenu({ chat: c, x: e.clientX, y: e.clientY })}
              className="absolute right-1.5 top-2 hidden rounded bg-ink-850 p-1 text-muted hover:text-white focus:block group-hover:block"
            >
              <MoreVertical size={14} />
            </button>
          </li>
        ))}
        <li>
          <button type="button" onClick={toggleHidden} className="px-2 py-1 text-xs text-muted hover:text-slate-200">
            {hidden ? 'Đóng danh sách đã ẩn' : 'Cuộc trò chuyện đã ẩn'}
          </button>
        </li>
        {hidden?.length === 0 && <li className="px-2 text-xs text-muted">Không có cuộc trò chuyện nào bị ẩn.</li>}
        {hidden?.map((c) => (
          <li key={c.id} className="flex items-center gap-2.5 px-2 py-1 text-muted">
            <Avatar src={c.user.avatarUrl} name={c.user.displayName} size={26} />
            <span className="min-w-0 flex-1 truncate text-sm">{c.user.displayName}</span>
            <button
              type="button"
              onClick={() =>
                void directService()
                  .unhide(c.id)
                  .then(() => setHidden(null))
                  .catch(fail)
              }
              className="text-xs font-semibold text-brand-300 hover:underline"
            >
              Bỏ ẩn
            </button>
          </li>
        ))}
      </ul>
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          items={[
            { key: 'hide', icon: <EyeOff size={16} />, label: 'Ẩn cuộc trò chuyện', onSelect: () => void hide(menu.chat) },
            { key: 'clear', icon: <Trash2 size={16} />, label: 'Xóa lịch sử phía tôi', danger: true, onSelect: () => setClearing(menu.chat) },
          ]}
        />
      )}
      {clearing && (
        <Modal
          open
          size="sm"
          onClose={() => setClearing(null)}
          title="Xóa lịch sử trò chuyện?"
          description={`Tin nhắn với ${clearing.user.displayName} bị ẩn khỏi phía bạn và không khôi phục được. Người kia vẫn xem được.`}
          footer={
            <>
              <Button variant="ghost" onClick={() => setClearing(null)}>
                Hủy
              </Button>
              <Button variant="danger" onClick={() => void clear(clearing)}>
                Xóa
              </Button>
            </>
          }
        >
          {null}
        </Modal>
      )}
    </div>
  );
}
