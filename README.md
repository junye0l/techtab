<div align="center">

<picture><source media="(prefers-color-scheme: dark)" srcset=".github/readme/hero-dark.svg"><img src=".github/readme/hero-light.svg" alt="Tech Tab" width="820"></picture>

### Dev blogs and AI news, in your new tab

<a href="https://chromewebstore.google.com/detail/kobpfgadkgconpdpdppekbioiebnoggc"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/readme/btn-en-add-dark.svg"><img src=".github/readme/btn-en-add-light.svg" alt="Add to Chrome" height="44"></picture></a>&nbsp;<a href="https://techtab.kr/en/"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/readme/btn-en-site-dark.svg"><img src=".github/readme/btn-en-site-light.svg" alt="Website" height="44"></picture></a>&nbsp;<a href="README.ko.md"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/readme/btn-en-lang-dark.svg"><img src=".github/readme/btn-en-lang-light.svg" alt="한국어" height="44"></picture></a>

<br>

<img src=".github/readme/demo-en.webp" alt="Tech Tab" width="100%"><br><br>

</div>

Open a new tab and you get fresh posts from **51 engineering blogs** and **20 AI teams**. Free, no sign-up.

<br>

<table>
<tr><td width="300"><b>AI news strip</b></td><td width="720">The latest post from each AI team, one headline at a time</td></tr>
<tr><td width="300"><b>Your board</b></td><td width="720">Pick the companies you follow and drag them into order</td></tr>
<tr><td width="300"><b>Korea · Global · Japan</b></td><td width="720">23 Korean, 17 global and 11 Japanese engineering blogs</td></tr>
<tr><td width="300"><b>Translated titles</b></td><td width="720">Read every title in English, Korean, Japanese or Traditional Chinese</td></tr>
<tr><td width="300"><b>Bookmarks and read marks</b></td><td width="720">Save posts for later and see what is new since your last visit</td></tr>
<tr><td width="300"><b>Shortcut dock</b></td><td width="720">Keep up to 12 favorite sites at the bottom</td></tr>
<tr><td width="300"><b>Themes</b></td><td width="720">Light, dark and Matrix, plus Christmas in December</td></tr>
</table>

<br>

Titles link straight to the original post. Tech Tab never copies article text.

<br><br>

## How it works

<picture><source media="(prefers-color-scheme: dark)" srcset=".github/readme/flow-en-dark.svg"><img src=".github/readme/flow-en-light.svg" alt="Posts from 71 sources are collected hourly, translated and shown in your new tab" width="100%"></picture>

<br>

1. **Collect**: The server checks Korean, AI team, global and Japanese blogs 15 minutes apart, once an hour each.
2. **Translate**: Only titles are translated, straight from the original language.
3. **Request**: Opening a tab asks the server for the list, and it replies with the stored posts as JSON.
4. **Show**: You see your last list while that loads, then the latest posts replace it.

<br><br>

## Run it locally

```bash
cd extension
npm install
npm run dev
```

The extension is React, TypeScript and Vite. The backend is a Cloudflare Worker with D1.

<br><br>

## License

The source is public so you can check what the extension does. It is not open source. See [LICENSE](LICENSE).
