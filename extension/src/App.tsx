import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ArrowRight, Bookmark, ChevronDown, Globe, GripVertical, Languages, Moon, Newspaper, Plus, Search, Sun, Terminal, TreePine, X } from "lucide-react";
import "./index.css";
import { faviconUrl, parentHost, siteIconUrl, sourceLabel } from "./sourceDomains";
import { extractKeyword, keywordLabel } from "./keywords";
import { localeTag, LOCALES, useI18n, type Locale, type MessageKey, type TFunc } from "./i18n";
import { useFlip } from "./useFlip";
import AiTicker from "./AiTicker";
import type { Skin } from "./dotBoard";

const LogoIntroCanvas = lazy(() => import("./LogoIntroCanvas"));

// 로컬에서 로컬 worker로 붙여보려면 VITE_API_URL 지정 (예: http://localhost:8787/api/articles)
// worker는 파라미터 없으면 국내만, v 없으면 v0.6.0 이하용 응답을 줌(구버전 하위호환).
// v=2: 일본·신규 글로벌 소스 포함 + 행마다 region 필드 — 뷰는 전부 이 region으로 가름
const API_URL =
  (import.meta.env.VITE_API_URL || "https://techtab-worker.junyeolkim00.workers.dev/api/articles") +
  "?region=all&v=2";
const ARTICLES_PER_COLUMN = 8;
const RECENT_FEED_DAYS = 7;
const RECENT_FEED_LIMIT = 40;
const GLOBAL_FEED_LIMIT = 40;
const AI_TICKER_DAYS = 30;
const AI_TICKER_KEY = "techtab-ai-ticker";
const REFETCH_MIN_INTERVAL_MS = 5 * 60 * 1000;
const RECENT_FEED_SEEN_KEY = "techtab-recent-feed-seen";
// 마지막 /api/articles 응답 — 새 탭을 열자마자 이걸로 그리고 fetch가 오면 교체 (API 왕복 0.4~1.2s 동안 빈 보드 방지)
const ARTICLES_CACHE_KEY = "techtab-articles-cache";
const SHORTCUTS_KEY = "techtab-shortcuts";
const SHORTCUTS_MAX = 12;
const DOCK_SLOTS_MIN = 8;
// 8칸에서 시작해 꽉 차면 추가용 빈 칸이 하나씩 늘어남
const dockSlots = (count: number) => Math.min(SHORTCUTS_MAX, Math.max(DOCK_SLOTS_MIN, count + 1));
const DOCK_SIZE_KEY = "techtab-dock-size";
const DOCK_SIZE_MIN = 40;
const DOCK_SIZE_MAX = 72;
const DOCK_SIZE_DEFAULT = 52;

const ABROAD_REGIONS = [
  { region: "global", label: "globalFeed", aria: "globalFeedAria" },
  { region: "jp", label: "japanFeed", aria: "japanFeedAria" },
] as const;

function clampDockSize(n: number) {
  return Math.round(Math.max(DOCK_SIZE_MIN, Math.min(DOCK_SIZE_MAX, n)));
}

interface Article {
  title: string;
  title_en: string | null;
  title_ko: string | null;
  title_ja: string | null;
  title_zh: string | null;
  link: string;
  source: string;
  published_at: string | null;
  // v=2 응답에만 있음. v0.7.0 이전에 저장된 북마크 스냅샷엔 없음
  region?: Region;
}

type Region = "kr" | "global" | "jp" | "ai";
type AbroadRegion = Exclude<Region, "kr" | "ai">;
const REGION_ORIGINAL_LOCALE: Record<Region, Locale> = { kr: "ko", global: "en", jp: "ja", ai: "en" };

// 읽는 사람 언어의 번역본이 있으면 그걸, 없으면(번역 실패/백필 전, 또는 원문이 이미 그 언어) 원문으로 폴백.
// 일·중은 그 사이에 영어 번역을 한 번 더 거침 — 국내 글을 한국어 원문으로 보여주는 것보다 영어가 읽힘
// (글로벌 글은 원문이 영어라 title_en이 비어 있어 자연히 원문으로 떨어짐)
function displayTitle(article: Article, locale: Locale): string {
  // 원문 언어 = 읽는 사람 언어면 원문 (일본 글은 title_ja가 없어서 아래 ja 폴백이 영어 번역을 먼저 집어버림)
  if (article.region && REGION_ORIGINAL_LOCALE[article.region] === locale) return article.title;
  const translated = {
    ko: article.title_ko,
    en: article.title_en,
    ja: article.title_ja ?? article.title_en,
    zh: article.title_zh ?? article.title_en,
  }[locale];
  return translated ?? article.title;
}

// "지금까지 존재하는 글 중 가장 최신"까지 봤다고 기록 — 미래 날짜(발행사 예약분·기기 시계 오차)인 글이
// 섞여 있어도 seen 이 그걸 넘어서므로 NEW 표시가 계속 켜져 있지 않음
function newestSeen(list: Article[]): string {
  let max = new Date().toISOString();
  for (const a of list) {
    if (a.published_at != null && a.published_at > max) max = a.published_at;
  }
  return max;
}

function timeAgo(iso: string | null, locale: Locale, justNow: string): string {
  if (!iso) return "";
  const diffMs = Date.now() - new Date(iso).getTime();
  const hours = Math.floor(diffMs / 3600_000);
  if (hours < 1) return justNow;
  const rtf = new Intl.RelativeTimeFormat(localeTag(locale), { numeric: "always", style: "narrow" });
  if (hours < 24) return rtf.format(-hours, "hour");
  return rtf.format(-Math.floor(hours / 24), "day");
}

