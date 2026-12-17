import type { AppEventBus } from '@/shared/event-bus';
import { ApiError } from '@/shared/http';
import { topics, type RealtimeHub } from '@/shared/realtime';
import type {
  Channel,
  CreateChannelInput,
  CreateServerInput,
  Invitation,
  Member,
  NotifyLevel,
  PresenceStatus,
  Role,
  Server,
  ServerSettings,
} from '../domain/models';
import {
  defaultSettings,
  isDefaultSettings,
  isMentioned,
  muteUntil,
  normalizeChannelName,
  normalizeInviteCode,
  permissions,
  shouldCountUnread,
  validateChannel,
  validateServer,
} from '../domain/rules';
import type { ServerRepository, ServerSettingsRepository } from './ports';
import { resetServerStore, useServerStore } from './serverStore';

const upsert = <T>(list: T[], item: T, same: (a: T) => boolean) =>
  list.some(same) ? list.map((x) => (same(x) ? item : x)) : [...list, item];

/**
 * UC02 (Tạo / Tham gia Server) & UC03 (Tạo Kênh) — tầng Application.
 */
export class ServerService {
  private topicSubs = new Map<string, () => void>();

  constructor(
    private readonly repo: ServerRepository,
    private readonly settingsRepo: ServerSettingsRepository,
    private readonly bus: AppEventBus,
    private readonly hub: RealtimeHub,
  ) {
    // ---- SUBSCRIBE: phản ứng với sự kiện của module khác / từ realtime ----
    bus.subscribe('auth.loggedIn', ({ user }) => {
      useServerStore.setState({ meId: user.id });
      void this.loadMyServers();
      // cần cài đặt thông báo trước để biết server nào tắt âm
      void this.loadSettings().then(() => this.loadUnread());
      void this.loadInvitations();
    });
    bus.subscribe('auth.loggedOut', () => {
      this.topicSubs.forEach((off) => off());
      this.topicSubs.clear();
      resetServerStore();
    });
    bus.subscribe('channel.created', ({ channel }) => this.upsertChannel(channel));
    bus.subscribe('channel.removed', ({ channelId, serverId }) => this.removeChannel(serverId, channelId));
    bus.subscribe('member.joined', ({ member }) => this.upsertMember(member));
    // Ai đó đổi tên / ảnh -> cập nhật trong danh sách thành viên và lời mời
    bus.subscribe('user.profileChanged', ({ user }) =>
      useServerStore.setState((s) => ({
        members: Object.fromEntries(
          Object.entries(s.members).map(([id, list]) => [id, list.map((m) => (m.user.id === user.id ? { ...m, user: { ...m.user, ...user } } : m))]),
        ),
        invitations: s.invitations.map((i) => (i.invitedBy.id === user.id ? { ...i, invitedBy: { ...i.invitedBy, ...user } } : i)),
      })),
    );
    bus.subscribe('member.left', ({ serverId, userId }) => this.removeMember(serverId, userId));
    bus.subscribe('server.added', ({ serverId }) => {
      if (!useServerStore.getState().servers.some((x) => x.id === serverId)) void this.loadMyServers();
    });
    bus.subscribe('server.removed', ({ serverId, reason }) => this.handleRemoved(serverId, reason));
    bus.subscribe('server.updated', () => void this.loadMyServers());
    bus.subscribe('server.channelsChanged', ({ serverId }) => void this.reloadChannels(serverId));
    bus.subscribe('member.roleChanged', ({ serverId, userId, role }) => this.applyRole(serverId, userId, role));
    bus.subscribe('user.statusChanged', ({ userId, status }) => this.applyStatus(userId, status));
    bus.subscribe('notification.received', ({ notification }) => {
      if (notification.refType !== 'JoinRequest') return;
      // cùng loại thông báo cho lời mời và cho yêu cầu xin vào: chỉ báo "lời mời" khi đúng là có lời mời mới
      const before = useServerStore.getState().invitations.length;
      void this.loadInvitations().then(() => {
        const invited = useServerStore.getState().invitations.length > before;
        this.bus.publish('ui.toast', { kind: 'info', message: invited ? 'Bạn có lời mời vào một server mới' : 'Có cập nhật về yêu cầu tham gia server' });
      });
    });
    bus.subscribe('chat.message.created', ({ message }) => {
      const s = useServerStore.getState();
      if (!message.serverId) return;
      if (message.author.id === s.meId) return;
      if (message.channelId === s.activeChannelId) {
        // đang xem kênh: lưu mốc đã đọc để tải lại trang không báo lại
        this.bus.publish('server.markedRead', { serverId: message.serverId, channelIds: [message.channelId] });
        return;
      }
      if (!shouldCountUnread(s.settings[message.serverId], isMentioned(message.content, s.meId))) return;
      const prev = s.unread[message.channelId]?.count ?? 0;
      useServerStore.setState({
        unread: { ...s.unread, [message.channelId]: { serverId: message.serverId, count: prev + 1 } },
      });
    });
  }

