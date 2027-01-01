const PITCH = 2.5;
const DOT = 1.12;
const EDGE = 32;
const TEXT_X = 100;
const SWEEP_MS = 300;
const FLIP_MS = 180;
const SWAP_MS = 820;
const PAN_DELAY_MS = 1200;
const PAN_MS_PER_CELL = 18;
const PAN_REST_MS = 1e3;
const VISIBLE = 0.84;
const ACCENTS = ["#51c15c", "#eebc45", "#467ef3", "#e2811e", "#a051ff"];
const BULBS = ["#ff6b5e", "#ffd15c", "#6fd68a"];
const NEUTRAL = "#808890";
const SKINS = {
  light: { on: "#111111", off: "#efefef", card: "#ffffff", deep: 0.3, soft: 0.15 },
  dark: { on: "#ffffff", off: "#1b1b1b", card: "#0a0a0a", deep: 0.36, soft: 0.2 },
  matrix: { on: "#62ff9d", off: "#0e2416", card: "#050b07", tint: "#2fbf68", deep: 0.36, soft: 0.2 },
  xmas: { on: "#ffffff", off: "#1c4738", card: "#12382c", tint: "#8fd0b0", deep: 0.36, soft: 0.2 }
};
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const css = (c) => `rgb(${c.map(Math.round).join(",")})`;
class DotBoard {
  /** tintTarget: 회사 영역. 회사 색을 점 영역과 같은 프레임에 맞춰 바꾸려고 여기서 직접 칠함 */
  constructor(canvas, tintTarget) {
    this.canvas = canvas;
    this.tintTarget = tintTarget;
    this.reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    this.cols = 0;
    this.rows = 0;
    this.dpr = 1;
    this.skin = "light";
    this.cur = { title: "" };
    this.prev = this.cur;
    this.from = new Uint8Array();
    this.to = new Uint8Array();
    this.over = 0;
    // 제목이 보이는 범위를 넘는 칸 수
    this.textEnd = 0;
    this.pan = 0;
    this.prevPan = 0;
    this.step = 0;
    this.raf = 0;
    this.swapAt = 0;
    this.shownAt = 0;
    this.jitter = [];
    this.rain = [];
    this.snow = [];
    this.ctx = canvas.getContext("2d");
  }
  destroy() {
    cancelAnimationFrame(this.raf);
  }
  /** 화면보다 긴 제목이 끝까지 흐르고 읽힐 때까지 남은 시간(ms) */
  get remaining() {
    if (!this.over || this.reduced.matches) return 0;
    return this.shownAt + PAN_DELAY_MS + this.over * PAN_MS_PER_CELL + PAN_REST_MS - performance.now();
  }
  resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    this.dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.cols = Math.floor(w / PITCH);
    this.rows = Math.floor(h / PITCH);
    const R = Math.random;
    this.jitter = Array.from({ length: this.cols }, R);
    this.rain = Array.from({ length: this.cols }, () => ({ y: -R() * 60, v: 0.1 + R() * 0.12, on: R() < 0.07 }));
    this.snow = Array.from({ length: Math.round(this.cols / 20) }, () => ({
      x: R() * this.cols,
      y: R() * this.rows,
      v: 0.03 + R() * 0.04
    }));
    this.start(false);
  }
  show(next, skin) {
    const animate = this.cur.title !== "" && next.title !== this.cur.title;
    this.skin = skin;
    if (animate) {
      this.prev = this.cur;
      this.prevPan = this.pan;
      this.step++;
    }
    this.cur = next;
    if (this.cols) this.start(animate);
  }
  start(animate) {
    cancelAnimationFrame(this.raf);
    this.pan = 0;
    if (animate) this.from = this.raster(this.prev.title, this.prevPan);
    else this.prev = this.cur;
    this.to = this.raster(this.cur.title, 0);
    const width = this.cellWidth(this.cur.title);
    const textCell = TEXT_X / PITCH;
    this.over = Math.max(0, width + textCell - Math.floor(this.cols * VISIBLE));
    this.textEnd = width + textCell + 6;
    this.shownAt = performance.now();
    this.swapAt = animate && !this.reduced.matches ? this.shownAt : -Infinity;
    let last = 0;
    const frame = (now) => {
      const swapping = now - this.swapAt < SWAP_MS;
      const pan = this.reduced.matches ? 0 : Math.min(this.over, Math.max(0, Math.floor((now - this.shownAt - PAN_DELAY_MS) / PAN_MS_PER_CELL)));
      if (!last || swapping || pan !== this.pan || now - last > 66) {
        this.pan = pan;
        this.draw(now);
        last = now;
      }
      const ambient = this.skin === "matrix" || this.skin === "xmas";
      if (!this.reduced.matches && (swapping || ambient || pan < this.over)) this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }
  setType(g) {
    g.font = `600 22px ${getComputedStyle(this.canvas).fontFamily}`;
    g.letterSpacing = "-0.3px";
    g.textBaseline = "middle";
  }
  cellWidth(text) {
    this.setType(this.ctx);
    return Math.ceil(this.ctx.measureText(text).width / PITCH);
  }
  /** 제목을 점 격자에 찍었을 때 켜지는 칸 */
  raster(text, pan) {
    const { cols, rows } = this;
    const g = new OffscreenCanvas(cols, rows).getContext("2d");
    g.scale(1 / PITCH, 1 / PITCH);
    this.setType(g);
    g.fillText(text, TEXT_X - pan * PITCH, this.textY);
    const px = g.getImageData(0, 0, cols, rows).data;
    return Uint8Array.from({ length: cols * rows }, (_, i) => px[i * 4 + 3] > 90 ? 1 : 0);
  }
  get textY() {
    return this.canvas.clientHeight / 2;
  }
  draw(now) {
    const { ctx: g, cols, rows, from, to, skin, rain, snow, jitter } = this;
    const look = SKINS[skin];
    const t = now - this.swapAt;
    const swapping = t < SWAP_MS;
    const drift = !swapping && !this.reduced.matches;
    const accent = skin === "xmas" ? "#ffd15c" : ACCENTS[this.step % ACCENTS.length];
    const dots = /* @__PURE__ */ new Map();
    const put = (color, c, r, scale = 1) => {
      let list = dots.get(color);
      if (!list) dots.set(color, list = []);
      list.push(c, r, scale);
    };
    const fresh = new Path2D();
    const stale = new Path2D();
    const flakes = /* @__PURE__ */ new Set();
    if (skin === "xmas") {
      for (const f of snow) {
        if (drift && (f.y += f.v) > rows) {
          f.y = 0;
          f.x = Math.random() * cols;
        }
        flakes.add(Math.floor(f.y) * cols + Math.floor(f.x));
      }
    }
    for (let c = EDGE; c < cols; c++) {
      const x = c * PITCH;
      const flip = (t - c / cols * SWEEP_MS) / FLIP_MS;
      const head = Math.floor((t - c / cols * SWEEP_MS - jitter[c] * 90) / 11);
      const drop = rain[c];
      if (skin === "matrix" && swapping) {
        if (head > 7) fresh.rect(x, 0, PITCH, (head - 6) * PITCH);
        if (head < rows) stale.rect(x, Math.max(0, head + 1) * PITCH, PITCH, rows * PITCH);
      } else if (skin === "matrix" || flip >= 1) fresh.rect(x, 0, PITCH, (rows + 2) * PITCH);
      else if (flip <= 0) stale.rect(x, 0, PITCH, (rows + 2) * PITCH);
      if (skin === "matrix" && drift && drop.on && (drop.y += drop.v) > rows + 14) drop.y = -Math.random() * 90;
      for (let r = 0; r < rows; r++) {
        const i = r * cols + c;
        if (skin === "matrix") {
          const near = head - r;
          if (swapping && near >= 0 && near < 7) {
            put(near < 1 ? "#eafff1" : near < 3 ? look.on : "#1f8a48", c, r);
            continue;
          }
          const tail = drop.on && c > this.textEnd ? drop.y - r : -1;
          put(tail >= 0 && tail < 10 ? tail < 2 ? "#1f6b3a" : "#15402a" : look.off, c, r);
          continue;
        }
        if (skin === "xmas" && r === 1 && c % 9 === 4) {
          const n = (c - 4) / 9;
          put(n % 2 ? BULBS[n % 3] : "#2b5a49", c, r, 1.25);
          continue;
        }
        if (flip > 0 && flip < 1 && (from[i] || to[i])) {
          const first = flip < 0.5;
          const color = first ? from[i] ? look.on : look.off : to[i] ? accent : look.off;
          put(color, c, r, from[i] && to[i] ? 1 : Math.max(0.15, Math.abs(1 - 2 * flip)));
        } else put(flakes.has(i) && c > this.textEnd ? "#8fb5a4" : look.off, c, r);
      }
    }
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.clearRect(0, 0, cols * PITCH + PITCH, rows * PITCH + PITCH);
    this.drawTint(Math.min(1, t / 350));
    for (const [color, list] of dots) {
      g.fillStyle = color;
      g.beginPath();
      for (let k = 0; k < list.length; k += 3) {
        const x = (list[k] + 0.5) * PITCH;
        const y = (list[k + 1] + 0.5) * PITCH;
        const rx = DOT * list[k + 2];
        g.moveTo(x + rx, y);
        g.ellipse(x, y, rx, DOT, 0, 0, Math.PI * 2);
      }
      g.fill();
    }
    this.setType(g);
    g.fillStyle = look.on;
    for (const [path, text, pan] of [
      [fresh, this.cur.title, this.pan],
      [stale, this.prev.title, this.prevPan]
    ]) {
      g.save();
      g.clip(path);
      g.fillText(text, TEXT_X - pan * PITCH, this.textY);
      g.restore();
    }
  }
  /** 회사 영역 바탕색 + 그 색이 점으로 흩어지며 꺼진 점 색으로 이어지는 경계. 매트릭스·크리스마스는 테마 색 하나로 */
  drawTint(progress) {
    const look = SKINS[this.skin];
    const shade = (k) => {
      const of = (s) => mix(rgb(look.card), rgb(look.tint ?? s.color ?? NEUTRAL), k);
      return mix(of(this.prev), of(this.cur), progress);
    };
    const soft = shade(look.soft);
    this.tintTarget.style.background = `linear-gradient(90deg, ${css(shade(look.deep))}, ${css(soft)})`;
    const g = this.ctx;
    for (let c = 0; c < EDGE; c++) {
      const k = c / EDGE;
      const radius = Math.max(DOT, 1.85 - 1.1 * k);
      const x = (c + 0.5) * PITCH;
      g.fillStyle = css(mix(soft, rgb(look.off), k));
      g.beginPath();
      for (let r = 0; r <= this.rows; r++) {
        const y = (r + 0.5) * PITCH;
        g.moveTo(x + radius, y);
        g.arc(x, y, radius, 0, Math.PI * 2);
      }
      g.fill();
    }
  }
}
const DATA = /*DATA*/, DOCK = [{"n": "GitHub", "i": "github.svg"}, {"n": "Gmail", "i": "gmail.webp"}, {"n": "Notion", "i": "notion.webp"}, {"n": "YouTube", "i": "youtube.webp"}, {"n": "Figma", "i": "figma.webp"}, {"n": "Linear", "i": "linear.webp"}];
for (const d of [...DATA, ...DOCK]) if (d.i) d.i = new URL("icons/" + d.i, document.currentScript.src).href;
{
const $ = (s) => document.querySelector(s), root = document.documentElement;
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const C5 = ["#51c15c", "#eebc45", "#467ef3", "#e2811e", "#a051ff"];
const esc = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const L = ["ko", "en", "ja", "zh"], T = /*TEXT*/;
let lang = 0, cur = 0;
const name = (d) => (lang && d.e) || d.s, title = (d) => d.t[lang];
const fx = (() => {
  const cv = $("#fx"), g = cv.getContext("2d");
  let P = [], W = 0, H = 0, sz = 3, mx = -9e3, my = -9e3, raf = 0, ink = "#111";
  const glyph = (text, gap) => {
    const w = text.length * 8, o = new OffscreenCanvas(w, 8).getContext("2d", { willReadFrequently: true });
    o.font = '8px "Press Start 2P"'; o.textBaseline = "top"; o.fillText(text, 0, 0);
    const d = o.getImageData(0, 0, w, 8).data, c = []; for (let y = 0; y < 8; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 110) c.push([gap && x > gap ? x - 5 : x, y]); return c;
  };
  // 칸 목록 → 화면 좌표. 점 수를 맞추려고 칸 하나를 n×n으로 쪼갬
  const place = (cells, w, h, cx, cy, n) => { const x0 = Math.min(...cells.map((c) => c[0])), y0 = Math.min(...cells.map((c) => c[1])), X = Math.max(...cells.map((c) => c[0])) + 1 - x0, Y = Math.max(...cells.map((c) => c[1])) + 1 - y0, u = Math.min(w / X, h / Y), s = u / n, pts = [];
    for (const [x, y] of cells) for (let k = 0; k < n * n; k++) pts.push([cx - (X * u) / 2 + (x - x0) * u + ((k % n) + 0.5) * s, cy - (Y * u) / 2 + (y - y0) * u + (((k / n) | 0) + 0.5) * s]); return { pts, r: s * 0.4 }; };
  const build = () => {
    const d = Math.min(devicePixelRatio || 1, 2), el = $("#word"); W = cv.clientWidth; H = cv.clientHeight; cv.width = W * d; cv.height = H * d; g.setTransform(d, 0, 0, d, 0, 0);
    const t = place(glyph("Tech Tab", 32), Math.min(W, 1180) * 0.94, el.offsetHeight * 0.64, W / 2, el.offsetTop + el.offsetHeight / 2, 3); sz = t.r;
    P = t.pts.map(([hx, hy], i) => ({ x: Math.random() * W, y: Math.random() * H, vx: 0, vy: 0, c: C5[(Math.random() * 5) | 0], k: 0.035 + Math.random() * 0.035, ...P[i], hx, hy })); go();
  };
  const draw = () => {
    raf = 0; g.clearRect(0, 0, W, H); const R = Math.max(60, Math.min(120, W * 0.09)), by = {}, mat = root.dataset.skin === "matrix"; let live = false;
    for (const p of P) {
      if (calm) { p.x = p.hx; p.y = p.hy; } else {
        const dx = p.x - mx, ey = p.y - my, d2 = dx * dx + ey * ey;
        if (d2 < R * R) { const d = Math.sqrt(d2) || 1, f = (1 - d / R) * 5; p.vx += (dx / d) * f; p.vy += (ey / d) * f; }
        p.vx = (p.vx + (p.hx - p.x) * p.k) * 0.84; p.vy = (p.vy + (p.hy - p.y) * p.k) * 0.84; p.x += p.vx; p.y += p.vy;
      }
      const off = Math.abs(p.x - p.hx) + Math.abs(p.y - p.hy); if (off > 0.15 || Math.abs(p.vx) + Math.abs(p.vy) > 0.05) live = true;
      (by[off > 7 ? (mat ? "#2fbf68" : p.c) : "ink"] ||= []).push(p);
    }
    for (const k in by) { g.fillStyle = k === "ink" ? ink : k; g.beginPath(); for (const p of by[k]) { g.moveTo(p.x + sz, p.y); g.arc(p.x, p.y, sz, 0, 7); } g.fill(); }
    if (live && !calm) go();
  };
  const go = () => { raf ||= requestAnimationFrame(draw); };
  const kick = (x, y, f) => { if (calm) return; for (const p of P) { const dx = p.x - x, dy = p.y - y, d = Math.hypot(dx, dy) || 1, v = f * Math.exp(-d / (W * 0.22)); p.vx += (dx / d) * v; p.vy += (dy / d) * v; } go(); };
  const at = (e) => { const r = cv.getBoundingClientRect(); mx = e.clientX - r.left; my = e.clientY - r.top; }, off = () => { mx = my = -9e3; go(); }, top = $("#top");
  top.addEventListener("pointermove", (e) => { at(e); go(); }, { passive: true }); top.addEventListener("pointerleave", off); top.addEventListener("pointercancel", off);
  top.addEventListener("pointerup", (e) => { if (e.pointerType !== "mouse") off(); });
  top.addEventListener("pointerdown", (e) => { at(e); if (!e.target.closest("a")) kick(mx, my, 40); });
  const fxRO = new ResizeObserver(build);
  document.fonts.load('8px "Press Start 2P"').finally(() => { fxRO.observe(cv); });
  return { tint() { ink = getComputedStyle(root).getPropertyValue("--ink"); go(); } };
})();

// ── 71곳 → 탭 하나: 로고에 올리면 그 선만 켜지고 최신 글이 탭에 뜸
const srcs = DATA.map((d, i) => $(i % 2 ? "#sb" : "#sa").children[i >> 1]);
const wire = $("#wire"), hub = $("#hub"); let wires = [];
const route = () => { const h = hub.getBoundingClientRect(), t = $("#tab").getBoundingClientRect(), tall = innerWidth <= 900;
  wires = srcs.map((b) => { const r = b.getBoundingClientRect(), x = r.left + r.width / 2 - h.left, y = r.top + r.height / 2 - h.top;
    if (tall) { const ty = t.top - h.top, tx = t.left - h.left + t.width / 2 + (x - h.width / 2) * 0.12; return `M${x} ${y}C${x} ${ty - 30} ${tx} ${ty - 60} ${tx} ${ty}`; }
    const left = x < h.width / 2, tx = (left ? t.left : t.right) - h.left, ty = t.top - h.top + t.height / 2 + (y - h.height / 2) * 0.12, m = (x + tx) / 2; return `M${x} ${y}C${m} ${y} ${m + (tx - x) * 0.1} ${ty} ${tx} ${ty}`; });
  wire.innerHTML = wires.map((d, i) => `<path d="${d}" pathLength="1" style="transition-delay:${(i * 37) % 500}ms"/>`).join("") + '<path id="hot" pathLength="1"/>'; light(false); };
const light = (run) => { const p = $("#hot"); if (!p) return; p.setAttribute("d", wires[cur]); p.style.stroke = C5[cur % 5]; p.style.strokeDashoffset = 0; if (run && !calm) p.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 380, easing: "ease-in" }); };
const post = () => { const d = DATA[cur], a = $("#tab"); a.href = /^https?:\/\//i.test(d.l) ? d.l : "#"; a.style.setProperty("--c", C5[cur % 5]); $("#post").innerHTML = `<small>${d.i ? `<img src="${d.i}" alt="">` : ""}${esc(name(d))}</small><strong>${esc(title(d))}</strong>`; };
let late; const pick = (i) => { if (i === cur) return; srcs[cur].classList.remove("hot"); srcs[cur].tabIndex = -1; cur = i; srcs[i].classList.add("hot"); srcs[i].tabIndex = 0; light(true); clearTimeout(late); late = setTimeout(post, calm ? 0 : 260); };
let mine = false; const at = (e) => { const i = srcs.indexOf(e.target.closest?.(".src")); if (i >= 0) { mine = true; pick(i); } };
hub.addEventListener("pointerover", at); hub.addEventListener("click", at); hub.addEventListener("focusin", at);
hub.addEventListener("keydown", (e) => { const s = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!s || !e.target.classList.contains("src")) return; e.preventDefault(); srcs[(cur + s + DATA.length) % DATA.length].focus({ preventScroll: true }); });
srcs[0].classList.add("hot"); const hubRO = new ResizeObserver(route); hubRO.observe(hub);
// 손대기 전까지만 천천히 하나씩 보여줌
const seen = new IntersectionObserver((en) => { const v = en[0].isIntersecting; if (v) hub.classList.add("on"); clearInterval(seen.t); if (v && !calm) seen.t = setInterval(() => { if (mine) return clearInterval(seen.t); if (!document.hidden) pick((cur + 29) % DATA.length); }, 2800); }, { threshold: 0.35 }); seen.observe(hub);

