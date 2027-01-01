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
const DATA = [{"s":"카카오","t":["지갑 속에 남는 행사, AI 에이전트와 만든 if(kakao)26 디지털카드","An Event That Stays in Your Wallet: The if(kakao)26 Digital Card Created with an AI Agent","財布に残るイベント、AIエージェントと作った「if(kakao)26」デジタルカード","留在錢包裡的活動：與 AI 代理共同打造的 if(kakao)26 數位卡片"],"l":"https://tech.kakao.com/posts/856","p":"2026-12-16T15:00:00.000Z","g":"kr","e":"Kakao","i":"kakao.webp"},{"s":"마켓컬리","t":["코드에서 화면 지도를 그리고, AI와 함께 회귀 테스트의 빈 곳을 채우다","Drawing a screen map in code and filling in the gaps in regression testing with AI","コードで画面マップを描き、AIと共に回帰テストの空白を埋める","透過程式碼繪製畫面地圖，並與 AI 攜手填補回歸測試的空白"],"l":"https://helloworld.kurly.com/blog/web-e2e-coverage-map/","p":"2026-11-08T15:00:00.000Z","g":"kr","e":"Kurly","i":"kurly.webp"},{"s":"OpenClaw","t":["다중 에이전트 성향의 랍스터, 제미나이와 ‘열린 관계’를 모색 중","Polyagentmorous Lobster Seeks Gemini for Open Relationship","多エージェント性のロブスター、オープンな関係を求めてジェミニにアプローチ","多伴侶龍蝦尋求與 Gemini 建立開放式關係"],"l":"https://openclaw.ai/blog/oc-google-ai-ultra/","p":"2026-12-10T00:00:00.000Z","g":"ai","c":"#cc3c3c","i":"openclaw.webp"},{"s":"당근마켓","t":["“But the Job Is Running Fine”: Rebuilding MySQL CDC at Karrot","“But the Job Is Running Fine”: Rebuilding MySQL CDC at Karrot","「でもジョブは問題なく動いている」：KarrotにおけるMySQL CDCの再構築","「但這項工作運作正常」：Karrot 重建 MySQL CDC"],"l":"https://medium.com/daangn/but-the-job-is-running-fine-rebuilding-mysql-cdc-at-karrot-9f75b8105a8c?source=rss----4505f82a2dbd---4","p":"2026-12-30T09:25:01.000Z","g":"kr","e":"Daangn","i":"daangn.webp"},{"s":"Suno","t":["Gabry Ponte가 이야기하는 기술, 리믹스의 힘, 그리고 Suno와의 협업","Gabry Ponte on technology, the power of the remix, and collaborating with Suno","ガブリ・ポンテが語るテクノロジー、リミックスの力、そしてSunoとのコラボレーション","Gabry Ponte 談科技、混搭的力量，以及與 Suno 的合作"],"l":"https://suno.com/blog/gabry-ponte-on-technology-and-the-power-of-the-remix","p":"2026-12-22T18:45:00.000Z","g":"ai","c":"#ff6a24","i":"suno.webp"},{"s":"Agoda","t":["파이프라인과 플레이북: AI를 활용한 제품 연구의 확장","Pipelines and playbooks: scaling product research with AI","パイプラインとプレイブック：AIを活用したプロダクトリサーチのスケールアップ","流程與操作手冊：運用人工智慧擴展產品研究規模"],"l":"https://medium.com/agoda-engineering/pipelines-and-playbooks-scaling-product-research-with-ai-69a63d0e4aaf?source=rss----9bca683764b5---4","p":"2026-12-17T00:40:28.000Z","g":"global","i":"agoda.webp"},{"s":"요기요","t":["AI 에이전트로 만든 인프라 요청 자동화","Automating Infrastructure Requests with AI Agents","AIエージェントによるインフラリクエストの自動化","透過 AI 代理程式實現的基礎設施請求自動化"],"l":"https://techblog.yogiyo.co.kr/ai-%EC%97%90%EC%9D%B4%EC%A0%84%ED%8A%B8%EB%A1%9C-%EB%A7%8C%EB%93%A0-%EC%9D%B8%ED%94%84%EB%9D%BC-%EC%9A%94%EC%B2%AD-%EC%9E%90%EB%8F%99%ED%99%94-74357d9b43ee?source=rss----c1b33ccbbc42---4","p":"2026-12-30T01:07:21.000Z","g":"kr","e":"Yogiyo","i":"yogiyo.webp"},{"s":"DeepMind","t":["제미나이를 위한 전용 암호 해독 방지 조치","Dedicated cryptanalysis safeguards for Gemini","Gemini向けの専用の暗号解読対策","專為 Gemini 設計的加密分析防護措施"],"l":"https://deepmind.google/blog/dedicated-cryptanalysis-safeguards-for-gemini/","p":"2026-12-27T14:50:31.000Z","g":"ai","c":"#4285f4","i":"deepmind.webp"},{"s":"Meta","t":["Astryx: 커뮤니티와 함께 디자인 시스템 구축하기","Astryx: Building a Design System With the Community","Astryx：コミュニティと共にデザインシステムを構築する","Astryx：與社群攜手建構設計系統"],"l":"https://engineering.fb.com/2026/12/28/open-source/astryx-building-a-design-system-with-the-community/","p":"2026-12-28T17:00:17.000Z","g":"global","i":"meta.webp"},{"s":"Hugging Face","t":["Agentic Resource Discovery 1.0 및 Banyan: 에이전트와 전 세계 오픈 데이터의 연결","Agentic Resource Discovery 1.0 and Banyan: Connecting Agents to the World's Open Data","Agentic Resource Discovery 1.0 と Banyan：エージェントと世界のオープンデータを結びつける","Agentic Resource Discovery 1.0 與 Banyan：將代理程式與全球開放資料連結起來"],"l":"https://huggingface.co/blog/agentic-resource-discovery","p":"2026-12-30T00:00:00.000Z","g":"global","i":"hugging-face.webp"},{"s":"Dropbox","t":["AI 도구의 파일 저장 방식 정립: Claude를 활용한 MCP 업로드 표준 구축","Shaping how AI tools save files: Building the MCP upload standard with Claude","AIツールによるファイル保存方法の構築：Claudeを用いたMCPアップロード規格の策定","塑造 AI 工具的檔案儲存方式：與 Claude 共同建立 MCP 上傳標準"],"l":"https://dropbox.tech/machine-learning/enabling-direct-saves-from-claude-to-dropbox-with-mcp","p":"2026-12-23T16:00:00.000Z","g":"global","i":"dropbox.webp"},{"s":"Stripe","t":["Stripe Vault를 사용하여 결제 인증 정보를 안전하게 보관하고 보호하세요","Store and protect payment credentials with Stripe Vault","Stripe Vault を使って決済認証情報を保存・保護する","使用 Stripe Vault 儲存並保護付款憑證"],"l":"https://stripe.com/blog/introducing-stripe-vault","p":"2026-12-18T00:00:00.000Z","g":"global","i":"stripe.webp"},{"s":"달파","t":["LLM은 자신이 알고 있는 내용을 무시할 수 있을까?","Can LLMs Ignore What They Know?","LLMは、自分が知っていることを無視できるのか？","大型語言模型（LLM）能否忽略它們已知的事物？"],"l":"https://dalpha.so/blog/can-llms-ignore-what-they-know","p":"2026-12-28T06:37:00.000Z","g":"ai","c":"#fc540c","e":"Dalpha","i":"dalpha.webp"},{"s":"Sansan","t":["디자인 효과를 고려한 샘플 크기에 대한 견적을 산정한다","Considering Sample Size Estimates in Light of Design Effects","デザイン効果を考慮したサンプルサイズの見積もりを考える","考量設計效果，思考樣本大小的估算"],"l":"https://buildersbox.corp-sansan.com/entry/2026/12/25/110000","p":"2026-12-25T02:00:00.000Z","g":"jp","i":"sansan.webp"},{"s":"에이블리","t":["에이블리의 사내 바이브코딩 플랫폼 : AI Builder 구축기","Ablee's In-House Vibe Coding Platform: The Story Behind the Development of AI Builder","エイブリーの社内Vibe Codingプラットフォーム：「AI Builder」の構築記","Ablee 的內部 Vibe Coding 平台：AI Builder 建置紀實"],"l":"https://ably-team.medium.com/%EC%97%90%EC%9D%B4%EB%B8%94%EB%A6%AC%EC%9D%98-%EC%82%AC%EB%82%B4-%EB%B0%94%EC%9D%B4%EB%B8%8C%EC%BD%94%EB%94%A9-%ED%94%8C%EB%9E%AB%ED%8F%BC-ai-builder-%EA%B5%AC%EC%B6%95%EA%B8%B0-d2a677c948fe?source=rss-9242a83527b7------2","p":"2026-12-23T09:37:35.000Z","g":"kr","e":"ABLY","i":"ably.webp"},{"s":"Money Forward","t":["후쿠오카 Tech LT 대연말 파티 2026 행사 후기","Fukuoka Tech LT Grand Year-End Party 2026 Event Report","福岡Tech LT大忘年会 2026 イベントレポート","福岡Tech LT 2026 大型年終派對 活動報導"],"l":"https://moneyforward-dev.jp/entry/2026/12/16/fukuoka-tech-lt-party-in-2026","p":"2026-12-16T06:00:00.000Z","g":"jp","i":"money-forward.webp"},{"s":"Cognition","t":["Devin에서 Claude Opus 5.6 및 Claude Sonnet 5.6 이용 가능","Claude Opus 5.6 and Claude Sonnet 5.6 are now available in Devin","Devinにて、Claude Opus 5.6およびClaude Sonnet 5.6が利用可能になりました","Claude Opus 5.6 和 Claude Sonnet 5.6 現已於 Devin 平台推出"],"l":"https://devin.ai/blog/claude-opus-5-6-sonnet-5-6","p":"2026-12-21T18:00:00.000Z","g":"ai","i":"cognition.webp"},{"s":"Shopify","t":["블랙 프라이데이까지 90일: Rust로 Shopify 스토어프론트 렌더러 재구현하기","90 days to Black Friday: Rewriting Shopify’s Storefront Renderer in Rust","ブラックフライデーまであと90日：ShopifyのストアフロントレンダラーをRustで書き直す","距離黑色星期五還有 90 天：使用 Rust 重寫 Shopify 的商店前端渲染器"],"l":"https://shopify.engineering/rust","p":"2026-12-08T13:57:57.000Z","g":"global","i":"shopify.webp"},{"s":"Amp","t":["아, 파일들.","Ah, Files.","ああ、ファイルね。","啊，檔案。"],"l":"https://ampcode.com/news/one-file-at-a-time","p":"2026-12-28T00:00:00.000Z","g":"ai","c":"#3f8f6b","i":"amp.webp"},{"s":"여기어때","t":["캐릭터를 만들다가 우주까지 만들었습니다","I was creating a character, and ended up creating the entire universe.","キャラクターを作っていたら、つい宇宙まで作ってしまった","原本只是想創作一個角色，結果竟然連整個宇宙都造出來了"],"l":"https://techblog.gccompany.co.kr/%EC%BA%90%EB%A6%AD%ED%84%B0%EB%A5%BC-%EB%A7%8C%EB%93%A4%EB%8B%A4%EA%B0%80-%EC%9A%B0%EC%A3%BC%EA%B9%8C%EC%A7%80-%EB%A7%8C%EB%93%A4%EC%97%88%EC%8A%B5%EB%8B%88%EB%8B%A4-912617369c0d?source=rss----18356045d353---4","p":"2026-12-31T01:07:51.000Z","g":"kr","e":"GC Company","i":"gc-company.webp"},{"s":"NHN","t":["나는 하네스 깎는 노인이 되었다 시리즈 2: 안녕, 실버불릿","I've Become an Old Man Who Trims Harnesses, Series 2: Hello, Silver Bullet","『私はハーネスを削る老人になった』シリーズ第2弾：こんにちは、シルバー・バレット","《我成了修製馬具的老人》系列第二部：你好，銀彈"],"l":"https://meetup.nhncloud.com/posts/426","p":"2026-10-20T06:02:08.000Z","g":"kr","i":"nhn.webp"},{"s":"버즈빌","t":["AI와 함께 일한 1년, 저희 팀은 어떻게 달라졌을까요?","One Year of Working with AI: How Has Our Team Changed?","AIと共にした1年、私たちのチームはどのように変わったのでしょうか？","與 AI 共事的一年，我們的團隊有了哪些變化呢？"],"l":"https://tech.buzzvil.com/blog/frontier-growth-ai-2026","p":"2026-12-28T01:00:00.000Z","g":"kr","e":"Buzzvil","i":"buzzvil.webp"},{"s":"스캐터랩","t":["조금은 다를 수도 있는 플러그인 개발 이야기","A Story About Plugin Development—It Might Be a Little Different","少し異なるかもしれないプラグイン開発の話","關於外掛開發的點點不同之處"],"l":"https://blog.scatterlab.co.kr/plugin-451595","p":"2026-12-23T02:30:00.000Z","g":"kr","e":"ScatterLab","i":"scatterlab.webp"},{"s":"freee","t":["freee의 AI 플랫폼, 지난 1년을 돌아보며","Looking Back on the Past Year for freee’s AI Platform","freee の AIプラットフォーム、この1年を振り返る","回顧 freee AI 平台過去這一年"],"l":"https://developers.freee.co.jp/entry/freee-ai-platform-2026","p":"2026-12-25T00:00:00.000Z","g":"jp","i":"freee.webp"},{"s":"Netflix","t":["9시간에서 1시간으로: 넷플릭스가 자사 콘텐츠 카탈로그에 머신러닝을 적용하는 방식을 재고하다","From Nine Hours to One: Rethinking How Netflix Runs Machine Learning on its Catalog","「9時間から1時間へ：Netflixが自社カタログで機械学習を運用する方法を再考する」","從九小時到一小時：重新思考 Netflix 如何在其片庫中運用機器學習"],"l":"https://netflixtechblog.com/from-nine-hours-to-one-rethinking-how-netflix-runs-machine-learning-on-its-catalog-3c697eeed4e4?source=rss----2615bd06b42e---4","p":"2026-12-28T16:47:45.000Z","g":"global","i":"netflix.webp"},{"s":"Claude","t":["Claude 3D Builds로 아이디어를 실물 대상으로 구현","Turn ideas into physical objects with Claude 3D Builds","Claude 3D Buildsでアイデアを実物に変えよう","透過 Claude 3D Builds 將構想化為實體物件"],"l":"https://claude.com/resources/articles/claude-3d-builds","p":"2026-12-21T19:34:45.000Z","g":"ai","c":"#d97757","i":"claude.webp"},{"s":"Lovable","t":["모든 Lovable 미리보기 콘텐츠는 이제 OJ에서 실행됩니다.","Every Lovable preview now runs on OJ","Lovableのプレビュー記事はすべてOJで公開されるようになりました","所有 Lovable 預覽版現已於 OJ 上運行"],"l":"https://lovable.dev/blog/every-preview-runs-on-oj","p":"2026-12-22T12:00:00.000Z","g":"ai","c":"#f0509a","i":"lovable.webp"},{"s":"원티드랩","t":["AI가 원티드에 정문으로 들어오게 하기","Getting AI to Enter Wanted Through the Main Gate","AIをWantedの正面玄関から入らせる","讓 AI 從正門進入 Wanted"],"l":"https://medium.com/wantedjobs/ai%EA%B0%80-%EC%9B%90%ED%8B%B0%EB%93%9C%EC%97%90-%EC%A0%95%EB%AC%B8%EC%9C%BC%EB%A1%9C-%EB%93%A4%EC%96%B4%EC%98%A4%EA%B2%8C-%ED%95%98%EA%B8%B0-ffde692a72df?source=rss----fb47eceee74c---4","p":"2026-12-30T02:33:32.000Z","g":"kr","e":"Wanted","i":"wanted.webp"},{"s":"ZOZO","t":["Jetpack Compose 전환 기간 중 조회수 측정 인프라 설계","Designing a Viewable Impression Measurement Infrastructure During the Jetpack Compose Transition Period","Jetpack Compose移行期におけるViewable Impression計測基盤の設計","Jetpack Compose 過渡期中「可見曝光」測量基礎架構的設計"],"l":"https://techblog.zozo.com/entry/compose-viewable-impression","p":"2026-12-29T02:00:00.000Z","g":"jp","i":"zozo.webp"},{"s":"Spotify","t":["9월 29일 서비스 중단 사고 보고서: 우리가 얻은 교훈","September 29 Outage Incident Report: What we learnt","9月29日のサービス停止事象報告：得られた教訓","9月29日服務中斷事件報告：我們從中獲得的啟示"],"l":"https://engineering.atspotify.com/2026/11/september-29-outage-incident-report-what-we-learnt/","p":"2026-11-27T14:00:11.000Z","g":"global","i":"spotify.webp"},{"s":"Doctolib","t":["바늘 찾기: Doctolib의 170개 이상의 팀이 관측 가능성을 어떻게 주도하고 있는지","Finding the needle: how 170+ teams at Doctolib own their observability","「針を見つける」――Doctolibの170以上のチームが、どのようにオブザーバビリティを主体的に推進しているか","尋找那根針：Doctolib 旗下 170 多個團隊如何自主管理可觀測性"],"l":"https://medium.com/doctolib/finding-the-needle-how-170-teams-at-doctolib-own-their-observability-34e100461be2?source=rss----2466c2b80862---4","p":"2026-11-24T13:31:06.000Z","g":"global","i":"doctolib.webp"},{"s":"우아한형제들","t":["지우지 않고 버리기: DocumentDB 롤링 컬렉션 적용기","Deleting Without Deleting: Implementing Rolling Collections in DocumentDB","削除せずに破棄する：DocumentDBのローリングコレクション導入記","不刪除直接丟棄：DocumentDB 滾動集合應用實錄"],"l":"https://techblog.woowahan.com/29127/","p":"2026-12-22T08:24:25.000Z","g":"kr","e":"Woowahan","i":"woowahan.webp"},{"s":"Mercari","t":["“Merpay Tech Talk ~AI를 통해 QA는 어떻게 진화할까? 메르카리 그룹의 AI × QA 실천~”을 개최했습니다! #merpay_techtalk","We hosted “Merpay Tech Talk: How Will QA Evolve with AI? The Mercari Group’s AI × QA Practices”! #merpay_techtalk","「Merpay Tech Talk 〜QAはAIでどう進化する？メルカリグループのAI × QA実践〜」を開催しました！ #merpay_techtalk","我們舉辦了「Merpay Tech Talk ～AI 將如何推動 QA 的進化？Mercari 集團的 AI × QA 實務～」！ #merpay_techtalk"],"l":"https://engineering.mercari.com/blog/entry/20261118-mptechtalk_report/","p":"2026-11-19T10:00:49.000Z","g":"jp","i":"mercari.webp"},{"s":"인프런","t":["운영 DB master 권한을 회수하기까지","Until the master privileges for the production database were revoked","運用DBのマスター権限を回収するまでの経緯","直到收回運作資料庫的主管理權為止"],"l":"https://tech.inflab.com/20261128-db-schema-auto-migration/","p":"2026-12-08T10:00:00.000Z","g":"kr","e":"Inflearn","i":"inflearn.webp"},{"s":"Warp","t":["소프트웨어 팩토리를 코드로 정의하는 방법","How to define software factories as code","ソフトウェアファクトリーを「コード」として定義する方法","如何將軟體工廠定義為程式碼"],"l":"https://www.warp.dev/blog/software-factory-as-code","p":"2026-12-30T23:00:00.000Z","g":"ai","i":"warp.webp"},{"s":"Razorpay","t":["스스로 학습하는 AI 코드 검토 도구: 30일간의 업데이트","The AI code reviewer that teaches itself: a 30-day update","自ら学習するAIコードレビューツール：30日間の最新情報","能自我學習的 AI 程式碼審查工具：30 天更新報告"],"l":"https://engineering.razorpay.com/the-ai-code-reviewer-that-teaches-itself-a-30-day-update-0c2d31d1be6e?source=rss----6407ad2e59af---4","p":"2026-12-14T14:55:08.000Z","g":"global","i":"razorpay.webp"},{"s":"Etsy","t":["우리가 할 수 있는 일: AI 시대의 지속가능성","That Which We CAN Do: Sustainability in a World of AI","私たちに「できる」こと：AIが普及する世界における持続可能性","我們所能做的事：人工智慧時代的永續發展"],"l":"https://www.etsy.com/codeascraft/that-which-we-can-do-sustainability-in-a-world-of-ai?utm_source=OpenGraph&utm_medium=PageTools&utm_campaign=Share","p":"2026-09-29T13:25:10.000Z","g":"global","i":"etsy.webp"},{"s":"마이리얼트립","t":["더 좋은 여행 경험을 위한 기준: 마이리얼트립 우수판매자 프로그램","Setting the Standard for a Better Travel Experience: MyRealTrip's Top Seller Program","より充実した旅行体験のための基準：MyRealTrip 優秀販売者プログラム","打造更優質旅遊體驗的標準：MyRealTrip 優秀賣家計畫"],"l":"https://blog.myrealtrip.com/myrealtrip-partner-program/","p":"2026-12-16T06:06:35.000Z","g":"kr","e":"MyRealTrip","i":"myrealtrip.webp"},{"s":"데보션","t":["꿈꾸던 AI가 되었어요 - Anthropic 꿈꾸기(dreaming) 글을 우리 개발 환경에 적용하기","It's Become the AI I've Always Dreamed Of - Applying Anthropic's \"Dreaming\" Feature to Our Development Environment","夢に描いていたAIが実現しました - Anthropicの「dreaming」を当社の開発環境に適用する","夢想中的 AI 終於實現了——將 Anthropic 的「做夢」（dreaming）技術應用於我們的開發環境"],"l":"http://devocean.sk.com/blog/techBoardDetail.do?id=168600&boardType=techBlog&isShared=Y","p":"2026-11-09T18:49:01.000Z","g":"kr","e":"DEVOCEAN","i":"devocean.webp"},{"s":"Grab","t":["잘못된 구성 변경으로 인한 영향 범위 축소: Grab의 카나리아 배포 구축 사례","Shrinking the blast radius of bad config changes: How Grab built canary rollouts","不適切な設定変更による影響範囲を最小限に抑える：Grabがカナリア展開を構築した方法","縮小錯誤配置變更的影響範圍：Grab 如何建構「金絲雀」部署機制"],"l":"https://engineering.grab.com/canary-rollout","p":"2026-12-23T00:00:00.000Z","g":"global","i":"grab.webp"},{"s":"LINE","t":["Medallion 아키텍처로 QA 데이터 파이프라인 만들기: 알림과 대시보드로 살펴보는 데이터 재사용","Building a QA Data Pipeline with the Medallion Architecture: Exploring Data Reuse Through Alerts and Dashboards","MedallionアーキテクチャによるQAデータパイプラインの構築：通知とダッシュボードから見るデータの再利用","使用 Medallion 架構建立 QA 資料管線：透過通知與儀表板探索資料再利用"],"l":"https://techblog.lycorp.co.jp/ko/medallion-qa-test-data","p":"2026-12-30T02:00:00.000Z","g":"kr","i":"line.webp"},{"s":"무신사","t":["행동만 알던 공간이 처음 보는 검색어를 읽기까지","From a space that only recognized actions to one that can now read search terms it’s never seen before","行動しか知らなかった空間が、初めて目にする検索語を読み取るまで","從只認識動作的空間，到能讀出從未見過的搜尋詞"],"l":"https://techblog.musinsa.com/%ED%96%89%EB%8F%99%EB%A7%8C-%EC%95%8C%EB%8D%98-%EA%B3%B5%EA%B0%84%EC%9D%B4-%EC%B2%98%EC%9D%8C-%EB%B3%B4%EB%8A%94-%EA%B2%80%EC%83%89%EC%96%B4%EB%A5%BC-%EC%9D%BD%EA%B8%B0%EA%B9%8C%EC%A7%80-dd34de5abd86?source=rss----f107b03c406e---4","p":"2026-12-28T22:01:01.000Z","g":"kr","e":"MUSINSA","i":"musinsa.webp"},{"s":"Conductor","t":["Conductor 0.107.1: Claude Opus 5.6 및 Sonnet 5.6","Conductor 0.107.1: Claude Opus 5.6 and Sonnet 5.6","Conductor 0.107.1：Claude Opus 5.6 および Sonnet 5.6","Conductor 0.107.1：Claude Opus 5.6 與 Sonnet 5.6"],"l":"https://www.conductor.build/changelog/0.107.1-claude-opus-5-6-and-sonnet-5-6","p":"2026-12-21T00:00:00.000Z","g":"ai","i":"conductor.webp"},{"s":"Factory","t":["팩토리의 자체 개선형 GTM 엔진 내부 살펴보기","Inside Factory’s self-improving GTM engine","Factoryの自己改善型GTMエンジンの内部","深入解析 Factory 的自我優化 GTM 引擎"],"l":"https://factory.com/news/self-improving-gtm-engine","p":"2026-12-29T00:00:00.000Z","g":"ai","i":"factory.webp"},{"s":"데브시스터즈","t":["쿼리가 아니라 정의를 고치기로 했습니다: Databricks Metric View 도입기","We Decided to Revise the Definition, Not the Query: Introducing Databricks Metric View","クエリではなく定義を修正することにしました：Databricks Metric Viewの導入記","我們決定修改定義，而非查詢：Databricks Metric View 導入紀實"],"l":"https://tech.devsisters.com/posts/metric-view","p":"2026-09-18T00:00:00.000Z","g":"kr","e":"Devsisters","i":"devsisters.webp"},{"s":"Cybozu","t":["사이보즈 2026년 여름 인턴십 QA(품질 보증) 과정 개최 후기 및 겨울 인턴십 개최 안내","Cybozu Summer Internship 2026: QA (Quality Assurance) Track Event Report & Announcement of the Winter Internship","サイボウズ サマーインターン2026 QA(品質保証)コース 開催レポート ＆ 冬インターン開催のお知らせ","Cybozu 2026年夏季實習計畫 QA（品質保證）課程 活動報告 暨 冬季實習計畫公告"],"l":"https://blog.cybozu.io/entry/2026/12/24/090000","p":"2026-12-24T00:00:00.000Z","g":"jp","i":"cybozu.webp"},{"s":"네이버 D2","t":["AI 에이전트와 함께 한 2026년, D2 연말결산","2026 with AI Agents: D2 Year-End Review","AIエージェントと共に迎えた2026年、D2の年末総括","與 AI 代理共度的 2026 年，D2 年終總結"],"l":"https://d2.naver.com/news/8635019","p":"2026-12-24T04:25:33.000Z","g":"kr","e":"NAVER D2","i":"naver-d2.webp"},{"s":"GMO Pepabo","t":["라지 테스트를 미디엄까지 어느 정도까지 낮출 수 있을까","How much can the Large test be scaled down to Medium?","ラージテストはどこまでミディアムに落とせるか","大型測試能將難度降低到中級的什麼程度？"],"l":"https://tech.pepabo.com/2026/10/16/large-test-placement/","p":"2026-10-15T15:00:00.000Z","g":"jp","i":"gmo-pepabo.webp"},{"s":"하이퍼커넥트","t":["PRD와 Figma 없이 LLM에게 앱 스펙을 가르치는 법","How to Teach an LLM App Specifications Without PRD or Figma","PRDやFigmaを使わずにLLMにアプリの仕様を教える方法","如何在不使用 PRD 和 Figma 的情況下，教導大型語言模型（LLM）應用程式規格"],"l":"https://hyperconnect.github.io/2026/12/22/teaching-app-spec-to-llm-without-figma-and-prd.html","p":"2026-12-22T00:00:00.000Z","g":"kr","e":"Hyperconnect","i":"hyperconnect.webp"},{"s":"Cloudflare","t":["프리필-디코딩을 넘어: TEPD 분해를 활용한 오픈 가중치 다모달 대규모 언어 모델(LLM)의 확장","Beyond prefill-decode: scaling open-weight multimodal LLMs with TEPD disaggregation","プリフィル・デコードを超えて：TEPD分解を用いたオープンウェイト型マルチモーダルLLMのスケーリング","超越預填充解碼：運用 TEPD 解聚技術擴展開放權重多模態大型語言模型"],"l":"https://blog.cloudflare.com/tepd-disaggregation/","p":"2026-12-23T20:11:04.000Z","g":"global","i":"cloudflare.webp"},{"s":"토스","t":["페이퍼 제로 #6: 서류를 읽고 옮겨 적는 OCR","Paper Zero #6: OCR for Reading and Transcribing Documents","ペーパーゼロ #6：文書を読み取り、書き写すOCR","Paper Zero #6：閱讀並轉錄文件的 OCR"],"l":"https://toss.tech/article/paper-zero-6","p":"2026-12-28T05:32:00.000Z","g":"kr","e":"Toss","i":"toss.webp"},{"s":"Canva","t":["프로덕션 환경에서 다모달 대규모 언어 모델(LLM)의 훈련 및 운영","Training and Serving Multimodal LLMs in Production","本番環境におけるマルチモーダルLLMのトレーニングと運用","在生產環境中訓練與部署多模態大型語言模型"],"l":"https://www.canva.dev/blog/engineering/local-jev-multimodal-llms-in-production/","p":"2026-11-30T03:00:00.000Z","g":"global","i":"canva.webp"},{"s":"ElevenLabs","t":["ElevenAgents에서 AI 에이전트가 인간에게 업무를 인계하는 방식","How AI agent handoff to human works in ElevenAgents","ElevenAgentsにおけるAIエージェントから人間への引き継ぎの仕組み","ElevenAgents 中 AI 代理與人類之間的交接機制如何運作"],"l":"https://elevenlabs.io/blog/ai-human-handoff","p":"2026-12-28T12:00:00.000Z","g":"ai","i":"elevenlabs.webp"},{"s":"Cursor","t":["어디서 일하든 만나는 멀티플레이어 에이전트","Multiplayer Agents Everywhere you Work","仕事をするあらゆる場面で活躍するマルチプレイヤーエージェント","無論您在哪裡工作，處處皆有多人協作式代理"],"l":"https://cursor.com/changelog/multiplayer-slack","p":"2026-12-07T00:00:00.000Z","g":"ai","i":"cursor.webp"},{"s":"래블업","t":["MLxcel 0.8 \"Eyes Wide Open\" – AMD Strix Halo에 주목","MLxcel 0.8 \"Eyes Wide Open\" – Eyes on AMD Strix Halo","MLxcel 0.8「Eyes Wide Open」– AMD Strix Haloに注目","MLxcel 0.8「Eyes Wide Open」——聚焦 AMD Strix Halo"],"l":"https://www.backend.ai/blog/releases/2026-11-mlxcel-version-0.8-released","p":"2026-11-06T00:00:00.000Z","g":"ai","c":"#fc9c0c","e":"Lablup","i":"lablup.webp"},{"s":"GitHub","t":["코딩 도구, 자동화, 그리고 Git의 내부 구조: 2026년 인기 블로그 게시물","Coding agents, automation, and Git under the hood: Top blog posts of 2026","コーディングツール、自動化、そしてGitの仕組み：2026年の人気ブログ記事トップ","程式設計工具、自動化與 Git 的幕後運作：2026 年最受歡迎的部落格文章"],"l":"https://blog.github.com/ai-and-ml/generative-ai/coding-agents-automation-and-git-under-the-hood-top-blog-posts-of-2026/","p":"2026-12-30T16:00:00.000Z","g":"global","i":"github.svg"},{"s":"쏘카","t":["레거시 API 마이그레이션, 실제 트래픽으로 검증하기","Legacy API Migration: Validating with Live Traffic","レガシーAPIの移行、実際のトラフィックで検証する","舊版 API 遷移：透過實際流量進行驗證"],"l":"https://tech.socar.kr/dev/2026/12/28/shadow-comparison-sidecar","p":"2026-12-27T15:00:00.000Z","g":"kr","e":"SOCAR","i":"socar.webp"},{"s":"Airbnb","t":["대규모 텍스트 비식별화: 에어비앤비가 AI 훈련 과정에서 개인 데이터를 보호하는 방법","De-identifying text at scale: How Airbnb protects personal data in AI training","大規模なテキストの匿名化：AirbnbがAIトレーニングにおいて個人データをどのように保護しているか","大規模進行文本去識別化：Airbnb 如何在 AI 訓練中保護個人資料"],"l":"https://medium.com/airbnb-engineering/de-identifying-text-at-scale-how-airbnb-protects-personal-data-in-ai-training-32f3ff8ff7d0?source=rss----53c7c27702d5---4","p":"2026-11-17T18:01:03.000Z","g":"global","i":"airbnb.webp"},{"s":"올리브영","t":["트랜잭션 없는 OpenSearch, 동시 갱신을 어떻게 막을까","OpenSearch Without Transactions: How to Prevent Concurrent Updates","トランザクションのないOpenSearch、同時更新をどのように防ぐか","無交易式的 OpenSearch，該如何防止並發更新？"],"l":"https://oliveyoung.tech/2026-12-31/opensearch-concurrent-update-kafka-key/","p":"2026-12-31T00:00:00.000Z","g":"kr","e":"Olive Young","i":"olive-young.webp"},{"s":"왓챠","t":["왓챠가 사용자의 취향에 다가가는 방법 (feat. CIKM)","How Watcha Tailors Content to Users' Tastes (feat. CIKM)","Watchaがユーザーの好みに寄り添う方法（feat. CIKM）","Watchee 如何貼近用戶的喜好（feat. CIKM）"],"l":"https://medium.com/watcha/%EC%99%93%EC%B1%A0%EA%B0%80-%EC%82%AC%EC%9A%A9%EC%9E%90%EC%9D%98-%EC%B7%A8%ED%96%A5%EC%97%90-%EB%8B%A4%EA%B0%80%EA%B0%80%EB%8A%94-%EB%B0%A9%EB%B2%95-feat-cikm-ba3ce5c7d787?source=rss----bd1678892a27---4","p":"2026-11-09T06:20:25.000Z","g":"kr","e":"WATCHA","i":"watcha.webp"},{"s":"pixiv","t":["각자의 ‘좋아함’에서 비롯된 유대감과 선순환: 픽시브 컬처 인터뷰 [후편]","Connections and a Virtuous Cycle Born from Everyone’s “Likes”: Pixiv Culture Interview [Part 2]","それぞれの“好き”から生まれるつながりと好循環 ピクシブカルチャーインタビュー【後編】","源自每個人「喜歡」所產生的連結與良性循環 — Pixiv Culture 專訪【下篇】"],"l":"https://inside.pixiv.blog/2026/12/24/160000?utm_source=feed","p":"2026-12-24T07:00:00.000Z","g":"jp","i":"pixiv.webp"},{"s":"LY Corporation","t":["정답은 1년 후에! 프론트엔드 컨퍼런스 도쿄 2026 참가 및 후원 리포트","The Answer Will Be Revealed in a Year! Frontend Conference Tokyo 2026: Participation and Sponsorship Report","正解は1年後に！フロントエンドカンファレンス東京2026 参加・協賛レポート","答案將於一年後揭曉！Frontend Conference Tokyo 2026 參與與贊助報告"],"l":"https://techblog.lycorp.co.jp/ja/20261223d","p":"2026-12-23T02:40:00.000Z","g":"jp","i":"ly-corporation.webp"},{"s":"OpenAI","t":["세상에 생명을 불어넣기","Animating worlds","世界を生き生きと表現する","賦予世界生命"],"l":"https://openai.com/index/animating-worlds","p":"2026-12-23T00:00:00.000Z","g":"ai","i":"openai.webp"},{"s":"OpenCode","t":["Code Mode에서 OpenCode를 호출","Call OpenCode from Code Mode","Code ModeからOpenCodeを呼び出す","從 Code Mode 呼叫 OpenCode"],"l":"https://opencode.ai/changelog/v2.7.0","p":"2026-12-29T12:00:00.000Z","g":"ai","i":"opencode.webp"},{"s":"CodeRabbit","t":["아무도 코드를 읽지 않는다면, 굳이 풀 리퀘스트를 할 필요가 있을까요?","If nobody reads the code, why bother with pull requests?","誰もコードを読まないのなら、なぜプルリクエストをする必要があるのでしょうか？","如果沒人閱讀程式碼，何必費心提交拉取請求呢？"],"l":"https://coderabbit.ai/blog/if-nobody-reads-the-code-why-bother-with-pull-requests","p":"2026-12-29T12:00:00.000Z","g":"ai","c":"#ff570a","i":"coderabbit.webp"},{"s":"Mistral","t":["Mistral Discovery: 과학자들의 손에 맡겨진 최첨단 AI","Mistral Discovery: Frontier AI in the hands of scientists","Mistral Discovery：科学者の手に委ねられたフロンティアAI","Mistral Discovery：讓科學家掌握前沿人工智慧"],"l":"https://mistral.ai/news/mistral-discovery/","p":"2026-12-22T12:00:42.000Z","g":"ai","c":"#fa520f","i":"mistral.webp"},{"s":"DeNA","t":["Aurora Global Database를 업그레이드할 때 고려한 사항과 얻은 통찰 [DeNA 인프라 SRE]","Considerations and Insights Gained During the Upgrade of the Aurora Global Database [DeNA Infrastructure SRE]","Aurora Global Database をアップグレードする際に検討したことと得られた知見 [DeNA インフラ SRE]","升級 Aurora Global Database 時所考量的事項與獲得的見解 [DeNA 基礎架構 SRE]"],"l":"https://engineering.dena.com/blog/2026/12/aurora-global-db-upgrade/","p":"2026-12-24T15:00:00.000Z","g":"jp","i":"dena.webp"},{"s":"CyberAgent","t":["MCP 인증 서버를 직접 구현하며 배운 OAuth 2.1","What I Learned by Implementing an MCP Authorization Server on My Own: OAuth 2.1","MCPの認可サーバーを自前で実装して学んだ OAuth 2.1","透過自行實作 MCP 授權伺服器所學到的 OAuth 2.1"],"l":"https://developers.cyberagent.co.jp/blog/archives/67779/","p":"2026-12-25T01:00:44.000Z","g":"jp","i":"cyberagent.webp"},{"s":"Raycast","t":["Raycast Agents 소개","Introducing Raycast Agents","Raycast Agentsのご紹介","介紹 Raycast Agents"],"l":"https://www.raycast.com/blog/introducing-raycast-agents","p":"2026-12-17T00:00:00.000Z","g":"ai","c":"#ff6363","i":"raycast.webp"},{"s":"리벨리온","t":["모든 숫자 형식마다 별도의 실리콘 칩이 필요한가?","Does Every Number Format Need Its Own Silicon?","すべての数値形式に専用のシリコンが必要なのか？","每種數字格式都需要專屬的「矽晶片」嗎？"],"l":"https://rebellions.ai/does-every-number-format-need-its-own-silicon/","p":"2026-12-18T00:34:22.000Z","g":"ai","c":"#3fcf4a","e":"Rebellions","i":"rebellions.webp"},{"s":"Zalando","t":["쿠버네티스에서 하루 10억 건의 이벤트를 처리하는 선언형 이벤트 스트리밍","Declarative Event Streaming on Kubernetes at a Billion Events a Day","Kubernetes における宣言型イベントストリーミング：1日あたり10億件のイベント","在 Kubernetes 上實現每日處理十億筆事件的宣告式事件串流"],"l":"https://engineering.zalando.com/posts/2026/12/fabric-event-streams.html","p":"2026-12-01T23:00:00.000Z","g":"global"}], DOCK = [{"n": "GitHub", "i": "github.svg"}, {"n": "Gmail", "i": "gmail.webp"}, {"n": "Notion", "i": "notion.webp"}, {"n": "YouTube", "i": "youtube.webp"}, {"n": "Figma", "i": "figma.webp"}, {"n": "Linear", "i": "linear.webp"}];
for (const d of [...DATA, ...DOCK]) if (d.i) d.i = new URL("icons/" + d.i, document.currentScript.src).href;
{
const $ = (s) => document.querySelector(s), root = document.documentElement;
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const C5 = ["#51c15c", "#eebc45", "#467ef3", "#e2811e", "#a051ff"];
const esc = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const L = ["ko", "en", "ja", "zh"], T = {"h1":["개발 블로그와 AI 소식을 새 탭에서","Dev blogs and AI news, in your new tab","開発ブログとAIニュースを、新しいタブで","開發部落格與 AI 消息，盡在新分頁"],"one":["71곳을 탭 하나로","71 sources. One tab.","71の発信元を、ひとつのタブに","71 個來源，一個分頁"],"feat":["기능","Features","機能","功能"],"f1":["AI 팀 소식","AI team news","AIチームの最新情報","AI 團隊動態"],"f2":["테마","Themes","テーマ","主題"],"f3":["보고 싶은 기업만, 원하는 순서로","Your companies, your order","見たい企業を、好きな順に","想看的公司，自訂順序"],"f4":["해외 블로그","Blogs abroad","海外ブログ","海外部落格"],"f5":["북마크","Bookmarks","ブックマーク","書籤"],"f6":["새 글 모아보기","Latest posts","新着まとめ","最新文章"],"f7":["제목 번역","Translated titles","タイトル翻訳","標題翻譯"],"f8":["바로가기 독","Shortcut dock","ショートカットドック","捷徑 Dock"],"gl":["글로벌","Global","グローバル","全球"],"jp":["일본","Japan","日本","日本"],"get":["무료, 가입 없이","Free. No sign-up.","無料、登録なし","免費，免註冊"],"store":["Chrome 웹 스토어","Chrome Web Store","Chrome ウェブストア","Chrome 線上應用程式商店"],"next":["다음 소식","Next headline","次のニュース","下一則"],"go":["Chrome에 추가","Add to Chrome","Chromeに追加","加到 Chrome"],"priv":["개인정보처리방침","Privacy","プライバシーポリシー","隱私權政策"],"down":["아래로","Scroll down","下へ","往下"],"aff":["Tech Tab은 소개된 회사들과 제휴 관계가 아닙니다. 로고와 상표는 각 회사의 것입니다.","Tech Tab is not affiliated with the companies shown. Logos and trademarks belong to their owners.","Tech Tabは掲載企業と提携関係にありません。ロゴと商標は各社に帰属します。","Tech Tab 與所列公司並無合作關係。標誌與商標屬於各公司所有。"],"title":["개발 블로그 모음 크롬 새 탭 확장 | Tech Tab","Engineering Blogs in Your Chrome New Tab | Tech Tab","技術ブログをまとめて読めるChrome新しいタブ拡張 | Tech Tab","技術部落格彙整 Chrome 新分頁擴充功能 | Tech Tab"],"light":["라이트","Light","ライト","淺色"],"dark":["다크","Dark","ダーク","深色"],"matrix":["매트릭스","Matrix","マトリックス","駭客任務"],"q0":["Tech Tab은 뭔가요?","What is Tech Tab?","Tech Tabとは何ですか？","Tech Tab 是什麼？"],"a0":["기술 블로그 51곳과 AI 팀 20곳의 새 글을 크롬 새 탭에 모아 보여주는 무료 확장 프로그램이에요.","A free Chrome extension that shows new posts from 51 engineering blogs and 20 AI teams on your new-tab page.","技術ブログ51件とAIチーム20組の新着記事を、Chromeの新しいタブにまとめて表示する無料の拡張機能です。","這是一款免費的 Chrome 擴充功能，在新分頁集中顯示 51 個技術部落格與 20 個 AI 團隊的最新文章。"],"q1":["어떤 블로그를 볼 수 있나요?","Which blogs does it cover?","どのブログを読めますか？","可以看到哪些部落格？"],"a1":["국내 23곳, 글로벌 17곳, 일본 11곳의 기술 블로그와 AI 팀 20곳의 소식을 매시간 모아요.","23 Korean, 17 global, and 11 Japanese engineering blogs, plus news from 20 AI teams, collected every hour.","韓国23件、グローバル17件、日本11件の技術ブログと、AIチーム20組の記事を1時間ごとに集めています。","每小時收集韓國 23 個、全球 17 個、日本 11 個技術部落格，以及 20 個 AI 團隊的文章。"],"q2":["영어나 일본어 글도 한국어로 보이나요?","Can I read Korean and Japanese posts in English?","英語や韓国語の記事も日本語で表示されますか？","英文、日文或韓文文章會顯示中文嗎？"],"a2":["글 제목은 한국어로 자동 번역돼요. 누르면 원문으로 이동해요.","Post titles are machine-translated into English. Clicking one opens the original post.","記事のタイトルは日本語に自動翻訳されます。クリックすると原文が開きます。","文章標題會自動翻譯成繁體中文，點選後會開啟原文。"],"q3":["가입해야 하나요?","Do I need an account?","登録は必要ですか？","需要註冊嗎？"],"a3":["아니요. 설정과 북마크는 내 브라우저에만 저장돼요.","No. Your settings and bookmarks are stored only in your browser.","いいえ。設定とブックマークはお使いのブラウザにのみ保存されます。","不需要。設定與書籤只會儲存在你的瀏覽器中。"]};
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
