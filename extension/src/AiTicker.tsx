import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowUpRight, Bookmark, ChevronDown } from "lucide-react";
import { AI_TEAMS } from "./aiTeams";
import { DotBoard, type Skin } from "./dotBoard";
import { faviconUrl, sourceLabel } from "./sourceDomains";
import type { Locale, TFunc } from "./i18n";

const INTERVAL_MS = 4500;

export interface TickerItem {
  link: string; // App이 isSafeUrl로 거른 것만 넘김
  source: string;
  title: string;
  ago: string;
}

// 헤더 아래에서 AI 팀들의 최신 글이 한 줄씩 넘어가는 띠. 펼치면 전체 목록
export default function AiTicker({
  items,
  skin,
  readLinks,
  bookmarks,
  locale,
  t,
  onRead,
  onToggleBookmark,
}: {
  items: TickerItem[]; // 1개 이상
  skin: Skin;
  readLinks: Set<string>;
  bookmarks: Record<string, unknown>;
  locale: Locale;
  t: TFunc;
  onRead: (link: string) => void;
  onToggleBookmark: (link: string) => void;
}) {
  // 아직 안 읽은 글부터 시작 (전부 읽었으면 처음부터)
  const [at, setAt] = useState(() => Math.max(0, items.findIndex((i) => !readLinks.has(i.link))));
  const [held, setHeld] = useState(false);
  const [open, setOpen] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const whoRef = useRef<HTMLSpanElement>(null);
  const boardRef = useRef<DotBoard | null>(null);
  const now = items[at % items.length];
  const color = AI_TEAMS[now.source]?.color;

  useLayoutEffect(() => {
    const board = new DotBoard(canvasRef.current!, whoRef.current!);
    boardRef.current = board;
    const observer = new ResizeObserver(() => board.resize());
    observer.observe(canvasRef.current!);
    return () => {
      observer.disconnect();
      board.destroy();
    };
  }, []);

  useLayoutEffect(() => {
    boardRef.current?.show({ title: now.title, color }, skin);
  }, [now.title, color, skin]);

  useEffect(() => {
    if (held || open || items.length < 2) return;
    let timer = 0;
    const next = () => {
      const wait = document.hidden ? INTERVAL_MS : boardRef.current!.remaining;
      if (wait > 0) timer = window.setTimeout(next, wait);
      else setAt((n) => (n + 1) % items.length);
    };
    timer = window.setTimeout(next, INTERVAL_MS);
    return () => clearTimeout(timer);
  }, [at, held, open, items.length]);

  return (
    <section className="ai-ticker" aria-label={t("aiTeams")}>
      <div
        className={`ai-bar ai-bar--${skin}`}
        onMouseEnter={() => setHeld(true)}
        onMouseLeave={() => setHeld(false)}
        onFocus={() => setHeld(true)}
        onBlur={() => setHeld(false)}
      >
        <a
          className="ai-bar-link"
          href={now.link}
          target="_blank"
          rel="noreferrer"
          onClick={() => onRead(now.link)}
          aria-label={`${sourceLabel(now.source, locale)}: ${now.title}`}
          title={now.title}
        >
          <span ref={whoRef} className="ai-who">
            <span key={now.source} className="ai-who-inner">
              <TeamLogo source={now.source} />
              <span className="ai-who-text">
                <span className="ai-name">{sourceLabel(now.source, locale)}</span>
                <span className="ai-desc">{AI_TEAMS[now.source]?.desc[locale]}</span>
              </span>
            </span>
          </span>
          <canvas ref={canvasRef} className="ai-board" aria-hidden />
          <span className="ai-ago">{now.ago}</span>
        </a>
        <button
          className="ai-expand"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label={t(open ? "aiCollapse" : "aiExpand")}
          title={t(open ? "aiCollapse" : "aiExpand")}
        >
          <ChevronDown className={`chips-toggle-icon ${open ? "chips-toggle-icon-up" : ""}`} size={16} />
        </button>
      </div>

      {open && (
        <ul className="ai-list">
          {items.map((item, i) => {
            const isBookmarked = !!bookmarks[item.link];
            return (
              <li key={item.link} className="ai-card" style={{ animationDelay: `${Math.min(i, 8) * 30}ms` }}>
                <a
                  href={item.link}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => onRead(item.link)}
                  className={readLinks.has(item.link) ? "article-link-read" : ""}
                >
                  <TeamLogo source={item.source} />
                  <span className="ai-card-text">
                    <span className="ai-card-meta">
                      <b>{sourceLabel(item.source, locale)}</b>
                      <span>{AI_TEAMS[item.source]?.desc[locale]}</span>
                      <span className="ai-ago">{item.ago}</span>
                    </span>
                    <span className="ai-card-title">{item.title}</span>
                    <span className="ai-card-host">
                      {new URL(item.link).host.replace(/^www\./, "")} <ArrowUpRight size={12} aria-hidden />
                    </span>
                  </span>
                </a>
                <button
                  className="bookmark-toggle"
                  onClick={() => onToggleBookmark(item.link)}
                  aria-label={t(isBookmarked ? "bookmarkRemove" : "bookmarkAdd")}
                >
                  <Bookmark size={16} fill={isBookmarked ? "currentColor" : "none"} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function TeamLogo({ source }: { source: string }) {
  return <img src={faviconUrl(source)} alt="" className={`ai-logo ${AI_TEAMS[source]?.mono ? "ai-logo--mono" : ""}`} />;
}
