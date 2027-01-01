// 매트릭스는 다크, 크리스마스는 라이트 바탕 위에 AI 소식 띠만 바뀜 (App.tsx의 THEMES와 같은 규칙)
document.documentElement.dataset.theme =
  /^(dark|matrix)$/.test(localStorage.getItem("techtab-theme")) ? "dark" : "light";