// ── 기능 칸
const ico = (d) => `<span class="ico"><img src="${d.i}" alt=""></span>`, press = (box, on) => { for (const b of box.children) b.setAttribute("aria-pressed", on(b)); };
// 테마
const IC = { light: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>', dark: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>', matrix: '<path d="m4 17 6-6-6-6M12 19h8"/>' };
const themes = $("#themes"); themes.innerHTML = Object.entries(IC).map(([k, v]) => `<button data-s="${k}" data-a="${k}"><svg viewBox="0 0 24 24" aria-hidden="true">${v}</svg></button>`).join("");
const skin = (s, b) => { const apply = () => { root.dataset.skin = s; press(themes, (x) => x.dataset.s === s); fx.tint(); news(); };
  if (!b || calm || !document.startViewTransition) return apply();
  const q = b.getBoundingClientRect(), x = q.left + q.width / 2, y = q.top + q.height / 2, R = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  document.startViewTransition(apply).ready.then(() => root.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${R}px at ${x}px ${y}px)`] }, { duration: 450, easing: "ease-in-out", pseudoElement: "::view-transition-new(root)" })).catch(() => {}); };
themes.onclick = (e) => { const b = e.target.closest("button"); if (b && b.dataset.s !== root.dataset.skin) skin(b.dataset.s, b); };
// AI 팀 소식: 확장의 DotBoard 그대로
const AI = DATA.filter((d) => d.g === "ai" && d.i && !/[^\x00-\x7f]/.test(d.s)), tb = new DotBoard($("#tick"), $("#who")); let ai = 0, hold = false, shown = false;
const news = () => { const d = AI[ai]; $("#who").innerHTML = ico(d) + esc(d.s); tb.show({ title: title(d), color: d.c }, root.dataset.skin); }, turn = () => { ai = (ai + 1) % AI.length; news(); };
const strip = $("#strip"); let wait = 0; strip.onclick = () => { wait = 0; turn(); }; strip.onpointerenter = (e) => (hold = e.pointerType === "mouse"); strip.onpointerleave = () => (hold = false);
const tickRO = new ResizeObserver(() => tb.resize()); tickRO.observe($("#tick")); const stripIO = new IntersectionObserver((en) => (shown = en[0].isIntersecting), { threshold: 0.6 }); stripIO.observe(strip);
if (!calm) setInterval(() => { if (shown && !hold && !document.hidden && !(tb.remaining > 0) && ++wait >= 5) { wait = 0; turn(); } }, 1000);
// 끌어서 순서 바꾸기 (열·독 공용). 옆 칸을 옮겨야 포인터 캡처가 안 풀림
const sortable = (box, sel) => { const slide = (n, was) => calm || n.animate([{ transform: `translateX(${was - n.offsetLeft}px)` }, { transform: "none" }], { duration: 260, easing: "ease-out" });
  box.addEventListener("pointerdown", (e) => { const h = e.target.closest(sel); if (!h || e.button) return; e.preventDefault(); h.focus({ preventScroll: true }); h.setPointerCapture(e.pointerId); h.classList.add("drag"); let x0 = e.clientX;
    const move = (v) => { let dx = v.clientX - x0; const n = dx > 0 ? h.nextElementSibling : h.previousElementSibling; if (n && Math.abs(dx) > n.offsetWidth * 0.6) { const a = h.offsetLeft, was = n.offsetLeft; dx > 0 ? h.before(n) : h.after(n); const k = h.offsetLeft - a; x0 += k; dx -= k; slide(n, was); } h.style.transform = `translate(${dx}px,-4px)`; };
    h.addEventListener("pointermove", move); h.addEventListener("lostpointercapture", () => { h.removeEventListener("pointermove", move); const t = h.style.transform; h.style.transform = ""; h.classList.remove("drag"); if (t && !calm) h.animate([{ transform: t }, { transform: "none" }], { duration: 260, easing: "ease-out" }); }, { once: true }); });
  box.addEventListener("keydown", (e) => { const h = e.target.closest(sel), n = h && (e.key === "ArrowRight" ? h.nextElementSibling : e.key === "ArrowLeft" ? h.previousElementSibling : 0); if (!n) return; e.preventDefault(); const was = n.offsetLeft; e.key === "ArrowRight" ? h.before(n) : h.after(n); slide(n, was); h.focus(); }); };
// 기업 고르기
const KR = ["네이버 D2", "카카오", "토스", "우아한형제들", "당근마켓", "LINE"].map((n) => DATA.find((d) => d.s === n)), lanes = $("#lanes"), W = [[90, 60], [70, 84], [94, 48], [80, 66], [88, 40], [66, 78]];
const lane = (i) => { const el = document.createElement("div"), b = W[i].map((w) => `<span class="bone" style="width:${w}%"></span>`).join(""); el.className = "lane"; el.dataset.i = i; el.tabIndex = 0; el.setAttribute("role", "group"); el.setAttribute("aria-label", name(KR[i])); el.innerHTML = `${ico(KR[i])}<p>${b}</p><p>${b}</p>`; return el; };
$("#pick").innerHTML = KR.map((d, i) => `<button data-i="${i}" aria-pressed="${i < 3}">${ico(d)}</button>`).join(""); for (let i = 0; i < 3; i++) lanes.append(lane(i)); sortable(lanes, ".lane");
$("#pick").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; const on = b.getAttribute("aria-pressed") === "true"; if (on && lanes.querySelectorAll(".lane:not(.out)").length < 2) return; b.setAttribute("aria-pressed", !on);
  // 들고 날 때: 폭이 접히고 펴지면서 옆 열이 자연스럽게 자리를 채움
  const el = on ? lanes.querySelector(`[data-i="${b.dataset.i}"]:not(.out)`) : lane(+b.dataset.i); if (on) el.classList.add("out"); else lanes.append(el); if (calm) return on && el.remove();
  const hid = { flexGrow: 0.001, marginLeft: "-10px", opacity: 0, transform: "translateY(26px) scale(.7)" }, vis = { flexGrow: 1, marginLeft: 0, opacity: 1, transform: "none" };
  const a = el.animate(on ? [vis, { ...vis, opacity: 0, transform: hid.transform, offset: 0.45 }, hid] : [hid, { ...hid, flexGrow: 1, marginLeft: 0, offset: 0.45 }, vis], { duration: 420, easing: "cubic-bezier(.3,.8,.3,1)", fill: on ? "forwards" : "none" }); if (on) a.onfinish = () => el.remove(); };
// 해외 블로그
const reg = $("#reg"), region = (g) => { press(reg, (b) => b.dataset.r === g); $("#pack").innerHTML = DATA.filter((d) => d.g === g && d.i).slice(0, 12).map((d, i) => `<span class="ico" style="--i:${i}" title="${esc(d.s)}"><img src="${d.i}" alt=""></span>`).join(""); };
reg.onclick = (e) => { const b = e.target.closest("button"); if (b) region(b.dataset.r); }; region("global");
// 북마크, 새 글
$("#save").onclick = (e) => { const b = e.currentTarget; b.setAttribute("aria-pressed", b.getAttribute("aria-pressed") !== "true"); };
const fan = $("#fan"); fan.innerHTML = "<em>NEW</em>" + [-1, 1, 0].map((n, i) => `<span style="--n:${n}">${ico(KR[i + 1])}<i class="bone"></i><i class="bone" style="width:60%"></i></span>`).join(""); fan.onclick = () => fan.classList.toggle("open");
// 독
const dock = $("#dock"); dock.innerHTML = DOCK.map((d) => `<span class="ico" tabindex="0" role="img" aria-label="${esc(d.n)}"><img src="${d.i}" alt=""></span>`).join(""); sortable(dock, ".ico");
// 언어: 페이지 전체가 바뀜
const TRT = DATA.find((d) => d.s === "Razorpay");
const words = () => { document.title = T.title[lang]; root.lang = ["ko", "en", "ja", "zh-Hant"][lang]; for (const e of document.querySelectorAll("[data-t]")) e.textContent = T[e.dataset.t][lang]; for (const e of document.querySelectorAll("[data-a]")) e.setAttribute("aria-label", T[e.dataset.a][lang]); srcs.forEach((b, i) => b.setAttribute("aria-label", name(DATA[i]))); [...$("#pick").children].forEach((b, i) => b.setAttribute("aria-label", name(KR[i]))); press($("#langs"), (b) => +b.dataset.l === lang); $("#trt").textContent = title(TRT); post(); };
$("#langs").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; lang = +b.dataset.l; words(); news(); scramble(); try { localStorage.setItem("techtab-locale", L[lang]); } catch {} try { history.replaceState(null, "", urls[lang]); } catch {} };
// 네 언어 글자가 뒤섞이다 왼쪽부터 찰칵찰칵 맞춰짐. 자리는 최종 글자가 잡고 있어 줄이 안 흔들림
const GL = [..."가나다글개발새탭ABCdeGRあいうテクノ文字技術譯新"], HUE = ["#51c15c", "#eebc45", "#467ef3", "#e2811e", "#a051ff"]; let spin = 0;
const scramble = () => { clearInterval(spin); if (calm) return; const p = $("#trt"), text = p.textContent, t0 = performance.now();
  p.innerHTML = [...text].map((c) => c === " " ? " " : `<i>${esc(c)}</i>`).join(""); const it = [...p.children], step = Math.min(24, 620 / it.length); let done = 0;
  it.forEach((e, i) => e.style.setProperty("--c", HUE[i % 5]));
  const tick = () => { const n = Math.min(it.length, Math.floor((performance.now() - t0 - 160) / step));
    for (; done < n; done++) { const e = it[done]; e.style.color = "inherit"; e.dataset.g = ""; e.animate([{ color: HUE[done % 5] }, {}], { duration: 380 }); }
    for (let i = done; i < it.length; i++) it[i].dataset.g = i % 2 && it[i].textContent < "~" ? "" : GL[Math.random() * GL.length | 0]; // 폭 좁은 영문은 한 칸 걸러
    if (done === it.length) { clearInterval(spin); spin = setTimeout(() => { p.textContent = text; }, 400); } };
  tick(); spin = setInterval(tick, 55); };

// 주소를 바꾸면 상대 링크의 기준도 바뀌므로 먼저 절대 주소로 굳혀 둠
for (const a of document.querySelectorAll("footer a, link")) a.href = a.href;
const urls = [...document.querySelectorAll("#alt a")].map((a) => a.href);
lang = ["ko", "en", "ja", "zh-Hant"].indexOf(root.lang);
words(); skin(root.dataset.skin);
}
