/** @nhắc tên: trong ô soạn là "@Tên", gửi lên backend là "<@id>". */
export interface MentionCandidate {
  id: string;
  name: string;
  avatarUrl?: string;
}

const TOKEN = /<@([0-9a-fA-F-]{36})>/g;
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Bỏ dấu tiếng Việt + chữ thường để gõ "an" vẫn tìm thấy "Ân". */
export const foldText = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/đ/gi, 'd').toLowerCase();

/** "<@id>" → "@Tên". */
export function decodeMentions(content: string, mentions: MentionCandidate[] = []): string {
  return content.replace(TOKEN, (_, id: string) => `@${mentions.find((m) => m.id === id)?.name ?? 'người-dùng'}`);
}

/**
 * "@Tên" → "<@id>". `picked` = người đã chọn từ gợi ý (ưu tiên khi trùng tên).
 * Tên dài khớp trước để "@An Nguyễn" không bị nhận thành "@An".
 */
export function encodeMentions(text: string, candidates: MentionCandidate[], picked: MentionCandidate[] = []): string {
  const byName = new Map<string, string>();
  for (const c of [...picked, ...candidates]) if (!byName.has(c.name)) byName.set(c.name, c.id);
  if (byName.size === 0) return text;
  const names = [...byName.keys()].sort((a, b) => b.length - a.length).map(escapeRegex);
  const pattern = new RegExp(`(^|\\s)@(${names.join('|')})(?![\\p{L}\\p{N}_])`, 'gu');
  return text.replace(pattern, (_, before: string, name: string) => `${before}<@${byName.get(name)}>`);
}

/** Đoạn "@…" đang gõ ngay trước con trỏ (null = không phải đang nhắc tên). */
export function mentionQuery(text: string, caret: number): { start: number; query: string } | null {
  const match = /(^|\s)@([^@\n]{0,32})$/.exec(text.slice(0, caret));
  if (!match) return null;
  return { start: match.index + match[1]!.length, query: match[2]! };
}

export function suggestMentions(candidates: MentionCandidate[], query: string, limit = 6): MentionCandidate[] {
  const q = foldText(query);
  return candidates.filter((c) => foldText(c.name).includes(q)).slice(0, limit);
}
