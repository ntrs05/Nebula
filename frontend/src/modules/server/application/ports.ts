import type { UserProfile } from '@/shared/types';
import type {
  BanEntry,
  Category,
  Channel,
  CreateChannelInput,
  CreateServerInput,
  Invitation,
  JoinRequest,
  Member,
  PendingRequest,
  Role,
  Server,
  ServerSettings,
  UpdateServerInput,
} from '../domain/models';

export interface UpdateChannelInput {
  name: string;
  topic: string;
}

export interface ServerAdminRepository {
  updateServer(serverId: string, input: UpdateServerInput): Promise<void>;
  deleteServer(serverId: string): Promise<void>;
  kick(serverId: string, userId: string): Promise<void>;
  ban(serverId: string, userId: string, reason: string): Promise<void>;
  unban(serverId: string, userId: string): Promise<void>;
  listBans(serverId: string): Promise<BanEntry[]>;
  setRole(serverId: string, userId: string, role: Exclude<Role, 'owner'>): Promise<void>;
  transferOwner(serverId: string, userId: string): Promise<void>;
  updateChannel(channelId: string, input: UpdateChannelInput): Promise<Channel>;
  deleteChannel(channelId: string): Promise<void>;
  createCategory(serverId: string, name: string): Promise<void>;
  deleteCategory(categoryId: string): Promise<void>;
  requestToJoin(serverId: string): Promise<void>;
  listJoinRequests(serverId: string): Promise<JoinRequest[]>;
  listMyRequests(): Promise<PendingRequest[]>;
  respondRequest(requestId: string, accept: boolean): Promise<void>;
  cancelRequest(requestId: string): Promise<void>;
}

export interface ServerRepository {
  listMine(): Promise<Server[]>;
  listPublic(): Promise<Server[]>;
  create(input: CreateServerInput): Promise<Server>;
  joinByInvite(code: string): Promise<Server>;
  join(serverId: string): Promise<Server>;
  leave(serverId: string): Promise<void>;
  listChannels(serverId: string): Promise<Channel[]>;
  /** Category của lần listChannels gần nhất. */
  listCategories(serverId: string): Category[];
  createChannel(serverId: string, input: CreateChannelInput): Promise<Channel>;
  setChannelPrivacy(channel: Channel, isPrivate: boolean): Promise<Channel>;
  listChannelMembers(channelId: string): Promise<UserProfile[]>;
  addChannelMember(channelId: string, userId: string): Promise<void>;
  removeChannelMember(channelId: string, userId: string): Promise<void>;
  listMembers(serverId: string): Promise<Member[]>;
  invite(serverId: string, userId: string): Promise<void>;
  listInvitations(): Promise<Invitation[]>;
  respondInvitation(invitationId: string, accept: boolean): Promise<void>;
  /** Số tin chưa đọc đang lưu trên server (để còn đúng sau khi tải lại trang). */
  listUnread(): Promise<Array<{ channelId: string; serverId: string; count: number; mentions: number }>>;
}

/** Cài đặt thông báo / tắt âm của TỪNG server, lưu theo người dùng. */
export interface ServerSettingsRepository {
  list(): Promise<Record<string, ServerSettings>>;
  save(serverId: string, settings: ServerSettings): Promise<void>;
  reset(serverId: string): Promise<void>;
}
