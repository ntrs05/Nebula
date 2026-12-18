import { chatService } from '../module';

/** Cuộn tới một tin (tải thêm lịch sử nếu cần) rồi nhấp nháy để dễ thấy. */
export async function jumpToMessage(channelId: string, messageId: string): Promise<void> {
  await chatService().ensureLoaded(channelId, messageId);
  requestAnimationFrame(() => {
    const el = document.getElementById(`msg-${messageId}`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.add('flash');
    setTimeout(() => el.classList.remove('flash'), 1600);
  });
}
