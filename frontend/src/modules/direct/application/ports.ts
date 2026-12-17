import type { DirectChat } from '../domain/models';

export interface DirectRepository {
  list(): Promise<DirectChat[]>;
  /** Mở (hoặc tạo nếu chưa có) cuộc trò chuyện với một người bạn. Server từ chối nếu chưa là bạn bè. */
  open(userId: string): Promise<DirectChat>;
  listArchived(): Promise<DirectChat[]>;
  setArchived(conversationId: string, archived: boolean): Promise<void>;
  /** Xóa lịch sử chỉ phía mình. */
  clear(conversationId: string): Promise<void>;
}
