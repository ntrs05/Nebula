import { describe, expect, it } from 'vitest';
import { decodeMentions, encodeMentions, mentionQuery, suggestMentions } from './mentions';

const an = { id: '0195a1b2-1111-7222-8333-444455556666', name: 'An' };
const anNguyen = { id: '0195a1b2-1111-7222-8333-444455557777', name: 'An Nguyễn' };

describe('@nhắc tên', () => {
  it('đổi @Tên thành <@id>, ưu tiên tên dài và không đụng email', () => {
    expect(encodeMentions('chào @An Nguyễn và @An!', [an, anNguyen])).toBe(`chào <@${anNguyen.id}> và <@${an.id}>!`);
    expect(encodeMentions('mail a@An.com, @Anh ơi', [an])).toBe('mail a@An.com, @Anh ơi');
  });

  it('đổi ngược để hiển thị / sửa tin', () => {
    expect(decodeMentions(`chào <@${an.id}>`, [an])).toBe('chào @An');
    expect(decodeMentions(`chào <@${an.id}>`)).toBe('chào @người-dùng');
  });

  it('nhận ra đoạn đang gõ sau @ và gợi ý không phân biệt dấu', () => {
    expect(mentionQuery('hi @an ng', 9)).toEqual({ start: 3, query: 'an ng' });
    expect(mentionQuery('a@b', 3)).toBeNull();
    expect(suggestMentions([an, anNguyen], 'nguyen')).toEqual([anNguyen]);
  });
});