declare const chrome: { search: { query(info: { text: string; disposition: "CURRENT_TAB" }): Promise<void> } };

// 웹스토어 정책: 새 탭의 검색은 사용자가 크롬에 설정한 기본 검색엔진을 따라야 함. npm run dev에는 chrome.search가 없어 구글로 대신함
function runSearch(query: string) {
  const text = query.trim();
  if (!text) return;
  if (import.meta.env.DEV) window.location.href = `https://www.google.com/search?q=${encodeURIComponent(text)}`;
  else chrome.search.query({ text, disposition: "CURRENT_TAB" });
}

// RSS 링크는 외부 소스에서 오므로, javascript: 등 위험한 스킴이 섞여 들어와도 클릭 시 실행되지 않도록 재검증
function isSafeUrl(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

// 사용자 입력 URL: 스킴이 없으면(github.com) https:// 를 붙이고, 최종적으로 http(s)가 아니면 거부
function normalizeUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const withScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(withScheme);
    return isSafeUrl(url.href) && url.hostname ? url.href : null;
  } catch {
    return null;
  }
}

interface Shortcut {
  name: string;
  url: string;
}

function getInitialShortcuts(): Shortcut[] {
  try {
    const raw = localStorage.getItem(SHORTCUTS_KEY);
    const list: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) return [];
    // 저장값이 손상·조작돼도 렌더에서 new URL()이 터지지 않도록 다시 검증, url은 key로 쓰므로 중복 제거
    const seen = new Set<string>();
    return list.filter((s): s is Shortcut => {
      if (typeof s?.name !== "string" || typeof s?.url !== "string" || normalizeUrl(s.url) !== s.url) return false;
      if (seen.has(s.url)) return false;
      seen.add(s.url);
      return true;
    });
  } catch {
    return [];
  }
}

// 아이콘이 없는 주소엔 구글이 404와 함께 16px 지구본을 주는데, <img>는 그것도 정상 로드로 처리함.
// 그래서 크기로 걸러 상위 도메인(mail.naver.com → naver.com)으로 다시 시도하고, 끝까지 없으면 이름 첫 글자를 보여줌
// ponytail: 진짜 16px 아이콘뿐인 사이트도 첫 글자로 나옴 (응답 코드는 <img>로 알 수 없음)
function ShortcutIcon({ host, name }: { host: string; name: string }) {
  const [current, setCurrent] = useState<string | null>(host);
  const [loaded, setLoaded] = useState(false);
  if (!current) return <span className="shortcut-letter" aria-hidden>{[...name][0]?.toUpperCase()}</span>;
  const next = () => setCurrent(parentHost(current));
  return (
    <img
      src={siteIconUrl(current)}
      alt=""
      className="shortcut-icon"
      style={loaded ? undefined : { visibility: "hidden" }}
      draggable={false}
      onLoad={(e) => (e.currentTarget.naturalWidth > 16 ? setLoaded(true) : next())}
      onError={next}
    />
  );
}

