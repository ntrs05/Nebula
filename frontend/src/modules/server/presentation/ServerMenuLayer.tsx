import { useEffect, useState, type ReactNode } from 'react';
import type { Server } from '../domain/models';
import { InviteModal } from './InviteModal';
import { LeaveServerModal } from './LeaveServerModal';
import { ServerContextMenu } from './ServerContextMenu';
import { ServerSettingsModal, type ServerSettingsTab } from './ServerSettingsModal';
import { serverService } from '../module';

interface Props {
  server: Server;
  anchor: { x: number; y: number } | null;
  onCloseMenu: () => void;
  renderInviteExtra?: (server: Server) => ReactNode;
}

export function ServerMenuLayer({ server, anchor, onCloseMenu, renderInviteExtra }: Props) {
  const [inviteOpen, setInviteOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<ServerSettingsTab | null>(null);

  // menu mở từ thanh server: cần danh sách thành viên để biết quyền của mình
  useEffect(() => {
    if (anchor) void serverService().ensureServerData(server.id).catch(() => {});
  }, [anchor, server.id]);

  return (
    <>
      {anchor && (
        <ServerContextMenu
          server={server}
          x={anchor.x}
          y={anchor.y}
          onClose={onCloseMenu}
          onInvite={() => setInviteOpen(true)}
          onLeave={() => setLeaveOpen(true)}
          onSettings={() => setSettingsTab('overview')}
        />
      )}
      <InviteModal server={server} open={inviteOpen} onClose={() => setInviteOpen(false)} extra={renderInviteExtra?.(server)} />
      <LeaveServerModal
        server={server}
        open={leaveOpen}
        onClose={() => setLeaveOpen(false)}
        onTransfer={() => {
          setLeaveOpen(false);
          setSettingsTab('members');
        }}
      />
      {settingsTab && <ServerSettingsModal server={server} initialTab={settingsTab} onClose={() => setSettingsTab(null)} />}
    </>
  );
}
