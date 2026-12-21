import { useState } from 'react';
import { Ban, Crown, MoreVertical, Shield, ShieldOff, UserMinus } from 'lucide-react';
import { toast } from '@/shared/event-bus';
import { errorMessage } from '@/shared/http';
import { Button, ContextMenu, IconButton, Input, Modal, type MenuItem } from '@/shared/ui';
import { selectMyRole, useServerStore } from '../application/serverStore';
import type { Member } from '../domain/models';
import { permissions } from '../domain/rules';
import { serverAdminService } from '../module';

type Confirm = 'kick' | 'ban' | 'transfer';

const TEXT: Record<Confirm, { title: (name: string) => string; body: string; action: string }> = {
  kick: { title: (n) => `Xóa ${n} khỏi server?`, body: 'Họ có thể vào lại nếu được mời hoặc có mã mời.', action: 'Xóa khỏi server' },
  ban: { title: (n) => `Cấm ${n}?`, body: 'Họ bị xóa khỏi server và không vào lại được cho tới khi gỡ cấm.', action: 'Cấm' },
  transfer: { title: (n) => `Chuyển quyền chủ server cho ${n}?`, body: 'Bạn sẽ trở thành quản trị viên. Chỉ chủ mới lấy lại được quyền cho bạn.', action: 'Chuyển quyền' },
};

/** Nút ⋮ cạnh một thành viên: phong / hạ quyền, chuyển chủ, xóa, cấm. Không có quyền thì không hiện. */
export function MemberActions({ member }: { member: Member }) {
  const meId = useServerStore((s) => s.meId);
  const myRole = useServerStore(selectMyRole(member.serverId));
  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const isOwner = myRole === 'owner';
  const canRemove = permissions.canRemoveMember(myRole, member.role);
  if (member.user.id === meId || (!isOwner && !canRemove)) return null;

  const { serverId } = member;
  const userId = member.user.id;
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
      setConfirm(null);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const items: MenuItem[] = [];
  if (isOwner) {
    items.push(
      member.role === 'moderator'
        ? { key: 'demote', icon: <ShieldOff size={16} />, label: 'Hạ xuống thành viên', onSelect: () => void run(() => serverAdminService().setRole(serverId, userId, 'member')) }
        : { key: 'promote', icon: <Shield size={16} />, label: 'Phong quản trị viên', onSelect: () => void run(() => serverAdminService().setRole(serverId, userId, 'moderator')) },
      { key: 'transfer', icon: <Crown size={16} />, label: 'Chuyển quyền chủ server', onSelect: () => setConfirm('transfer') },
    );
  }
  if (canRemove) {
    items.push(
      { key: 'kick', icon: <UserMinus size={16} />, label: 'Xóa khỏi server', danger: true, separatorBefore: isOwner, onSelect: () => setConfirm('kick') },
      { key: 'ban', icon: <Ban size={16} />, label: 'Cấm khỏi server', danger: true, onSelect: () => setConfirm('ban') },
    );
  }

  const confirmed = () => {
    if (confirm === 'kick') return run(() => serverAdminService().kick(serverId, userId));
    if (confirm === 'ban') return run(() => serverAdminService().ban(serverId, userId, reason));
    return run(() => serverAdminService().transferOwner(serverId, userId));
  };

  return (
    <>
      <IconButton
        label={`Quản lý ${member.user.displayName}`}
        className="h-7 w-7"
        onClick={(e) => setAnchor({ x: e.clientX, y: e.clientY })}
      >
        <MoreVertical size={15} />
      </IconButton>
      {anchor && <ContextMenu x={anchor.x} y={anchor.y} items={items} onClose={() => setAnchor(null)} />}
      {confirm && (
        <Modal
          open
          size="sm"
          onClose={() => setConfirm(null)}
          title={TEXT[confirm].title(member.user.displayName)}
          description={TEXT[confirm].body}
          footer={
            <>
              <Button variant="ghost" onClick={() => setConfirm(null)}>
                Hủy
              </Button>
              <Button variant="danger" loading={busy} onClick={() => void confirmed()}>
                {TEXT[confirm].action}
              </Button>
            </>
          }
        >
          {confirm === 'ban' && <Input label="Lý do (không bắt buộc)" value={reason} onChange={(e) => setReason(e.target.value)} />}
        </Modal>
      )}
    </>
  );
}