  async loadMyServers(): Promise<void> {
    const servers = await this.repo.listMine();
    useServerStore.setState({ servers, serversLoaded: true });
    servers.forEach((s) => this.watch(s.id));
    this.bus.publish('server.listLoaded', { serverIds: servers.map((s) => s.id) });
  }

  /** Số chưa đọc lưu trên server, lọc theo cài đặt thông báo của từng server. */
  async loadUnread(): Promise<void> {
    try {
      const list = await this.repo.listUnread();
      const s = useServerStore.getState();
      const unread: typeof s.unread = {};
      for (const u of list) {
        const settings = s.settings[u.serverId];
        // đếm riêng tin thường và tin nhắc mình theo đúng quy tắc khi nhận realtime
        const count = (shouldCountUnread(settings, false) ? u.count - u.mentions : 0) + (shouldCountUnread(settings, true) ? u.mentions : 0);
        if (count > 0 && u.channelId !== s.activeChannelId) unread[u.channelId] = { serverId: u.serverId, count };
      }
      useServerStore.setState({ unread: { ...unread, ...s.unread } });
    } catch {
      /* không lấy được thì chỉ đếm tin mới */
    }
  }

  // ===== Cài đặt thông báo / tắt âm theo server (chuột phải vào server) =====

  async loadSettings(): Promise<void> {
    try {
      useServerStore.setState({ settings: await this.settingsRepo.list() });
    } catch {
      /* không có cài đặt thì dùng mặc định */
    }
  }

  setNotifyLevel(serverId: string, level: NotifyLevel): Promise<void> {
    return this.updateSettings(serverId, (cur) => ({ ...cur, level }));
  }

  muteServer(serverId: string, minutes: number | 'forever'): Promise<void> {
    return this.updateSettings(serverId, (cur) => ({ ...cur, mutedUntil: muteUntil(minutes) }));
  }

  unmuteServer(serverId: string): Promise<void> {
    return this.updateSettings(serverId, (cur) => ({ ...cur, mutedUntil: null }));
  }

  private async updateSettings(serverId: string, change: (cur: ServerSettings) => ServerSettings): Promise<void> {
    const before = useServerStore.getState().settings;
    const next = change(before[serverId] ?? defaultSettings);
    useServerStore.setState((s) => {
      const { [serverId]: _old, ...rest } = s.settings;
      void _old;
      return { settings: isDefaultSettings(next) ? rest : { ...rest, [serverId]: next } };
    });
    try {
      if (isDefaultSettings(next)) await this.settingsRepo.reset(serverId);
      else await this.settingsRepo.save(serverId, next);
    } catch (err) {
      useServerStore.setState({ settings: before });
      throw err;
    }
  }

  // ===== Đánh dấu đã đọc / rời server =====

  markServerRead(serverId: string): void {
    const s = useServerStore.getState();
    const unread = Object.fromEntries(Object.entries(s.unread).filter(([, u]) => u.serverId !== serverId));
    useServerStore.setState({ unread });
    const channelIds = (s.channels[serverId] ?? []).filter((c) => c.type === 'text').map((c) => c.id);
    this.bus.publish('server.markedRead', { serverId, channelIds });
  }

  async leaveServer(serverId: string): Promise<void> {
    const server = useServerStore.getState().servers.find((x) => x.id === serverId);
    await this.repo.leave(serverId);
    this.handleRemoved(serverId, 'Left');
    this.bus.publish('ui.toast', { kind: 'success', message: `Đã rời server${server ? ` "${server.name}"` : ''}` });
  }

  // ===== Mời người quen vào server =====

  inviteFriend(serverId: string, userId: string): Promise<void> {
    return this.repo.invite(serverId, userId);
  }

  async loadInvitations(): Promise<void> {
    try {
      useServerStore.setState({ invitations: await this.repo.listInvitations() });
    } catch {

    }
  }

