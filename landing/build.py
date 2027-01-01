"""소개 페이지 만들기: python3 landing/build.py

docs/의 언어별 index.html과 docs/landing/app.js를 새로 씀. style.css, 글꼴, 아이콘은 docs/landing/에서 직접 고침."""
import json, re
from html import escape
from pathlib import Path

HERE = Path(__file__).parent
OUT = HERE.parent / "docs"
LANGS = [("ko", "ko", "", "한국어"), ("en", "en", "en/", "English"), ("ja", "ja", "ja/", "日本語"), ("zh", "zh-Hant", "zh/", "繁體中文")]
HUE = ["#51c15c", "#eebc45", "#467ef3", "#e2811e", "#a051ff"]
T = json.loads((HERE / "text.json").read_text())
DATA = json.loads((HERE / "sources.json").read_text())
faq = json.loads((HERE / "faq.json").read_text()) if (HERE / "faq.json").exists() else {}
heads = []
for i, (key, *_) in enumerate(LANGS):
    f = HERE / "head" / f"{key}.html"
    heads.append(f.read_text().strip() if f.exists() else f"<title>{escape(T['title'][i])}</title>")
    T["title"][i] = re.search(r"<title>(.*?)</title>", heads[i])[1].replace("&amp;", "&")
for n in range(len(faq.get("ko", []))):
    for k in "qa":
        T[f"{k}{n}"] = [faq[key][n][k] for key, *_ in LANGS]
assert len(DATA) == 71 and all(len(v) == 4 and all(v) for v in T.values())
assert all(re.match(r"https?://", d["l"]) for d in DATA)

page = (HERE / "page.html").read_text()
for i, (key, tag, path, _) in enumerate(LANGS):
    base = "../" if path else "./"
    name = lambda d: escape(d.get("e", d["s"]) if i else d["s"])
    img = lambda d, alt="": f'<img src="{base}landing/icons/{d["i"]}" alt="{alt}" decoding="async">'
    side = ["", ""]
    for n, d in enumerate(DATA):
        dot = f"<i>{img(d, name(d))}</i>" if "i" in d else '<i class="dot"></i>'
        side[n % 2] += f'<button class="src" style="--c:{HUE[n % 5]}" tabindex="{-1 if n else 0}" aria-label="{name(d)}">{dot}</button>'
    d = DATA[0]
    put = {
        "LANG": tag, "HEAD": heads[i], "SA": side[0], "SB": side[1],
        "POST": f'<small>{img(d) if "i" in d else ""}{name(d)}</small><strong>{escape(d["t"][i])}</strong>',
        "TRT": escape(next(x for x in DATA if x["s"] == "Razorpay")["t"][i]),
        "FAQ": "".join(f'<details><summary data-t="q{n}"></summary><p data-t="a{n}"></p></details>' for n in range(len(faq.get(key, [])))),
        "ALT": "".join(f'<a href="{base}{p}" hreflang="{t}" lang="{t}"{" aria-current=page" if t == tag else ""}>{label}</a>' for _, t, p, label in LANGS),
        "BASE": base,
    }
    h = page
    for k, v in put.items():
        h = h.replace(f"<!--{k}-->", v)
    h = re.sub(r'(data-t="(\w+)"[^>]*>)(?=</)', lambda m: m[1] + escape(T[m[2]][i]), h)
    h = re.sub(r'data-a="(\w+)"', lambda m: f'{m[0]} aria-label="{escape(T[m[1]][i])}"', h)
    assert not re.search(r"<!--[A-Z]+-->", h) and not re.search(r'data-t="\w+"[^>]*></', h)
    (OUT / path).mkdir(parents=True, exist_ok=True)
    (OUT / path / "index.html").write_text(h)

j = lambda o: json.dumps(o, ensure_ascii=False, separators=(",", ":"))
js = (HERE / "app.js").read_text().replace("/*DATA*/", j(DATA)).replace("/*TEXT*/", j(T))
(OUT / "landing" / "app.js").write_text(js)
print("만듦:", OUT)
