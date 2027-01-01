// AI 소식 띠의 제목 영역. 읽는 동안은 화면과 같은 글꼴, 제목이 바뀌는 순간에만 점으로 흩어졌다 모임.
// 점 모양도 화면 글꼴을 작은 canvas에 찍어서 얻으므로 도트 폰트를 번들하지 않고 모든 언어가 같은 방식으로 됨.
export type Skin = "light" | "dark" | "matrix" | "xmas";

interface Slide {
  title: string;
  /** 회사 색. 없으면 회색 (로고가 흑백인 회사) */
  color?: string;
}

const PITCH = 2.5; // 점 간격(px)
const DOT = 1.12; // 점 반지름
const EDGE = 32; // 회사 색이 점으로 흩어지는 경계의 칸 수
const TEXT_X = 100;
const SWEEP_MS = 300; // 왼쪽 끝에서 오른쪽 끝까지 번지는 시간
const FLIP_MS = 180; // 점 하나가 뒤집히는 시간
const SWAP_MS = 820; // 이 시간이 지나면 어느 테마든 교체가 끝나 있음
const PAN_DELAY_MS = 1200;
const PAN_MS_PER_CELL = 18;
const PAN_REST_MS = 1000; // 긴 제목이 끝까지 흐른 뒤 읽을 시간
const VISIBLE = 0.84; // 오른쪽은 마스크로 흐려지므로 글자가 들어와야 하는 범위
const ACCENTS = ["#51c15c", "#eebc45", "#467ef3", "#e2811e", "#a051ff"];
const BULBS = ["#ff6b5e", "#ffd15c", "#6fd68a"];
const NEUTRAL = "#808890";

const SKINS: Record<Skin, { on: string; off: string; card: string; tint?: string; deep: number; soft: number }> = {
  light: { on: "#111111", off: "#efefef", card: "#ffffff", deep: 0.3, soft: 0.15 },
  dark: { on: "#ffffff", off: "#1b1b1b", card: "#0a0a0a", deep: 0.36, soft: 0.2 },
  matrix: { on: "#62ff9d", off: "#0e2416", card: "#050b07", tint: "#2fbf68", deep: 0.36, soft: 0.2 },
  xmas: { on: "#ffffff", off: "#1c4738", card: "#12382c", tint: "#8fd0b0", deep: 0.36, soft: 0.2 },
};

type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const mix = (a: Rgb, b: Rgb, k: number): Rgb => a.map((v, i) => v + (b[i] - v) * k) as Rgb;
const css = (c: Rgb) => `rgb(${c.map(Math.round).join(",")})`;

export class DotBoard {
  private ctx: CanvasRenderingContext2D;
  private reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  private cols = 0;
  private rows = 0;
  private dpr = 1;
  private skin: Skin = "light";
  private cur: Slide = { title: "" };
  private prev: Slide = this.cur;
  private from = new Uint8Array();
  private to = new Uint8Array();
  private over = 0; // 제목이 보이는 범위를 넘는 칸 수
  private textEnd = 0;
  private pan = 0;
  private prevPan = 0;
  private step = 0;
  private raf = 0;
  private swapAt = 0;
  private shownAt = 0;
  private jitter: number[] = [];
  private rain: { y: number; v: number; on: boolean }[] = [];
  private snow: { x: number; y: number; v: number }[] = [];