// 하단 플로팅 독: 사용자가 직접 추가하는 바로가기 (크롬 기본 새 탭의 바로가기 대체)
function ShortcutDock({ t }: { t: TFunc }) {
  const [shortcuts, setShortcuts] = useState<Shortcut[]>(getInitialShortcuts);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Set<string>>(new Set());
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [drag, setDrag] = useState<{ url: string; dx: number } | null>(null);
  const listRef = useRef(shortcuts);
  listRef.current = shortcuts;
  const slots = dockSlots(shortcuts.length - removing.size);
  const suppressClick = useRef(false);
  const setFlipRef = useFlip(shortcuts.map((s) => s.url));
  const [tileSize, setTileSize] = useState(() => {
    const saved = Number(localStorage.getItem(DOCK_SIZE_KEY));
    return saved ? clampDockSize(saved) : DOCK_SIZE_DEFAULT;
  });

  // 타일 크기는 루트 CSS 변수로: 독 안의 크기들과 .page 하단 여백이 같이 따라감 (페인트 전에 적용해 깜빡임 없음)
  useLayoutEffect(() => {
    // 좁은 창에서는 독이 화면을 넘지 않는 크기까지만 (칸 간격 10px + 독 안팎 여백)
    document.documentElement.style.setProperty(
      "--dock-tile",
      `min(${tileSize}px, calc((100vw - ${slots * 10 + 52}px) / ${slots}))`
    );
    localStorage.setItem(DOCK_SIZE_KEY, String(tileSize));
  }, [tileSize, slots]);

  // macOS 독처럼 양 끝을 잡고 바깥으로 끌면 커지고 안쪽으로 끌면 작아짐.
  // 독이 가운데 정렬이라 한쪽을 dx 끌면 폭은 2dx 변함 → 칸 수(gap 고정)로 나눠 dt = 2dx / slots
  function startResize(e: React.PointerEvent<HTMLSpanElement>, side: -1 | 1) {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const x0 = e.clientX;
    const size0 = tileSize;
    const el = e.currentTarget;
    const move = (ev: PointerEvent) => setTileSize(clampDockSize(size0 + ((ev.clientX - x0) * side * 2) / slots));
    const end = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", end);
      el.removeEventListener("pointercancel", end);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
  }
  const normalized = normalizeUrl(url);

  useEffect(() => {
    localStorage.setItem(SHORTCUTS_KEY, JSON.stringify(shortcuts));
  }, [shortcuts]);

  function closeForm() {
    setAdding(false);
    setName("");
    setUrl("");
  }

  function add(e: FormEvent) {
    e.preventDefault();
    if (!normalized) return;
    setShortcuts((prev) =>
      prev.some((s) => s.url === normalized)
        ? prev
        : [...prev, { name: name.trim() || new URL(normalized).hostname, url: normalized }]
    );
    closeForm();
  }

  // 컬럼 제거와 같은 방식: 퇴장 애니메이션(.shortcut-exiting, 250ms)이 끝난 뒤 실제로 목록에서 뺌
  function remove(url: string) {
    setRemoving((prev) => new Set(prev).add(url));
    setTimeout(() => {
      setShortcuts((prev) => prev.filter((s) => s.url !== url));
      setRemoving((prev) => {
        const next = new Set(prev);
        next.delete(url);
        return next;
      });
    }, 250);
  }

  // 꾹 눌러(250ms) 드래그로 순서 변경. 포인터가 한 칸(pitch)을 넘을 때마다 목록을 바로 재정렬하고,
  // 끌리는 타일은 원래 칸 기준 dx만큼 따라오며 나머지 타일은 useFlip으로 미끄러짐
  function startPress(e: React.PointerEvent<HTMLDivElement>, url: string) {
    if (e.button !== 0 || removing.size || (e.target as HTMLElement).closest(".shortcut-remove")) return;
    const pitch = e.currentTarget.offsetWidth + parseFloat(getComputedStyle(e.currentTarget.parentElement!).columnGap);
    let x0 = e.clientX;
    const y0 = e.clientY;
    let dragging = false;
    const timer = setTimeout(() => {
      dragging = true;
      setDrag({ url, dx: 0 });
    }, 250);
    const move = (ev: PointerEvent) => {
      if (!dragging) {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 6) end();
        return;
      }
      const list = listRef.current;
      const from = list.findIndex((s) => s.url === url);
      const to = Math.max(0, Math.min(list.length - 1, from + Math.round((ev.clientX - x0) / pitch)));
      if (to !== from) {
        const next = list.filter((s) => s.url !== url);
        next.splice(to, 0, list[from]);
        listRef.current = next;
        setShortcuts(next);
        x0 += (to - from) * pitch;
      }
      setDrag({ url, dx: ev.clientX - x0 });
    };
    const end = () => {
      clearTimeout(timer);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      if (!dragging) return;
      setDrag(null);
      // 드롭 직후 링크에 떨어지는 click(=페이지 이동)을 한 번 무시
      suppressClick.current = true;
      setTimeout(() => (suppressClick.current = false));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  }

  // 삭제로 빈 칸이 새로 생기면, 타일이 접히는 동안 끝에서 같이 자라게 함 (.shortcut-slot-entering)
  const emptySlots = dockSlots(shortcuts.length) - shortcuts.length;

  return (
    <nav className="shortcut-dock" aria-label={t("shortcuts")}>
      <span className="dock-resize dock-resize-left" aria-hidden onPointerDown={(e) => startResize(e, -1)} />
      <span className="dock-resize dock-resize-right" aria-hidden onPointerDown={(e) => startResize(e, 1)} />
      {shortcuts.map((s) => (
        <div
          key={s.url}
          ref={drag?.url === s.url ? undefined : setFlipRef(s.url)}
          className={`shortcut ${removing.has(s.url) ? "shortcut-exiting" : ""} ${drag?.url === s.url ? "shortcut-dragging" : ""}`}
          style={drag?.url === s.url ? { transform: `translateX(${drag.dx}px)` } : undefined}
          onPointerDown={(e) => startPress(e, s.url)}
        >
          <a
            href={isSafeUrl(s.url) ? s.url : undefined}
            className="shortcut-link"
            title={s.name}
            aria-label={s.name}
            draggable={false}
            onClick={(e) => suppressClick.current && e.preventDefault()}
          >
            <ShortcutIcon host={new URL(s.url).hostname} name={s.name} />
          </a>
          <button
            className="shortcut-remove"
            onClick={() => remove(s.url)}
            aria-label={`${t("shortcutRemove")}: ${s.name}`}
          >
            <X size={10} />
          </button>
        </div>
      ))}
      {Array.from({ length: slots - shortcuts.length + removing.size }, (_, i) => (
        <button
          key={`slot-${i}`}
          className={`shortcut-slot ${i >= emptySlots ? "shortcut-slot-entering" : ""}`}
          onClick={() => (adding ? closeForm() : setAdding(true))}
          aria-label={t("shortcutAdd")}
          aria-expanded={adding}
        >
          <Plus size={20} />
        </button>
      ))}
      {adding && (
        <form className="shortcut-form" onSubmit={add} onKeyDown={(e) => e.key === "Escape" && closeForm()}>
          <div className="shortcut-form-title">
            {t("shortcutAdd")}
            <span className="shortcut-form-count">
              {shortcuts.length} / {SHORTCUTS_MAX}
            </span>
          </div>
          <label className="shortcut-field">
            {t("shortcutName")}
            <input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          </label>
          <label className="shortcut-field">
            URL
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="github.com" className="shortcut-url" />
          </label>
          <p className="shortcut-note">{t("shortcutIconNote")}</p>
          <div className="shortcut-form-actions">
            <button type="button" className="shortcut-cancel" onClick={closeForm}>
              {t("cancel")}
            </button>
            <button type="submit" className="shortcut-submit" disabled={!normalized}>
              {t("add")}
            </button>
          </div>
        </form>
      )}
    </nav>
  );
}