  async respondInvitation(invitation: Invitation, accept: boolean): Promise<void> {
    await this.repo.respondInvitation(invitation.id, accept);
    useServerStore.setState((s) => ({ invitations: s.invitations.filter((i) => i.id !== invitation.id) }));
    if (accept) {
      await this.loadMyServers();
      this.bus.publish('ui.toast', { kind: 'success', message: `Bạn đã tham gia "${invitation.serverName}"` });
    }
  }

  async ensureServerData(serverId: string): Promise<Channel[]> {
    const state = useServerStore.getState();
    if (state.channels[serverId] && state.members[serverId]) return state.channels[serverId];
    const [channels, members] = await Promise.all([this.repo.listChannels(serverId), this.repo.listMembers(serverId)]);
    useServerStore.setState((s) => ({
      channels: { ...s.channels, [serverId]: channels },
      categories: { ...s.categories, [serverId]: this.repo.listCategories(serverId) },
      members: { ...s.members, [serverId]: members },
    }));
    return channels;
  }

  /** Tải lại kênh + category của một server đã mở (sau khi có thay đổi). */
  async reloadChannels(serverId: string): Promise<void> {
    if (!useServerStore.getState().channels[serverId]) return;
    const channels = await this.repo.listChannels(serverId);
    useServerStore.setState((s) => ({
      channels: { ...s.channels, [serverId]: channels },
      categories: { ...s.categories, [serverId]: this.repo.listCategories(serverId) },
    }));
  }

  currentUserId(): string | null {
    return useServerStore.getState().meId;
  }

  async open(serverId: string, channelId?: string): Promise<Channel | null> {
    useServerStore.setState({ activeServerId: serverId });
    const channels = await this.ensureServerData(serverId);
    const s = useServerStore.getState();
    const target =
      channels.find((c) => c.id === channelId) ??
      channels.find((c) => c.id === s.lastChannel[serverId]) ??
      channels.find((c) => c.type === 'text') ??
      channels[0] ??
      null;
    if (target) this.selectChannel(target);
    return target;
  }

  selectChannel(channel: Channel): void {
    const s = useServerStore.getState();
    const { [channel.id]: _read, ...unread } = s.unread;
    void _read;
    useServerStore.setState({
      activeServerId: channel.serverId,
      activeChannelId: channel.id,
      lastChannel: { ...s.lastChannel, [channel.serverId]: channel.id },
      unread,
    });
    // PUBLISH: chat sẽ tải lịch sử, voice sẽ tự tham gia nếu là kênh thoại
    this.bus.publish('channel.selected', { serverId: channel.serverId, channel });
  }

  clearActive(): void {
    useServerStore.setState({ activeServerId: null, activeChannelId: null });
  }

  listPublicServers(): Promise<Server[]> {
    return this.repo.listPublic();
  }

  async createServer(input: CreateServerInput): Promise<Server> {
    const error = validateServer(input);
    if (error) throw new ApiError(error, 400);
    const server = await this.repo.create({ ...input, name: input.name.trim(), description: input.description.trim() });
    this.addJoinedServer(server);
    this.bus.publish('ui.toast', { kind: 'success', message: `Đã tạo server "${server.name}"` });
    return server;
  }

  async joinByInvite(code: string): Promise<Server> {
    const normalized = normalizeInviteCode(code);
    if (!normalized) throw new ApiError('Vui lòng nhập mã mời', 400);
    const server = await this.repo.joinByInvite(normalized);
    this.addJoinedServer(server);
    return server;
  }

  async joinPublic(serverId: string): Promise<Server> {
    const server = await this.repo.join(serverId);
    this.addJoinedServer(server);
    return server;
  }

  async createChannel(serverId: string, input: CreateChannelInput): Promise<Channel> {
    const s = useServerStore.getState();
    const role = s.members[serverId]?.find((m) => m.user.id === s.meId)?.role;
    if (!permissions.canCreateChannel(role)) throw new ApiError('Chỉ quản trị viên mới được tạo kênh', 403);
    const error = validateChannel(input);
    if (error) throw new ApiError(error, 400);
    const channel = await this.repo.createChannel(serverId, {
      ...input,
      name: normalizeChannelName(input.name, input.type),
      topic: input.topic.trim(),
    });
    this.upsertChannel(channel);
    return channel;
  }

  /** Chủ server đổi một kênh sang riêng tư / công khai. */
  async setChannelPrivacy(channel: Channel, isPrivate: boolean): Promise<Channel> {
    const updated = await this.repo.setChannelPrivacy(channel, isPrivate);
    this.upsertChannel(updated);
    return updated;
  }

  listChannelMembers(channelId: string) {
    return this.repo.listChannelMembers(channelId);
  }

