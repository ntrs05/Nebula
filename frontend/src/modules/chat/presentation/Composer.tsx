import { useEffect, useRef, useState, type ChangeEvent, type ClipboardEvent, type KeyboardEvent } from 'react';
import { CornerUpLeft, FileText, Paperclip, SendHorizontal, Smile, X } from 'lucide-react';
import { toast } from '@/shared/event-bus';
import { errorMessage } from '@/shared/http';
import { cn, formatBytes } from '@/shared/lib';
import { Avatar, IconButton } from '@/shared/ui';
import { useChatStore } from '../application/chatStore';
import { decodeMentions, encodeMentions, mentionQuery, suggestMentions, type MentionCandidate } from '../domain/mentions';
import type { PendingFile } from '../domain/models';
import { MAX_FILES_PER_MESSAGE, MAX_MESSAGE_LENGTH, isImage } from '../domain/rules';
import { chatService } from '../module';

const EMOJIS = ['😀', '😂', '🥹', '😍', '😎', '🤔', '😴', '😭', '👍', '👏', '🙏', '🔥', '🎉', '❤️', '💯', '✅', '🚀', '🎮', '🎧', '📚', '☕', '✨', '👀', '🤝'];

interface Props {
  channelId: string;
  serverId: string;
  channelName: string;
  /** Chat 1-1: placeholder dùng @tên thay vì #kênh. */
  direct?: boolean;
  files: PendingFile[];
  onFilesChange: (updater: (files: PendingFile[]) => PendingFile[]) => void;
  onAddFiles: (files: File[]) => void;
  /** Những người @nhắc được trong hội thoại này. */
  mentionCandidates?: MentionCandidate[];
}

