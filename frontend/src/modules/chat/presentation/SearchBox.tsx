import { useEffect, useRef, useState } from 'react';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { errorMessage } from '@/shared/http';
import { formatDateTime } from '@/shared/lib';
import { Avatar, Spinner } from '@/shared/ui';
import type { Message } from '../domain/models';
import { chatService } from '../module';
import type { SearchFilters } from '../application/ports';
import type { MentionCandidate } from '../domain/mentions';
import { jumpToMessage } from './jumpToMessage';
import { MessageContent } from './MessageContent';

/** UC05 — Tìm kiếm trong lịch sử tin nhắn của kênh. */
export function SearchBox({ channelId, people = [] }: { channelId: string; people?: MentionCandidate[] }) {
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<SearchFilters>({});
  const [showFilters, setShowFilters] = useState(false);
  const filtering = !!(filters.senderId || filters.from || filters.to);
  const [results, setResults] = useState<Message[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setQuery('');
    setResults(null);
    setFilters({});
    setShowFilters(false);
  }, [channelId]);

  useEffect(() => {
    const q = query.trim();
    // có bộ lọc thì tìm được cả khi chưa gõ từ khóa
    if (q.length < 2 && !filtering) {
      setResults(null);
      return;
    }
    setLoading(true);
    const t = setTimeout(() => {
      chatService()
        .search(channelId, q, filters)
        .then((r) => {
          setResults(r);
          setError('');
        })
        .catch((err) => setError(errorMessage(err)))
        .finally(() => setLoading(false));
    }, 300);
    return () => clearTimeout(t);
  }, [query, filters, filtering, channelId]);

  useEffect(() => {
    if (results === null) return;
    const onDown = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setResults(null);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [results]);

  const jump = async (m: Message) => {
    setResults(null);
    await jumpToMessage(channelId, m.id);
  };

  return (
    <div ref={boxRef} className="relative flex items-center gap-1">
      <button
        type="button"
        aria-label="Bộ lọc tìm kiếm"
        title="Lọc theo người gửi / ngày"
        aria-pressed={showFilters}
        onClick={() => {
          setShowFilters((v) => !v);
          if (showFilters) setFilters({});
        }}
        className={`rounded-lg p-1.5 hover:bg-white/5 ${showFilters || filtering ? 'text-brand-300' : 'text-muted'}`}
      >
        <SlidersHorizontal size={15} />
      </button>
      {showFilters && !results && (
        <div className="absolute right-0 top-10 z-30 w-64 space-y-2 rounded-xl border border-white/10 bg-ink-950 p-3 text-xs shadow-2xl">
          <FilterFields people={people} filters={filters} onChange={setFilters} />
        </div>
      )}
      <label className="flex h-8 w-40 items-center gap-1.5 rounded-lg bg-ink-950/70 px-2 text-sm transition-all focus-within:w-56 lg:w-48 lg:focus-within:w-64">
        <Search size={15} className="shrink-0 text-muted" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Tìm tin nhắn"
          aria-label="Tìm trong lịch sử tin nhắn"
          className="min-w-0 flex-1 bg-transparent text-slate-100 placeholder:text-slate-500 focus:outline-none"
        />
        {loading ? (
          <Spinner size={14} className="text-muted" />
        ) : (
          query && (
            <button onClick={() => setQuery('')} aria-label="Xoá tìm kiếm" className="text-muted hover:text-white">
              <X size={14} />
            </button>
          )
        )}
      </label>
      {(results || error) && (
        <div className="absolute right-0 top-10 z-30 w-[min(420px,90vw)] animate-fade-in overflow-hidden rounded-xl border border-white/10 bg-ink-950 shadow-2xl">
          <div className="border-b border-white/5 px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted">
            {error ? 'Lỗi' : `${results!.length} kết quả`}
          </div>
          {showFilters && (
            <div className="grid grid-cols-3 gap-2 border-b border-white/5 px-3 py-2 text-xs">
              <FilterFields people={people} filters={filters} onChange={setFilters} />
            </div>
          )}
          <div className="max-h-96 overflow-y-auto p-1.5">
            {error && <p className="p-3 text-sm text-rose-300">{error}</p>}
            {results?.length === 0 && <p className="p-6 text-center text-sm text-muted">Không tìm thấy tin nhắn nào.</p>}
            {results?.map((m) => (
              <button key={m.id} onClick={() => void jump(m)} className="flex w-full gap-2.5 rounded-lg p-2.5 text-left hover:bg-white/5">
                <Avatar src={m.author.avatarUrl} name={m.author.displayName} size={30} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <span className="text-sm font-semibold text-white">{m.author.displayName}</span>
                    <span className="text-[11px] text-muted">{formatDateTime(m.createdAt)}</span>
                  </span>
                  <span className="line-clamp-2 text-sm text-slate-300">
                    <MessageContent text={m.content || '📎 Tệp đính kèm'} highlight={query.trim()} mentions={m.mentions} />
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const field = 'w-full rounded-lg border border-ink-600 bg-ink-900 px-2 py-1 text-slate-100 focus:border-brand-400 focus:outline-none';

function FilterFields({ people, filters, onChange }: { people: MentionCandidate[]; filters: SearchFilters; onChange: (f: SearchFilters) => void }) {
  return (
    <>
      <label className="block text-muted">
        Người gửi
        <select className={field} value={filters.senderId ?? ''} onChange={(e) => onChange({ ...filters, senderId: e.target.value || undefined })}>
          <option value="">Tất cả</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-muted">
        Từ ngày
        <input type="date" className={field} value={filters.from ?? ''} onChange={(e) => onChange({ ...filters, from: e.target.value || undefined })} />
      </label>
      <label className="block text-muted">
        Đến ngày
        <input type="date" className={field} value={filters.to ?? ''} onChange={(e) => onChange({ ...filters, to: e.target.value || undefined })} />
      </label>
    </>
  );
}