  addChannelMember(channelId: string, userId: string) {
    return this.repo.addChannelMember(channelId, userId);
  }

  removeChannelMember(channelId: string, userId: string) {
    return this.repo.removeChannelMember(channelId, userId);
  }

  private addJoinedServer(server: Server) {
    useServerStore.setState((s) => ({ servers: upsert(s.servers, server, (x) => x.id === server.id) }));
    this.watch(server.id);
    this.bus.publish('server.joined', { server });
  }

  private watch(serverId: string) {
    if (this.topicSubs.has(serverId)) return;
    this.topicSubs.set(serverId, this.hub.subscribe(topics.server(serverId)));
  }

  private upsertChannel(channel: Channel) {
    useServerStore.setState((s) => {
      const list = s.channels[channel.serverId];
      if (!list) return s;
      // vị trí từ realtime là số thứ tự của backend: giữ chỗ cũ, kênh mới xếp cuối
      const old = list.find((c) => c.id === channel.id);
      const placed = { ...channel, position: old?.position ?? Math.max(-1, ...list.map((c) => c.position)) + 1 };
      const next = upsert(list, placed, (c) => c.id === channel.id).sort((a, b) => a.position - b.position);
      return { channels: { ...s.channels, [channel.serverId]: next } };
    });
  }

  private removeChannel(serverId: string, channelId: string) {
    const before = useServerStore.getState();
    const list = before.channels[serverId];
    if (!list) return;
    const next = list.filter((c) => c.id !== channelId);
    useServerStore.setState((s) => ({ channels: { ...s.channels, [serverId]: next } }));
    if (before.activeChannelId === channelId) {
      const fallback = next.find((c) => c.type === 'text') ?? next[0];
      if (fallback) this.selectChannel(fallback);
      else useServerStore.setState({ activeChannelId: null });
    }
  }

  private removeMember(serverId: string, userId: string) {
    if (userId === useServerStore.getState().meId) return this.handleRemoved(serverId, 'Left');
    useServerStore.setState((s) => {
      const list = s.members[serverId];
      return list ? { members: { ...s.members, [serverId]: list.filter((m) => m.user.id !== userId) } } : s;
    });
  }

  private handleRemoved(serverId: string, reason: string) {
    const before = useServerStore.getState();
    const server = before.servers.find((x) => x.id === serverId);
    if (!server) return;
    this.topicSubs.get(serverId)?.();
    this.topicSubs.delete(serverId);
    useServerStore.setState((s) => {
      const { [serverId]: _c, ...channels } = s.channels;
      const { [serverId]: _m, ...members } = s.members;
      const { [serverId]: _s, ...settings } = s.settings;
      void _c;
      void _m;
      void _s;
      return {
        servers: s.servers.filter((x) => x.id !== serverId),
        channels,
        members,
        settings,
        unread: Object.fromEntries(Object.entries(s.unread).filter(([, u]) => u.serverId !== serverId)),
        ...(s.activeServerId === serverId ? { activeServerId: null, activeChannelId: null } : {}),
      };
    });
    if (reason !== 'Left') {
      const why = reason === 'Deleted' ? 'đã bị xóa' : reason === 'Banned' ? 'đã cấm bạn' : 'đã xóa bạn khỏi nhóm';
      this.bus.publish('ui.toast', { kind: 'info', message: `Server "${server.name}" ${why}` });
    }
  }

  private applyRole(serverId: string, userId: string, role: Role) {
    useServerStore.setState((s) => {
      const list = s.members[serverId];
      return {
        members: list ? { ...s.members, [serverId]: list.map((m) => (m.user.id === userId ? { ...m, role } : m)) } : s.members,
        servers: role === 'owner' ? s.servers.map((x) => (x.id === serverId ? { ...x, ownerId: userId } : x)) : s.servers,
      };
    });
  }

  private applyStatus(userId: string, status: string) {
    const next: PresenceStatus = status === 'Online' ? 'online' : status === 'Idle' ? 'idle' : status === 'DoNotDisturb' ? 'dnd' : 'offline';
    useServerStore.setState((s) => ({
      members: Object.fromEntries(
        Object.entries(s.members).map(([id, list]) => [id, list.map((m) => (m.user.id === userId ? { ...m, status: next } : m))]),
      ),
    }));
  }

  private upsertMember(member: Member) {
    useServerStore.setState((s) => {
      const list = s.members[member.serverId];
      if (!list) return s;
      return { members: { ...s.members, [member.serverId]: upsert(list, member, (m) => m.user.id === member.user.id) } };
    });
  }
}
