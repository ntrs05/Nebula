import { fallbackAvatar } from '@/shared/assets';
import { http } from '@/shared/http';
import type { ServerAdminRepository, UpdateChannelInput } from '../application/ports';
import type { BanEntry, JoinRequest, PendingRequest, Role, UpdateServerInput } from '../domain/models';
import { toChannel, toJoinPolicyDto, toRoleDto, type ChannelDto } from './httpMappers';

interface BanDto {
  userId: string;
  reason: string | null;
  bannedAt: string;
  displayName: string;
  avatarUrl: string | null;
}

interface JoinRequestDto {
  id: string;
  serverId: string;
  userId: string;
  type: 'Invite' | 'Request';
  createdAt: string;
  displayName: string;
  avatarUrl: string | null;
}

/** Quản lý server / kênh / thành viên qua REST API. */
export class HttpServerAdminRepository implements ServerAdminRepository {
  updateServer(serverId: string, input: UpdateServerInput): Promise<void> {
    return http<void>(`/servers/${serverId}`, {
      method: 'PUT',
      body: { name: input.name, description: input.description, avatarUrl: input.iconUrl || null, joinPolicy: toJoinPolicyDto(input.joinPolicy) },
    });
  }

  deleteServer(serverId: string): Promise<void> {
    return http<void>(`/servers/${serverId}`, { method: 'DELETE' });
  }

  kick(serverId: string, userId: string): Promise<void> {
    return http<void>(`/servers/${serverId}/members/${userId}`, { method: 'DELETE' });
  }

  ban(serverId: string, userId: string, reason: string): Promise<void> {
    return http<void>(`/servers/${serverId}/bans`, { method: 'POST', body: { userId, reason: reason || null } });
  }

  unban(serverId: string, userId: string): Promise<void> {
    return http<void>(`/servers/${serverId}/bans/${userId}`, { method: 'DELETE' });
  }

  async listBans(serverId: string): Promise<BanEntry[]> {
    return (await http<BanDto[]>(`/servers/${serverId}/bans`)).map((b) => ({
      userId: b.userId,
      reason: b.reason ?? '',
      bannedAt: b.bannedAt,
      displayName: b.displayName,
      avatarUrl: b.avatarUrl || fallbackAvatar(b.userId),
    }));
  }

  setRole(serverId: string, userId: string, role: Exclude<Role, 'owner'>): Promise<void> {
    return http<void>(`/servers/${serverId}/members/${userId}/role`, { method: 'PUT', body: { role: toRoleDto(role) } });
  }

  transferOwner(serverId: string, userId: string): Promise<void> {
    return http<void>(`/servers/${serverId}/owner`, { method: 'PUT', body: { userId } });
  }

  async updateChannel(channelId: string, input: UpdateChannelInput) {
    return toChannel(await http<ChannelDto>(`/channels/${channelId}`, { method: 'PUT', body: { name: input.name, topic: input.topic || null } }));
  }

  deleteChannel(channelId: string): Promise<void> {
    return http<void>(`/channels/${channelId}`, { method: 'DELETE' });
  }

  async createCategory(serverId: string, name: string): Promise<void> {
    await http(`/servers/${serverId}/categories`, { method: 'POST', body: { name } });
  }

  deleteCategory(categoryId: string): Promise<void> {
    return http<void>(`/categories/${categoryId}`, { method: 'DELETE' });
  }

  async requestToJoin(serverId: string): Promise<void> {
    await http(`/servers/${serverId}/join-requests`, { method: 'POST' });
  }

  async listJoinRequests(serverId: string): Promise<JoinRequest[]> {
    return (await http<JoinRequestDto[]>(`/servers/${serverId}/join-requests`)).map((r) => ({
      id: r.id,
      userId: r.userId,
      createdAt: r.createdAt,
      displayName: r.displayName,
      avatarUrl: r.avatarUrl || fallbackAvatar(r.userId),
    }));
  }

  async listMyRequests(): Promise<PendingRequest[]> {
    return (await http<JoinRequestDto[]>('/join-requests/mine')).filter((r) => r.type === 'Request').map((r) => ({ id: r.id, serverId: r.serverId }));
  }

  respondRequest(requestId: string, accept: boolean): Promise<void> {
    return http<void>(`/join-requests/${requestId}/respond`, { method: 'POST', body: { accept } });
  }

  cancelRequest(requestId: string): Promise<void> {
    return http<void>(`/join-requests/${requestId}/cancel`, { method: 'POST' });
  }
}
