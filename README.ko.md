<div align="center">

<picture><source media="(prefers-color-scheme: dark)" srcset=".github/readme/hero-dark.svg"><img src=".github/readme/hero-light.svg" alt="Tech Tab" width="820"></picture>

### 개발 블로그와 AI 소식을 새 탭에서

<a href="https://chromewebstore.google.com/detail/kobpfgadkgconpdpdppekbioiebnoggc"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/readme/btn-ko-add-dark.svg"><img src=".github/readme/btn-ko-add-light.svg" alt="Chrome에 추가" height="44"></picture></a>&nbsp;<a href="https://techtab.kr/"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/readme/btn-ko-site-dark.svg"><img src=".github/readme/btn-ko-site-light.svg" alt="소개 페이지" height="44"></picture></a>&nbsp;<a href="README.md"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/readme/btn-ko-lang-dark.svg"><img src=".github/readme/btn-ko-lang-light.svg" alt="English" height="44"></picture></a>

<br>

<img src=".github/readme/demo-ko.webp" alt="Tech Tab" width="100%"><br><br>

</div>

새 탭을 열면 **기술 블로그 51곳**과 **AI 팀 20곳**의 새 글이 바로 보여요. 가입 없이 무료예요.

<br>

<table>
<tr><td width="300"><b>AI 소식 띠</b></td><td width="720">AI 팀마다 가장 최근 글을 한 줄씩 보여줘요</td></tr>
<tr><td width="300"><b>내 보드</b></td><td width="720">보고 싶은 기업만 골라 원하는 순서로 놓아요</td></tr>
<tr><td width="300"><b>국내 · 글로벌 · 일본</b></td><td width="720">국내 23곳, 글로벌 17곳, 일본 11곳의 기술 블로그를 모아요</td></tr>
<tr><td width="300"><b>제목 번역</b></td><td width="720">모든 제목을 한국어, 영어, 일본어, 중국어(번체)로 볼 수 있어요</td></tr>
<tr><td width="300"><b>북마크와 읽음 표시</b></td><td width="720">나중에 볼 글을 저장하고, 새로 올라온 글을 구분해요</td></tr>
<tr><td width="300"><b>바로가기 독</b></td><td width="720">자주 가는 사이트를 아래에 12개까지 둘 수 있어요</td></tr>
<tr><td width="300"><b>테마</b></td><td width="720">라이트, 다크, 매트릭스가 있고 12월에는 크리스마스도 나와요</td></tr>
</table>

<br>

제목을 누르면 원문으로 바로 가요. 글 내용은 가져오지 않아요.

<br><br>

## 어떻게 움직이나요

<picture><source media="(prefers-color-scheme: dark)" srcset=".github/readme/flow-ko-dark.svg"><img src=".github/readme/flow-ko-light.svg" alt="71곳의 글을 매시간 모아 제목을 번역하고 새 탭에 보여주는 과정" width="100%"></picture>

<br>

1. **수집**: 서버가 국내, AI 팀, 글로벌, 일본 블로그를 15분씩 나눠 한 시간에 한 번 확인해요.
2. **번역**: 제목만 번역해요. 영어를 거치지 않고 원문에서 바로 옮겨요.
3. **요청**: 새 탭을 열면 브라우저가 서버에 글 목록을 요청하고, 서버는 저장해 둔 목록을 JSON으로 보내요.
4. **표시**: 응답을 기다리는 동안 지난번 목록을 먼저 보여주고, 도착하면 최신 글로 바꿔요.

<br><br>

## 직접 실행하기

```bash
cd extension
npm install
npm run dev
```

확장 프로그램은 React, TypeScript, Vite로, 서버는 Cloudflare Worker와 D1으로 만들었어요.

<br><br>

## 라이선스

무엇을 하는 프로그램인지 확인할 수 있도록 코드를 공개하지만, 오픈소스는 아니에요. 자세한 내용은 [LICENSE](LICENSE)에 있어요.
