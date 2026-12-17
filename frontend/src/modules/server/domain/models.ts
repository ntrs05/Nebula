import type { ID, UserProfile } from '@/shared/types';

export interface Server {
  id: ID;
  name: string;
  iconUrl: string;
  description: string;
  ownerId: ID;
  inviteCode: string;
  isPublic: boolean;
  joinPolicy: JoinPolicy;
  createdAt: string;
  memberCount?: number;
}

/** invite = chỉ được mời; request = xin vào, chờ duyệt; open = ai cũng vào được. */
export type JoinPolicy = 'invite' | 'request' | 'open';

export interface Category {
  id: ID;
  name: string;
}

export type ChannelType = 'text' | 'voice';

export interface Channel {
  id: ID;
  serverId: ID;
  name: string;
  type: ChannelType;
  topic: string;
  position: number;
  createdAt: string;
  isPrivate?: boolean;
  categoryId?: ID | null;
}

/** owner = chủ server, moderator = quản trị viên, member = thành viên. */
export type Role = 'owner' | 'moderator' | 'member';

export interface Member {
  serverId: ID;
  user: UserProfile;
  role: Role;
  joinedAt: string;
  status?: PresenceStatus;
}

export type PresenceStatus = 'online' | 'idle' | 'dnd' | 'offline';

export interface UpdateServerInput {
  name: string;
  description: string;
  iconUrl: string;
  joinPolicy: JoinPolicy;
}

export interface BanEntry {
  userId: ID;
  displayName: string;
  avatarUrl: string;
  reason: string;
  bannedAt: string;
}

/** Yêu cầu xin vào đang chờ duyệt. */
export interface JoinRequest {
  id: ID;
  userId: ID;
  displayName: string;
  avatarUrl: string;
  createdAt: string;
}

/** Yêu cầu xin vào do chính mình gửi. */
export interface PendingRequest {
  id: ID;
  serverId: ID;
}

export interface CreateServerInput {
  name: string;
  iconUrl: string;
  description: string;
  isPublic: boolean;
}

export interface CreateChannelInput {
  name: string;
  type: ChannelType;
  topic: string;
  isPrivate?: boolean;
  memberIds?: string[];
  categoryId?: string | null;
}

/** Mức thông báo của CẢ một server */
export type NotifyLevel = 'all' | 'mentions' | 'nothing';

export interface ServerSettings {
  level: NotifyLevel;
  mutedUntil: string | null;
}

/** Lời mời vào server do người khác gửi, đang chờ mình trả lời. */
export interface Invitation {
  id: ID;
  serverId: ID;
  serverName: string;
  iconUrl: string;
  memberCount: number;
  invitedBy: UserProfile;
  createdAt: string;
}
