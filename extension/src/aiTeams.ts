import type { Locale } from "./i18n";

// AI 소식 띠에 나오는 팀. 키는 worker feeds.ts의 source와 같아야 함
// color: 띠 왼쪽 바탕색 (로고에서 뽑은 대표색, 로고가 흑백이면 비워서 회색)
// mono:  배경 없는 검은 로고 → 어두운 바탕에서 반전
interface Team {
  icon: string;
  color?: string;
  mono?: true;
  desc: Record<Locale, string>;
}

const d = (ko: string, en: string, ja: string, zh: string): Record<Locale, string> => ({ ko, en, ja, zh });
const CODING_AGENT = d("코딩 에이전트", "Coding agent", "コーディングエージェント", "程式開發代理");

export const AI_TEAMS: Record<string, Team> = {
  "Claude": { icon: "claude", color: "#d97757", desc: d("Anthropic의 AI", "AI by Anthropic", "AnthropicのAI", "Anthropic 的 AI") },
  "OpenAI": { icon: "openai", mono: true, desc: d("ChatGPT를 만드는 회사", "Maker of ChatGPT", "ChatGPTの開発元", "ChatGPT 開發商") },
  "DeepMind": { icon: "deepmind", color: "#4285f4", desc: d("Google의 AI 연구소", "Google's AI lab", "GoogleのAI研究所", "Google 的 AI 實驗室") },
  "Mistral": { icon: "mistral", color: "#fa520f", desc: d("프랑스 AI 모델 회사", "French AI model lab", "フランスのAIモデル企業", "法國 AI 模型公司") },
  "Cursor": { icon: "cursor", desc: d("AI 코드 에디터", "AI code editor", "AIコードエディター", "AI 程式碼編輯器") },
  "Cognition": { icon: "cognition", mono: true, desc: d("Devin을 만드는 회사", "Maker of Devin", "Devinの開発元", "Devin 開發商") },
  "Factory": { icon: "factory", desc: CODING_AGENT },
  "Amp": { icon: "amp", color: "#3f8f6b", desc: CODING_AGENT },
  "Conductor": { icon: "conductor", desc: d("코딩 에이전트 관리 앱", "Runs coding agents", "エージェント管理アプリ", "程式代理管理工具") },
  "Warp": { icon: "warp", desc: d("AI 터미널", "AI terminal", "AIターミナル", "AI 終端機") },
  "OpenCode": { icon: "opencode", desc: d("오픈소스 코딩 에이전트", "Open-source agent", "OSSエージェント", "開源程式代理") },
  "CodeRabbit": { icon: "coderabbit", color: "#ff570a", desc: d("AI 코드 리뷰", "AI code review", "AIコードレビュー", "AI 程式碼審查") },
  "Replit": { icon: "replit", color: "#ff3c00", desc: d("AI 앱 제작 도구", "AI app builder", "AIアプリ作成ツール", "AI 應用程式製作") },
  "Lovable": { icon: "lovable", color: "#f0509a", desc: d("말로 앱을 만드는 도구", "Build apps by chatting", "会話でアプリを作成", "用對話打造應用程式") },
  "OpenClaw": { icon: "openclaw", color: "#cc3c3c", desc: d("오픈소스 AI 비서", "Open-source assistant", "OSSのAIアシスタント", "開源 AI 助理") },
  "Raycast": { icon: "raycast", color: "#ff6363", desc: d("맥 런처와 AI", "Mac launcher with AI", "AI搭載ランチャー", "內建 AI 的啟動器") },
  "ElevenLabs": { icon: "elevenlabs", mono: true, desc: d("AI 음성", "AI voice", "AI音声", "AI 語音") },
  "Suno": { icon: "suno", color: "#ff6a24", desc: d("AI 음악", "AI music", "AI音楽", "AI 音樂") },
  "달파": { icon: "dalpha", color: "#fc540c", desc: d("국내 AI 스타트업", "Korean AI startup", "韓国のAIスタートアップ", "韓國 AI 新創") },
  "래블업": { icon: "lablup", color: "#fc9c0c", desc: d("국내 AI 인프라", "Korean AI infra", "韓国のAIインフラ", "韓國 AI 基礎設施") },
  "리벨리온": { icon: "rebellions", color: "#3fcf4a", desc: d("국내 AI 반도체", "Korean AI chips", "韓国のAI半導体", "韓國 AI 晶片") },
};
