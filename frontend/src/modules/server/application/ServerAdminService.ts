import type { AppEventBus } from '@/shared/event-bus';
import { ApiError } from '@/shared/http';
import type { Channel, ChannelType, Role, UpdateServerInput } from '../domain/models';
import { normalizeChannelName, validateServer } from '../domain/rules';
import type { ServerAdminRepository, UpdateChannelInput } from './ports';
import type { ServerService } from './ServerService';

/** Cài đặt server: thông tin, thành viên, cấm, yêu cầu tham gia, kênh. Server vẫn kiểm tra quyền ở từng API. */
export class ServerAdminService {
  constructor(
    private readonly repo: ServerAdminRepository,
    private readonly servers: ServerService,
    private readonly bus: AppEventBus,
  ) {}

  async updateServer(serverId: string, input: UpdateServerInput): Promise<void> {
    const error = validateServer({ ...input, isPublic: input.joinPolicy === 'open' });
    if (error) throw new ApiError(error, 400);
    await this.repo.updateServer(serverId, { ...input, name: input.name.trim(), description: input.description.trim() });
    await this.servers.loadMyServers();
    this.toast('Đã lưu thay đổi');
  }

  async deleteServer(serverId: string): Promise<void> {
    await this.repo.deleteServer(serverId);
    this.bus.publish('server.removed', { serverId, reason: 'Left' });
    this.toast('Đã xóa server');
  }

  async kick(serverId: string, userId: string): Promise<void> {
    await this.repo.kick(serverId, userId);
    this.bus.publish('member.left', { serverId, userId });
  }

  async ban(serverId: string, userId: string, reason: string): Promise<void> {
    await this.repo.ban(serverId, userId, reason.trim());
    this.bus.publish('member.left', { serverId, userId });
  }

  unban(serverId: string, userId: string) {
    return this.repo.unban(serverId, userId);
  }

  listBans(serverId: string) {
    return this.repo.listBans(serverId);
  }

  async setRole(serverId: string, userId: string, role: Exclude<Role, 'owner'>): Promise<void> {
    await this.repo.setRole(serverId, userId, role);
    this.bus.publish('member.roleChanged', { serverId, userId, role });
  }

  async transferOwner(serverId: string, userId: string): Promise<void> {
    await this.repo.transferOwner(serverId, userId);
    const me = this.servers.currentUserId();
    this.bus.publish('member.roleChanged', { serverId, userId, role: 'owner' });
    if (me) this.bus.publish('member.roleChanged', { serverId, userId: me, role: 'moderator' });
    this.toast('Đã chuyển quyền chủ server');
  }

  async updateChannel(channel: Channel, input: UpdateChannelInput): Promise<void> {
    const name = normalizeChannelName(input.name, channel.type as ChannelType);
    if (name.length < 2 || name.length > 40) throw new ApiError('Tên kênh dài 2–40 ký tự', 400);
    const updated = await this.repo.updateChannel(channel.id, { name, topic: input.topic.trim() });
    this.bus.publish('channel.created', { channel: updated });
    this.toast('Đã lưu kênh');
  }

  async deleteChannel(channel: Channel): Promise<void> {
    await this.repo.deleteChannel(channel.id);
    this.bus.publish('channel.removed', { serverId: channel.serverId, channelId: channel.id });
  }

  async createCategory(serverId: string, name: string): Promise<void> {
    if (!name.trim()) throw new ApiError('Nhập tên category', 400);
    await this.repo.createCategory(serverId, name.trim());
    await this.servers.reloadChannels(serverId);
  }

  async deleteCategory(serverId: string, categoryId: string): Promise<void> {
    await this.repo.deleteCategory(categoryId);
    await this.servers.reloadChannels(serverId);
  }

  requestToJoin(serverId: string) {
    return this.repo.requestToJoin(serverId);
  }

  listJoinRequests(serverId: string) {
    return this.repo.listJoinRequests(serverId);
  }

  listMyRequests() {
    return this.repo.listMyRequests();
  }

  respondRequest(requestId: string, accept: boolean) {
    return this.repo.respondRequest(requestId, accept);
  }

  cancelRequest(requestId: string) {
    return this.repo.cancelRequest(requestId);
  }

  private toast(message: string) {
    this.bus.publish('ui.toast', { kind: 'success', message });
  }
}