  /** tintTarget: 회사 영역. 회사 색을 점 영역과 같은 프레임에 맞춰 바꾸려고 여기서 직접 칠함 */
  constructor(private canvas: HTMLCanvasElement, private tintTarget: HTMLElement) {
    this.ctx = canvas.getContext("2d")!;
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
      v: 0.03 + R() * 0.04,
    }));
    this.start(false);
  }

  show(next: Slide, skin: Skin) {
    // 처음 그릴 때와 테마만 바뀔 때는 애니메이션 없이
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

  private start(animate: boolean) {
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
    const frame = (now: number) => {
      const swapping = now - this.swapAt < SWAP_MS;
      const pan = this.reduced.matches
        ? 0
        : Math.min(this.over, Math.max(0, Math.floor((now - this.shownAt - PAN_DELAY_MS) / PAN_MS_PER_CELL)));
      // 교체·가로 이동 중엔 매 프레임, 매트릭스·크리스마스의 잔잔한 배경은 초당 15번, 그 밖엔 완전히 멈춤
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

  private setType(g: CanvasRenderingContext2D) {
    g.font = `600 22px ${getComputedStyle(this.canvas).fontFamily}`;
    g.letterSpacing = "-0.3px";
    g.textBaseline = "middle";
  }

  private cellWidth(text: string) {
    this.setType(this.ctx);
    return Math.ceil(this.ctx.measureText(text).width / PITCH);
  }

  /** 제목을 점 격자에 찍었을 때 켜지는 칸 */
  private raster(text: string, pan: number) {
    const { cols, rows } = this;
    const g = new OffscreenCanvas(cols, rows).getContext("2d")! as unknown as CanvasRenderingContext2D;
    g.scale(1 / PITCH, 1 / PITCH);
    this.setType(g);
    g.fillText(text, TEXT_X - pan * PITCH, this.textY);
    const px = g.getImageData(0, 0, cols, rows).data;
    return Uint8Array.from({ length: cols * rows }, (_, i) => (px[i * 4 + 3] > 90 ? 1 : 0));
  }

  private get textY() {
    return this.canvas.clientHeight / 2;
  }

  private draw(now: number) {
    const { ctx: g, cols, rows, from, to, skin, rain, snow, jitter } = this;
    const look = SKINS[skin];
    const t = now - this.swapAt;
    const swapping = t < SWAP_MS;
    const drift = !swapping && !this.reduced.matches;
    const accent = skin === "xmas" ? "#ffd15c" : ACCENTS[this.step % ACCENTS.length];

    // 색이 같은 점끼리 모아 한 번에 칠함 (점이 1만 개를 넘어 하나씩 fill하면 느림)
    const dots = new Map<string, number[]>();
    const put = (color: string, c: number, r: number, scale = 1) => {
      let list = dots.get(color);
      if (!list) dots.set(color, (list = []));
      list.push(c, r, scale);
    };
    // 매끈한 글자가 보일 칸: 이미 교체된 칸엔 새 제목, 아직인 칸엔 이전 제목
    const fresh = new Path2D();
    const stale = new Path2D();

    const flakes = new Set<number>();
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
      const flip = (t - (c / cols) * SWEEP_MS) / FLIP_MS; // 0 이하 = 아직, 1 이상 = 끝
      const head = Math.floor((t - (c / cols) * SWEEP_MS - jitter[c] * 90) / 11); // 매트릭스: 이 열에서 빗줄기가 내려온 칸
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
          // 평소 비는 글자 오른쪽 빈 곳에만
          const tail = drop.on && c > this.textEnd ? drop.y - r : -1;
          put(tail >= 0 && tail < 10 ? (tail < 2 ? "#1f6b3a" : "#15402a") : look.off, c, r);
          continue;
        }
        if (skin === "xmas" && r === 1 && c % 9 === 4) {
          const n = (c - 4) / 9;
          put(n % 2 ? BULBS[n % 3] : "#2b5a49", c, r, 1.25);
          continue;
        }
        if (flip > 0 && flip < 1 && (from[i] || to[i])) {
          const first = flip < 0.5;
          const color = first ? (from[i] ? look.on : look.off) : to[i] ? accent : look.off;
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
      [stale, this.prev.title, this.prevPan],
    ] as const) {
      g.save();
      g.clip(path);
      g.fillText(text, TEXT_X - pan * PITCH, this.textY);
      g.restore();
    }
  }

  /** 회사 영역 바탕색 + 그 색이 점으로 흩어지며 꺼진 점 색으로 이어지는 경계. 매트릭스·크리스마스는 테마 색 하나로 */
  private drawTint(progress: number) {
    const look = SKINS[this.skin];
    const shade = (k: number) => {
      const of = (s: Slide) => mix(rgb(look.card), rgb(look.tint ?? s.color ?? NEUTRAL), k);
      return mix(of(this.prev), of(this.cur), progress);
    };
    const soft = shade(look.soft);
    this.tintTarget.style.background = `linear-gradient(90deg, ${css(shade(look.deep))}, ${css(soft)})`;

    const g = this.ctx;
    for (let c = 0; c < EDGE; c++) {
      const k = c / EDGE;
      const radius = Math.max(DOT, 1.85 - 1.1 * k); // 왼쪽 끝은 점끼리 겹쳐 빈틈이 없음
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