function ArticleCard({
  article,
  index,
  showSourceBadge,
  isRead,
  isBookmarked,
  isNew,
  locale,
  t,
  onRead,
  onToggleBookmark,
}: {
  article: Article;
  index: number;
  showSourceBadge: boolean;
  isRead: boolean;
  isBookmarked: boolean;
  isNew: boolean;
  locale: Locale;
  t: TFunc;
  onRead: () => void;
  onToggleBookmark: () => void;
}) {
  const keyword = extractKeyword(article.title);
  return (
    <li className="article-card" style={{ animationDelay: `${Math.min(index, 8) * 30}ms` }}>
      <button
        className="bookmark-toggle"
        onClick={onToggleBookmark}
        aria-label={isBookmarked ? t("bookmarkRemove") : t("bookmarkAdd")}
      >
        <Bookmark size={16} fill={isBookmarked ? "currentColor" : "none"} />
      </button>
      <a
        href={isSafeUrl(article.link) ? article.link : undefined}
        target="_blank"
        rel="noreferrer"
        onClick={onRead}
        className={isRead ? "article-link-read" : ""}
      >
        {displayTitle(article, locale)}
      </a>
      <div className="article-meta">
        {isNew && <span className="new-badge">NEW</span>}
        {showSourceBadge ? (
          <img
            src={faviconUrl(article.source)}
            alt={sourceLabel(article.source, locale)}
            className="source-badge-icon"
          />
        ) : (
          keyword && <span className="keyword-badge">{keywordLabel(keyword, locale)}</span>
        )}
        <span className="article-time">{timeAgo(article.published_at, locale, t("justNow"))}</span>
      </div>
    </li>
  );
}