/** UC04 (gửi tin nhắn) + UC06 (đính kèm file / hình ảnh). */
export function Composer({ channelId, serverId, channelName, direct = false, files, onFilesChange, onAddFiles, mentionCandidates = [] }: Props) {
  const replyingTo = useChatStore((s) => s.replyingTo[channelId]);
  const [query, setQuery] = useState<{ start: number; query: string } | null>(null);
  const [active, setActive] = useState(0);
  const picked = useRef<MentionCandidate[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setText('');
    setQuery(null);
    picked.current = [];
    textareaRef.current?.focus();
  }, [channelId]);

  useEffect(() => {
    if (replyingTo) textareaRef.current?.focus();
  }, [replyingTo]);

  // bot @nebula chỉ trả lời trong kênh server
  const everyone = direct ? mentionCandidates : [...mentionCandidates, { id: 'nebula', name: 'nebula' }];
  const suggestions = query ? suggestMentions(everyone, query.query) : [];

  function pick(candidate: MentionCandidate) {
    if (!query) return;
    const el = textareaRef.current;
    const caret = el?.selectionStart ?? text.length;
    const inserted = `@${candidate.name} `;
    setText(text.slice(0, query.start) + inserted + text.slice(caret));
    if (candidate.id !== 'nebula') picked.current = [candidate, ...picked.current];
    setQuery(null);
    const position = query.start + inserted.length;
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(position, position);
    });
  }

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [text]);

  async function submit() {
    if (sending) return;
    const content = text;
    const toSend = files;
    if (!content.trim() && toSend.length === 0) return;
    setSending(true);
    setText('');
    setQuery(null);
    try {
      const encoded = encodeMentions(content, mentionCandidates, picked.current);
      await chatService().send({ channelId, serverId }, encoded, toSend.map((f) => f.file), (index, ratio) =>
        onFilesChange((list) => list.map((f, i) => (i === index ? { ...f, progress: ratio } : f))),
      );
      toSend.forEach((f) => f.previewUrl && URL.revokeObjectURL(f.previewUrl));
      onFilesChange(() => []);
    } catch (err) {
      setText(content);
      onFilesChange((list) => list.map((f) => ({ ...f, progress: 0 })));
      toast.error(errorMessage(err));
    } finally {
      setSending(false);
      textareaRef.current?.focus();
    }
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (suggestions.length > 0 && !e.nativeEvent.isComposing) {
      const move = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
      if (move) {
        e.preventDefault();
        return setActive((i) => (i + move + suggestions.length) % suggestions.length);
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        return pick(suggestions[active] ?? suggestions[0]!);
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        return setQuery(null);
      }
    }
    if (e.key === 'Escape' && replyingTo) return chatService().setReplyingTo(channelId, undefined);
    // isComposing: đang gõ dấu bằng bộ gõ (Unikey/Telex) → không gửi
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void submit();
    }
  };

  const onChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    setText(e.target.value);
    setQuery(mentionQuery(e.target.value, e.target.selectionStart ?? e.target.value.length));
    setActive(0);
    if (e.target.value) chatService().notifyTyping(channelId, serverId);
  };

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = Array.from(e.clipboardData.files);
    if (pasted.length) {
      e.preventDefault();
      onAddFiles(pasted);
    }
  };

  const remove = (id: string) =>
    onFilesChange((list) => {
      const f = list.find((x) => x.id === id);
      if (f?.previewUrl) URL.revokeObjectURL(f.previewUrl);
      return list.filter((x) => x.id !== id);
    });

  const remaining = MAX_MESSAGE_LENGTH - text.length;

  return (
    <div className="relative px-4 pb-5">
      {suggestions.length > 0 && (
        <ul role="listbox" aria-label="Gợi ý nhắc tên" className="absolute bottom-full left-4 z-20 mb-1 w-72 animate-fade-in rounded-xl border border-white/10 bg-ink-950 p-1.5 shadow-2xl">
          {suggestions.map((c, i) => (
            <li key={c.id}>
              <button
                type="button"
                role="option"
                aria-selected={i === active}
                // mousedown để chọn trước khi ô soạn mất focus
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(c);
                }}
                className={cn('flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm', i === active ? 'bg-brand-400/15 text-white' : 'text-slate-200')}
              >
                <Avatar src={c.avatarUrl} name={c.name} size={22} />
                <span className="truncate">{c.name}</span>
                {c.id === 'nebula' && <span className="ml-auto text-xs text-muted">bot tóm tắt</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="rounded-2xl border border-white/5 bg-ink-700 focus-within:border-brand-400/50">
        {replyingTo && (
          <div className="flex items-center gap-2 border-b border-white/5 px-4 py-2 text-xs text-muted">
            <CornerUpLeft size={13} className="shrink-0" />
            <span className="shrink-0">
              Đang trả lời <b className="text-slate-200">{replyingTo.author.displayName}</b>
            </span>
            <span className="truncate">{decodeMentions(replyingTo.content, replyingTo.mentions)}</span>
            <button type="button" aria-label="Hủy trả lời" onClick={() => chatService().setReplyingTo(channelId, undefined)} className="ml-auto rounded p-0.5 hover:text-white">
              <X size={14} />
            </button>
          </div>
        )}
        {files.length > 0 && (
          <div className="flex gap-3 overflow-x-auto border-b border-white/5 p-3">
            {files.map((f) => (
              <div key={f.id} className="relative w-36 shrink-0 rounded-xl bg-ink-850 p-2">
                {f.previewUrl ? (
                  <img src={f.previewUrl} alt="" className="h-24 w-full rounded-lg object-cover" />
                ) : (
                  <div className="flex h-24 items-center justify-center rounded-lg bg-ink-900 text-aurora-300">
                    <FileText size={34} />
                  </div>
                )}
                <div className="mt-1.5 truncate text-xs text-slate-200">{f.file.name}</div>
                <div className="text-[10px] text-muted">{formatBytes(f.file.size)}</div>
                {sending && (
                  <div className="mt-1 h-1 overflow-hidden rounded-full bg-ink-600">
                    <div className="h-full bg-brand-400 transition-all" style={{ width: `${Math.round(f.progress * 100)}%` }} />
                  </div>
                )}
                {!sending && (
                  <button
                    onClick={() => remove(f.id)}
                    aria-label={`Bỏ ${f.file.name}`}
                    className="absolute -right-2 -top-2 rounded-full bg-rose-500 p-1 text-white shadow hover:bg-rose-400"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
        <div className="flex items-end gap-1 px-2 py-1.5">
          <IconButton
            label="Đính kèm file / hình ảnh"
            className="mb-1 h-9 w-9"
            onClick={() => fileInputRef.current?.click()}
            disabled={sending || files.length >= MAX_FILES_PER_MESSAGE}
          >
            <Paperclip size={20} />
          </IconButton>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              onAddFiles(Array.from(e.target.files ?? []));
              e.target.value = '';
            }}
          />
          <textarea
            ref={textareaRef}
            rows={1}
            value={text}
            onChange={onChange}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            maxLength={MAX_MESSAGE_LENGTH}
            placeholder={direct ? `Nhắn tin tới ${channelName}` : `Nhắn tin tới #${channelName}`}
            aria-label="Nội dung tin nhắn"
            className="max-h-[220px] min-h-[24px] flex-1 resize-none bg-transparent py-2.5 text-[15px] text-slate-100 placeholder:text-slate-500 focus:outline-none"
          />
          {remaining < 200 && <span className={cn('mb-3 text-xs', remaining < 20 ? 'text-rose-300' : 'text-muted')}>{remaining}</span>}
          <div className="relative mb-1">
            <IconButton label="Biểu tượng cảm xúc" className="h-9 w-9" onClick={() => setEmojiOpen((v) => !v)} active={emojiOpen}>
              <Smile size={20} />
            </IconButton>
            {emojiOpen && (
              <div className="absolute bottom-11 right-0 z-20 grid w-64 animate-fade-in grid-cols-8 gap-1 rounded-xl border border-white/10 bg-ink-950 p-2 shadow-2xl">
                {EMOJIS.map((e) => (
                  <button
                    key={e}
                    onClick={() => {
                      setText((t) => t + e);
                      setEmojiOpen(false);
                      textareaRef.current?.focus();
                    }}
                    className="rounded-lg p-1 text-xl hover:bg-white/10"
                  >
                    {e}
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            onClick={() => void submit()}
            disabled={sending || (!text.trim() && files.length === 0)}
            aria-label="Gửi"
            className="mb-1 flex h-9 w-9 items-center justify-center rounded-xl bg-brand-400 text-ink-950 transition hover:bg-brand-300 disabled:bg-ink-600 disabled:text-muted"
          >
            <SendHorizontal size={18} />
          </button>
        </div>
      </div>
    </div>
  );
}

export function toPendingFiles(files: File[]): PendingFile[] {
  return files.map((file) => ({
    id: `${file.name}-${file.size}-${Math.random().toString(36).slice(2)}`,
    file,
    previewUrl: isImage(file.type) ? URL.createObjectURL(file) : undefined,
    progress: 0,
  }));
}