// 최신 글 모음 / 북마크: .board 5열 그리드에 ArticleCard를 직접 깔아 렌더 (컬럼 없음)
function FlatFeed({
  title,
  emptyText,
  items,
  readLinks,
  bookmarks,
  locale,
  t,
  onRead,
  onToggleBookmark,
}: {
  title: string;
  emptyText: string;
  items: Article[];
  readLinks: Set<string>;
  bookmarks: Record<string, Article>;
  locale: Locale;
  t: TFunc;
  onRead: (link: string) => void;
  onToggleBookmark: (article: Article) => void;
}) {
  return (
    <section className="flat-feed">
      <div className="flat-feed-header">{title}</div>
      {items.length === 0 ? (
        <p className="empty-state">{emptyText}</p>
      ) : (
        <ul className="board board--flat">
          {items.map((a, i) => (
            <ArticleCard
              key={a.link}
              article={a}
              index={i}
              showSourceBadge
              isRead={readLinks.has(a.link)}
              isBookmarked={!!bookmarks[a.link]}
              isNew={false}
              locale={locale}
              t={t}
              onRead={() => onRead(a.link)}
              onToggleBookmark={() => onToggleBookmark(a)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

// 매트릭스·크리스마스는 AI 소식 띠만 바꾸고 페이지는 base(라이트/다크)를 그대로 씀. 크리스마스는 12월에만 고를 수 있음
const THEMES: { id: Skin; base: "light" | "dark"; label: MessageKey; Icon: typeof Sun }[] = [
  { id: "light", base: "light", label: "themeLight", Icon: Sun },
  { id: "dark", base: "dark", label: "themeDark", Icon: Moon },
  { id: "matrix", base: "dark", label: "themeMatrix", Icon: Terminal },
  ...(new Date().getMonth() === 11
    ? [{ id: "xmas", base: "light", label: "themeXmas", Icon: TreePine } as const]
    : []),
];

function getInitialTheme(): Skin {
  const saved = localStorage.getItem("techtab-theme");
  return THEMES.find((th) => th.id === saved)?.id ?? "light";
}

function getInitialFiltersCollapsed(): boolean {
  return localStorage.getItem("techtab-filters-collapsed") === "true";
}

function getInitialSelectedSources(): Set<string> {
  try {
    const raw = localStorage.getItem("techtab-selected-sources");
    return raw ? new Set(JSON.parse(raw)) : new Set();
  } catch {
    return new Set();
  }
}

function getInitialOrder(): string[] {
  try {
    const raw = localStorage.getItem("techtab-column-order");
    if (raw) return JSON.parse(raw);
  } catch {
    // fall through to selectedSources order
  }
  return [...getInitialSelectedSources()];
}

function getInitialReadLinks(): Set<string> {
  try {
    const raw = localStorage.getItem("techtab-read-links");
    return raw ? new Set(JSON.parse(raw)) : new Set();
  } catch {
    return new Set();
  }
}

function getInitialBookmarks(): Record<string, Article> {
  try {
    const raw = localStorage.getItem("techtab-bookmarks");
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function getInitialLastSeen(): Record<string, string> {
  try {
    const raw = localStorage.getItem("techtab-last-seen");
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function getCachedArticles(): Article[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(ARTICLES_CACHE_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function cacheArticles(data: Article[]) {
  try {
    localStorage.setItem(ARTICLES_CACHE_KEY, JSON.stringify(data));
  } catch {
    // 쿼터 초과 등 — 캐시는 없어도 동작함
  }
}

export default function App() {
  const { locale, setLocale, t } = useI18n();
  const [articles, setArticles] = useState<Article[]>(getCachedArticles);
  const [selectedSources, setSelectedSources] = useState<Set<string>>(getInitialSelectedSources);
  const [theme, setTheme] = useState<Skin>(getInitialTheme);
  const [query, setQuery] = useState("");
  const [expandedColumns, setExpandedColumns] = useState<Set<string>>(new Set());
  const [exitingSources, setExitingSources] = useState<Set<string>>(new Set());
  // 사용자가 추가하거나 드래그로 정렬한 순서 (기사 최신순인 columns와는 별개)
  const [order, setOrder] = useState<string[]>(getInitialOrder);
  const [draggedSource, setDraggedSource] = useState<string | null>(null);
  const [filtersCollapsed, setFiltersCollapsed] = useState<boolean>(getInitialFiltersCollapsed);
  const [readLinks, setReadLinks] = useState<Set<string>>(getInitialReadLinks);
  const [bookmarks, setBookmarks] = useState<Record<string, Article>>(getInitialBookmarks);
  const [showBookmarksOnly, setShowBookmarksOnly] = useState(false);
  const [dropTarget, setDropTarget] = useState<{ source: string; side: "before" | "after" } | null>(
    null
  );
  const [lastSeenBySource, setLastSeenBySource] = useState<Record<string, string>>(getInitialLastSeen);
  const [newArticleLinks, setNewArticleLinks] = useState<Set<string>>(new Set());
  const [showRecentFeed, setShowRecentFeed] = useState(false);
  const [abroadRegion, setAbroadRegion] = useState<AbroadRegion | null>(null);
  const [recentFeedSeen, setRecentFeedSeen] = useState<string | null>(() => {
    try {
      return localStorage.getItem(RECENT_FEED_SEEN_KEY);
    } catch {
      return null;
    }
  });
  const [showAiTicker, setShowAiTicker] = useState(() => localStorage.getItem(AI_TICKER_KEY) !== "off");
  const lastFetchRef = useRef(0);
  const baseTheme = THEMES.find((th) => th.id === theme)!.base;

  useEffect(() => {
    document.documentElement.dataset.theme = baseTheme;
    localStorage.setItem("techtab-theme", theme);
  }, [theme, baseTheme]);

  useEffect(() => {
    localStorage.setItem(AI_TICKER_KEY, showAiTicker ? "on" : "off");
  }, [showAiTicker]);

  useEffect(() => {
    localStorage.setItem("techtab-column-order", JSON.stringify(order));
  }, [order]);

  useEffect(() => {
    localStorage.setItem("techtab-filters-collapsed", String(filtersCollapsed));
  }, [filtersCollapsed]);

  useEffect(() => {
    fetch(API_URL)
      .then((res) => res.json())
      .then((data: Article[]) => {
        setArticles(data);
        cacheArticles(data);
        lastFetchRef.current = Date.now();

        const krData = data.filter((a) => a.region === "kr");

        // 최초 방문(seen 키 없음): 지금까지 올라온 글 기준으로 초기화 → NEW 버튼이 안 튐
        if (localStorage.getItem(RECENT_FEED_SEEN_KEY) == null) {
          const seen = newestSeen(krData);
          localStorage.setItem(RECENT_FEED_SEEN_KEY, seen);
          setRecentFeedSeen(seen);
        }

        // 세션 시작 시 한 번만: 이미 추가해둔 컬럼에서 마지막으로 본 시각 이후 올라온 글을 NEW로 표시
        const newLinks = new Set<string>();
        const updatedLastSeen = { ...lastSeenBySource };
        for (const source of selectedSources) {
          const lastSeen = lastSeenBySource[source];
          if (lastSeen) {
            for (const a of data) {
              if (a.source === source && a.published_at && a.published_at > lastSeen) {
                newLinks.add(a.link);
              }
            }
          }
          // 벽시계 now 가 아니라 그 소스의 최신 글 시각으로 — 미래 날짜 글이 계속 NEW로 남지 않도록
          updatedLastSeen[source] = newestSeen(data.filter((a) => a.source === source));
        }
        setNewArticleLinks(newLinks);
        setLastSeenBySource(updatedLastSeen);
        localStorage.setItem("techtab-last-seen", JSON.stringify(updatedLastSeen));
      })
      .catch((err) => console.error("failed to load articles", err));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 오래 열어둔 탭이 stale 해지지 않도록: 탭이 다시 보이거나 포커스될 때 5분 넘었으면 재요청 (기사 목록만 갱신)
  useEffect(() => {
    function refetch() {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastFetchRef.current < REFETCH_MIN_INTERVAL_MS) return;
      lastFetchRef.current = Date.now();
      fetch(API_URL)
        .then((res) => res.json())
        .then((data: Article[]) => {
          setArticles(data);
          cacheArticles(data);
        })
        .catch((err) => console.error("failed to refresh articles", err));
    }
    document.addEventListener("visibilitychange", refetch);
    window.addEventListener("focus", refetch);
    return () => {
      document.removeEventListener("visibilitychange", refetch);
      window.removeEventListener("focus", refetch);
    };
  }, []);

  // 메인 보드 / 최신 글 모음 / NEW 버튼은 국내 소스만 다룸. 글로벌·일본은 지역 그리드 전용.
  const krArticles = useMemo(() => articles.filter((a) => a.region === "kr"), [articles]);

  // AI 소식 띠: 팀마다 최근 30일 안의 최신 글 1개만 — 글이 많은 팀이 독차지하지 않도록
  const aiItems = useMemo(() => {
    const cutoff = Date.now() - AI_TICKER_DAYS * 24 * 60 * 60 * 1000;
    const latest = new Map<string, Article>();
    for (const a of articles) {
      if (a.region !== "ai" || !a.published_at || !isSafeUrl(a.link)) continue;
      if (new Date(a.published_at).getTime() < cutoff) continue;
      const prev = latest.get(a.source);
      if (!prev || a.published_at > prev.published_at!) latest.set(a.source, a);
    }
    return [...latest.values()]
      .sort((a, b) => (a.published_at! < b.published_at! ? 1 : -1))
      .map((a) => ({
        link: a.link,
        source: a.source,
        title: displayTitle(a, locale),
        ago: timeAgo(a.published_at, locale, t("justNow")),
      }));
  }, [articles, locale, t]);

  const columns = useMemo(() => {
    const bySource = new Map<string, Article[]>();
    for (const a of krArticles) {
      if (!bySource.has(a.source)) bySource.set(a.source, []);
      bySource.get(a.source)!.push(a);
    }
    return [...bySource.entries()];
  }, [krArticles]);

  const toggleSource = (source: string) => {
    const wasSelected = selectedSources.has(source);

    setSelectedSources((prev) => {
      const next = new Set(prev);
      wasSelected ? next.delete(source) : next.add(source);
      localStorage.setItem("techtab-selected-sources", JSON.stringify([...next]));
      return next;
    });

    if (wasSelected) {
      // 카드가 사라지는 애니메이션이 끝날 때까지 잠깐 더 렌더링해둠 (order에서도 그때 같이 뺌)
      setExitingSources((prev) => new Set(prev).add(source));
      setTimeout(() => {
        setExitingSources((prev) => {
          const next = new Set(prev);
          next.delete(source);
          return next;
        });
        setOrder((prev) => prev.filter((s) => s !== source));
      }, 300);
    } else {
      // 애니메이션 도중 다시 추가되면 즉시 정상 상태로 되돌림 (order 속 자리 유지)
      setExitingSources((prev) => {
        if (!prev.has(source)) return prev;
        const next = new Set(prev);
        next.delete(source);
        return next;
      });
      setOrder((prev) => (prev.includes(source) ? prev : [...prev, source]));
      setLastSeenBySource((prev) => {
        const next = { ...prev, [source]: new Date().toISOString() };
        localStorage.setItem("techtab-last-seen", JSON.stringify(next));
        return next;
      });
    }
  };

  const columnsBySource = useMemo(() => new Map(columns), [columns]);
  const visibleColumns = order
    .filter((source) => selectedSources.has(source) || exitingSources.has(source))
    .map((source): [string, Article[]] => [source, columnsBySource.get(source) ?? []])
    // 피드 목록에서 빠졌거나 아직 크롤 전인 소스는 빈 컬럼으로 남지 않도록 제외 (제거 애니메이션 중인 건 유지)
    .filter(([source, items]) => items.length > 0 || exitingSources.has(source));
  const showEmptyHero = articles.length > 0 && visibleColumns.length === 0;
  const setColumnRef = useFlip(visibleColumns.map(([source]) => source));

  function handleDragOverColumn(e: React.DragEvent<HTMLElement>, source: string) {
    e.preventDefault();
    if (!draggedSource || draggedSource === source) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const side = e.clientX - rect.left < rect.width / 2 ? "before" : "after";
    setDropTarget((prev) => (prev?.source === source && prev.side === side ? prev : { source, side }));
  }

  function handleDrop(targetSource: string) {
    if (!draggedSource || draggedSource === targetSource || !dropTarget) return;
    const side = dropTarget.side;
    setOrder((prev) => {
      const next = prev.filter((s) => s !== draggedSource);
      const targetIndex = next.indexOf(targetSource);
      next.splice(side === "before" ? targetIndex : targetIndex + 1, 0, draggedSource);
      return next;
    });
  }

  function markRead(link: string) {
    setReadLinks((prev) => {
      if (prev.has(link)) return prev;
      const next = new Set(prev).add(link);
      localStorage.setItem("techtab-read-links", JSON.stringify([...next]));
      return next;
    });
  }

  function toggleBookmark(article: Article) {
    setBookmarks((prev) => {
      const next = { ...prev };
      if (next[article.link]) delete next[article.link];
      else next[article.link] = article;
      localStorage.setItem("techtab-bookmarks", JSON.stringify(next));
      return next;
    });
  }

  // 북마크는 저장 순간의 스냅샷이라 그 뒤에 생긴 번역(title_ja 등)이 없음 → 지금 목록에 같은 글이 있으면 최신 것으로 표시.
  // 목록에서 빠진 옛 북마크는 스냅샷 그대로 (displayTitle 폴백으로 영어/원문)
  const bookmarkList = useMemo(() => {
    const latest = new Map(articles.map((a) => [a.link, a]));
    return Object.values(bookmarks)
      .map((b) => latest.get(b.link) ?? b)
      .sort((a, b) => new Date(b.published_at ?? 0).getTime() - new Date(a.published_at ?? 0).getTime());
  }, [articles, bookmarks]);

  // 최근 7일 안에 올라온 국내 글을 소스 상관없이 최신순으로 모아 상위 40개
  const recentList = useMemo(() => {
    const cutoff = Date.now() - RECENT_FEED_DAYS * 24 * 60 * 60 * 1000;
    return krArticles
      .filter((a) => a.published_at != null && new Date(a.published_at).getTime() >= cutoff)
      .sort((a, b) => new Date(b.published_at!).getTime() - new Date(a.published_at!).getTime())
      // ponytail: /api/articles가 소스당 최신 10개만 줌 — 한 소스가 7일 내 11편+ 올리면 잘림. 그때 worker LIMIT 상향.
      .slice(0, RECENT_FEED_LIMIT);
  }, [krArticles]);

  // 선택한 지역(글로벌/일본) 글을 최신순으로 상위 40개 (시간 창 없이 — 뷰가 항상 채워지도록)
  // ponytail: /api/articles가 소스당 최신 10개만 줌 → 17개 소스면 최대 170개 중 40개. 발행량 많으면 사실상 최근 1~2주.
  const abroadList = useMemo(() => {
    if (!abroadRegion) return [];
    return articles
      .filter((a) => a.region === abroadRegion && a.published_at != null)
      .sort((a, b) => new Date(b.published_at!).getTime() - new Date(a.published_at!).getTime())
      .slice(0, GLOBAL_FEED_LIMIT);
  }, [articles, abroadRegion]);

  // 마지막으로 최신 글 모음을 연 시각 이후에 올라온 국내 글이 있으면 NEW 버튼이 튐
  const hasUnseenRecent = useMemo(() => {
    if (recentFeedSeen == null) return false;
    return krArticles.some((a) => a.published_at != null && a.published_at > recentFeedSeen);
  }, [krArticles, recentFeedSeen]);

  function toggleBookmarksOnly() {
    setShowBookmarksOnly((v) => {
      if (!v) {
        setShowRecentFeed(false);
        setAbroadRegion(null);
      }
      return !v;
    });
  }

  function toggleRecentFeed() {
    setShowRecentFeed((v) => {
      const next = !v;
      if (next) {
        setShowBookmarksOnly(false);
        setAbroadRegion(null);
        // 벽시계 now 가 아니라 지금까지 올라온 국내 글 중 최신 시각으로 — 미래 날짜 글이 있어도 bounce가 꺼짐
        const seen = newestSeen(krArticles);
        setRecentFeedSeen(seen);
        try {
          localStorage.setItem(RECENT_FEED_SEEN_KEY, seen);
        } catch {
          // 저장 실패는 무시 — 다음 로드에서 다시 판별
        }
      }
      return next;
    });
  }

  // 같은 지역을 다시 누르면 닫혀서 국내 보드로
  function toggleAbroad(region: AbroadRegion) {
    setAbroadRegion((current) => {
      if (current === region) return null;
      setShowBookmarksOnly(false);
      setShowRecentFeed(false);
      return region;
    });
  }

  return (
    <main className={`page ${showEmptyHero ? "page--hero" : ""}`}>
      <header className="header">
        <h1>TechTab</h1>
        <div className="search-wrap">
          <div className="search-icon">
            <Search size={20} />
          </div>
          <input
            className="search-input"
            type="text"
            placeholder={t("searchPlaceholder")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && runSearch(query)}
          />
          <button
            className="search-submit"
            onClick={() => runSearch(query)}
            aria-label={t("searchAria")}
          >
            <ArrowRight size={18} />
          </button>
        </div>
        <button
          className={`theme-toggle ${showBookmarksOnly ? "theme-toggle-active" : ""}`}
          onClick={toggleBookmarksOnly}
          aria-label={t("bookmarksAria")}
        >
          <Bookmark size={16} fill={showBookmarksOnly ? "currentColor" : "none"} />
        </button>
        {/* 평소엔 현재 테마 아이콘만, 올리면 옆으로 펼쳐짐 (지구본과 같은 방식) */}
        <div className="region-slot">
          <div className="lang-switch theme-switch" role="group" aria-label={t("themeAria")}>
            {THEMES.map(({ id, label, Icon }) => (
              <button
                key={id}
                className={id === theme ? "lang-current" : ""}
                onClick={() => setTheme(id)}
                aria-pressed={id === theme}
                aria-label={t(label)}
                title={t(label)}
              >
                <Icon size={16} aria-hidden />
              </button>
            ))}
          </div>
        </div>
        <button
          className={`theme-toggle new-toggle ${showRecentFeed ? "theme-toggle-active" : ""} ${
            hasUnseenRecent && !showRecentFeed ? "new-toggle-bounce" : ""
          }`}
          onClick={toggleRecentFeed}
          aria-label={t("latestFeedAria")}
        >
          NEW
        </button>
        {/* 지구본에 올리면 글로벌 · 일본이 펼쳐짐 (언어 스위치와 같은 동작). 자리는 지구본 폭으로 고정하고
            펼친 알약만 absolute로 띄움 — 헤더 흐름 안에서 펼치면 옆 언어 스위치가 밀림 */}
        <div className="region-slot">
          <div
            className={`lang-switch region-switch ${abroadRegion ? "region-active" : ""}`}
            role="group"
            aria-label={t("regionSwitch")}
          >
            <Globe size={16} className="lang-switch-icon" aria-hidden />
            {ABROAD_REGIONS.map((r) => (
              <button
                key={r.region}
                className={r.region === abroadRegion ? "region-current" : ""}
                onClick={() => toggleAbroad(r.region)}
                aria-pressed={r.region === abroadRegion}
                aria-label={t(r.aria)}
              >
                {t(r.label)}
              </button>
            ))}
          </div>
        </div>
        {/* 평소엔 현재 언어만, 마우스를 올리거나 키보드로 들어오면 4개 언어가 옆으로 펼쳐짐.
            헤더 맨 끝이라 펼쳐져도 다른 버튼이 밀리지 않음 */}
        <div className="lang-switch" role="group" aria-label={t("switchLanguage")}>
          <Languages size={16} className="lang-switch-icon" aria-hidden />
          {LOCALES.map((l) => (
            <button
              key={l.code}
              lang={localeTag(l.code)}
              className={l.code === locale ? "lang-current" : ""}
              onClick={() => setLocale(l.code)}
              aria-pressed={l.code === locale}
              aria-label={l.name}
              title={l.name}
            >
              {l.short}
            </button>
          ))}
        </div>
      </header>

      {!showBookmarksOnly && !showRecentFeed && !abroadRegion && showAiTicker && aiItems.length > 0 && (
        <AiTicker
          items={aiItems}
          skin={theme}
          readLinks={readLinks}
          bookmarks={bookmarks}
          locale={locale}
          t={t}
          onRead={markRead}
          onToggleBookmark={(link) => {
            const article = articles.find((a) => a.link === link);
            if (article) toggleBookmark(article);
          }}
        />
      )}

      {!showBookmarksOnly && !showRecentFeed && !abroadRegion && columns.length > 0 && (
        <div className="chips-wrap">
          <div className={`chips-collapse ${filtersCollapsed ? "" : "chips-collapse-expanded"}`}>
            <div className="chips" aria-hidden={filtersCollapsed || undefined}>
              {aiItems.length > 0 && (
                <button
                  className={`chip ${showAiTicker ? "chip-active" : ""}`}
                  onClick={() => setShowAiTicker((v) => !v)}
                  aria-pressed={showAiTicker}
                  tabIndex={filtersCollapsed ? -1 : undefined}
                >
                  <Newspaper size={18} className="chip-icon chip-icon--line" aria-hidden />
                  {t("aiTeams")}
                </button>
              )}
              {columns.map(([source]) => (
                <button
                  key={source}
                  className={`chip ${selectedSources.has(source) ? "chip-active" : ""}`}
                  onClick={() => toggleSource(source)}
                  tabIndex={filtersCollapsed ? -1 : undefined}
                >
                  <img src={faviconUrl(source)} alt="" className="chip-icon" />
                  {sourceLabel(source, locale)}
                </button>
              ))}
            </div>
          </div>
          <button
            className="chips-toggle"
            onClick={() => setFiltersCollapsed((v) => !v)}
            aria-label={filtersCollapsed ? t("showFilters") : t("hideFilters")}
          >
            <ChevronDown className={`chips-toggle-icon ${filtersCollapsed ? "" : "chips-toggle-icon-up"}`} size={16} />
          </button>
        </div>
      )}

      {articles.length === 0 && <p className="empty-state">{t("loading")}</p>}

      {!showBookmarksOnly && !showRecentFeed && !abroadRegion && showEmptyHero && (
        <div className="empty-hero">
          <Suspense fallback={<div className="logo-intro-canvas" />}>
            <LogoIntroCanvas color={baseTheme === "dark" ? "#ededed" : "#171717"} />
          </Suspense>
          <div className="empty-hero-content">
            <p className="empty-hero-title">{t("heroTitle")}</p>
            <p className="empty-hero-sub">{t("heroSub")}</p>
          </div>
        </div>
      )}

      {abroadRegion ? (
        <FlatFeed
          title={t(abroadRegion === "jp" ? "japanFeed" : "globalFeed")}
          emptyText={t(abroadRegion === "jp" ? "japanFeedEmpty" : "globalFeedEmpty")}
          items={abroadList}
          readLinks={readLinks}
          bookmarks={bookmarks}
          locale={locale}
          t={t}
          onRead={markRead}
          onToggleBookmark={toggleBookmark}
        />
      ) : showRecentFeed ? (
        <FlatFeed
          title={t("latestFeed")}
          emptyText={t("latestFeedEmpty")}
          items={recentList}
          readLinks={readLinks}
          bookmarks={bookmarks}
          locale={locale}
          t={t}
          onRead={markRead}
          onToggleBookmark={toggleBookmark}
        />
      ) : showBookmarksOnly ? (
        <FlatFeed
          title={`${t("bookmarks")} (${bookmarkList.length})`}
          emptyText={t("bookmarksEmpty")}
          items={bookmarkList}
          readLinks={readLinks}
          bookmarks={bookmarks}
          locale={locale}
          t={t}
          onRead={markRead}
          onToggleBookmark={toggleBookmark}
        />
      ) : (
        <div className={`board ${visibleColumns.length > 0 && visibleColumns.length <= 3 ? "board--center" : ""}`}>
          {visibleColumns.map(([source, items]) => {
            const isExpanded = expandedColumns.has(source);
            const visibleItems = isExpanded ? items : items.slice(0, ARTICLES_PER_COLUMN);
            const hasMore = items.length > ARTICLES_PER_COLUMN;

            return (
              <section
                key={source}
                ref={setColumnRef(source)}
                className={`column ${exitingSources.has(source) ? "column-exiting" : ""} ${
                  draggedSource === source ? "column-dragging" : ""
                } ${dropTarget?.source === source ? `column-drop-${dropTarget.side}` : ""}`}
                onDragOver={(e) => handleDragOverColumn(e, source)}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDrop(source);
                  setDraggedSource(null);
                  setDropTarget(null);
                }}
              >
                <div
                  className="column-header"
                  draggable
                  onDragStart={() => setDraggedSource(source)}
                  onDragEnd={() => {
                    setDraggedSource(null);
                    setDropTarget(null);
                  }}
                >
                  <GripVertical className="drag-handle" size={16} />
                  <img src={faviconUrl(source)} alt="" className="column-icon" />
                  {sourceLabel(source, locale)}
                </div>
                <ul className="column-list">
                  {visibleItems.map((a, i) => (
                    <ArticleCard
                      key={a.link}
                      article={a}
                      index={i}
                      showSourceBadge={false}
                      isRead={readLinks.has(a.link)}
                      isBookmarked={!!bookmarks[a.link]}
                      isNew={newArticleLinks.has(a.link)}
                      locale={locale}
                      t={t}
                      onRead={() => markRead(a.link)}
                      onToggleBookmark={() => toggleBookmark(a)}
                    />
                  ))}
                </ul>
                {hasMore && !isExpanded && (
                  <button
                    className="show-more"
                    onClick={() => setExpandedColumns((prev) => new Set(prev).add(source))}
                  >
                    {t("showMore")} <ChevronDown size={14} />
                  </button>
                )}
              </section>
            );
          })}
        </div>
      )}
      <ShortcutDock t={t} />
    </main>
  );
}
