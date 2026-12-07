// What the chat apps' subscriptions include, by price level. Kept by hand: the providers publish no data
// for this, and plans change every few months. Model names as in Epoch AI's data, so they find their rank.
// Sources: each app's pricing page (see `url`), checked on the date below.

export const checked = '2026-12-07'

export type Plan = {
  name: string
  usd: number
  /** Best first; the page shows the strongest by Epoch's index. */
  models: string[]
  research: string | null
  agent: string | null
  coding: string | null
  image: string | null
  video: string | null
  usage: string
}

export type App = { app: string; lab: string; url: string; plans: Record<Level, Plan> }

export const levels = ['free', 'mid', 'high', 'top'] as const
export type Level = (typeof levels)[number]
export const levelName: Record<Level, string> = { free: 'Free', mid: '~$20', high: '$100', top: '$200' }

export const apps: App[] = [
  {
    app: 'ChatGPT',
    lab: 'openai',
    url: 'https://chatgpt.com/pricing',
    plans: {
      free: { name: 'Free', usd: 0, models: ['GPT-6 Luna'], research: 'A few reports', agent: 'Work, desktop only, limited', coding: 'Codex, limited', image: 'Limited', video: null, usage: 'Unlimited GPT-6 Luna text' },
      mid: { name: 'Plus', usd: 20, models: ['GPT-6 Astra', 'GPT-6.1 Sol', 'GPT-6.2 Sol'], research: 'More reports', agent: 'Work on web, phone, desktop', coding: 'Codex: web, CLI, IDE', image: 'Advanced', video: null, usage: '5-hour and weekly caps' },
      high: { name: 'Pro', usd: 100, models: ['GPT-6 Astra', 'GPT-6.2 Sol'], research: 'Most reports', agent: 'Work, longer sessions', coding: 'More Codex', image: 'Unlimited', video: null, usage: 'No 5-hour cap, $100 API credit' },
      top: { name: 'Pro', usd: 200, models: ['GPT-6 Astra', 'GPT-6.2 Sol'], research: 'Most reports', agent: 'Work, longer sessions', coding: 'Most Codex, fastest', image: 'Unlimited', video: null, usage: 'More than Pro $100, $200 API credit' },
    },
  },
  {
    app: 'Claude',
    lab: 'anthropic',
    url: 'https://claude.com/pricing',
    plans: {
      free: { name: 'Free', usd: 0, models: ['Claude Sonnet 5.5'], research: null, agent: null, coding: null, image: null, video: null, usage: 'Resets every 5 hours' },
      mid: { name: 'Pro', usd: 20, models: ['Claude Opus 5.5', 'Claude Sonnet 5.5'], research: 'Included', agent: 'Claude in Chrome', coding: 'Claude Code', image: null, video: null, usage: 'Baseline; Fable 5.2 on extra credit' },
      high: { name: 'Max', usd: 100, models: ['Claude Fable 5.2', 'Claude Opus 5.5'], research: 'Included', agent: 'Claude in Chrome', coding: 'Claude Code', image: null, video: null, usage: '5× Pro, $100 API credit' },
      top: { name: 'Ultra', usd: 200, models: ['Claude Fable 5.2', 'Claude Opus 5.5'], research: 'Included', agent: 'Claude in Chrome', coding: 'Claude Code', image: null, video: null, usage: '10× Pro, no 5-hour cap' },
    },
  },
  {
    app: 'Gemini',
    lab: 'google',
    url: 'https://gemini.google/subscriptions/',
    plans: {
      free: { name: 'Free', usd: 0, models: ['Gemini 4 Hydrogen'], research: 'Included', agent: null, coding: null, image: 'Nano Banana', video: 'A little, in Flow', usage: 'Resets every 5 hours' },
      mid: { name: 'AI Pro', usd: 19.99, models: ['Gemini 4 Neon', 'Gemini 4 Hydrogen'], research: 'More reports', agent: 'Gemini Spark, some countries', coding: 'Antigravity', image: 'Nano Banana', video: '1,000 Flow credits', usage: '4× Free, 5 TB storage' },
      high: { name: 'AI Ultra', usd: 99.99, models: ['Gemini 4 Neon', 'Gemini 4 Carbon'], research: 'Most reports', agent: 'Gemini Spark, US only', coding: 'Antigravity, 5× limits', image: 'Most', video: '10,000 Flow credits', usage: '5× Pro, 20 TB storage' },
      top: { name: 'AI Ultra', usd: 199.99, models: ['Gemini 4 Neon', 'Gemini 4 Carbon'], research: 'Most reports', agent: 'Spark (US), Project Genie', coding: 'Antigravity, highest limits', image: 'Most', video: '25,000 Flow credits', usage: '20× Pro, 30 TB storage' },
    },
  },
  {
    app: 'Grok',
    lab: 'xai',
    url: 'https://grok.com/pricing',
    plans: {
      free: { name: 'Free', usd: 0, models: [], research: null, agent: null, coding: 'Grok Build, limited', image: 'Limited', video: null, usage: 'Daily limit' },
      mid: { name: 'Premium', usd: 30, models: ['Grok 4.7', 'Grok 4.6'], research: null, agent: 'Grok Bot', coding: 'Grok Build, cloud agents', image: 'Imagine', video: 'Imagine, 720p', usage: '4× Plus, includes X Premium' },
      high: { name: 'Super', usd: 100, models: ['Grok 4.7', 'Grok 4.6'], research: null, agent: 'Grok Bot', coding: 'Grok Build, cloud agents', image: 'Imagine', video: 'Imagine', usage: '15× Plus, priority' },
      top: { name: 'Ultra', usd: 200, models: ['Grok 4.7', 'Grok 4.6'], research: null, agent: 'Grok Bot', coding: 'Grok Build, cloud agents', image: 'Imagine', video: 'Imagine', usage: '50× Plus, new models first' },
    },
  },
]

/** The other chat apps, in one line each. */
export const others: { app: string; lab: string; url: string; plan: string }[] = [
  { app: 'Mistral Vibe', lab: 'mistral', url: 'https://mistral.ai/pricing', plan: 'Pro $14.99' },
  { app: 'Kimi', lab: 'moonshot', url: 'https://www.kimi.com', plan: 'from $19' },
  { app: 'Meta AI', lab: 'meta', url: 'https://www.meta.ai', plan: 'Meta One from $7.99' },
  { app: 'DeepSeek', lab: 'deepseek', url: 'https://chat.deepseek.com', plan: 'free only' },
  { app: 'Qwen Chat', lab: 'qwen', url: 'https://chat.qwen.ai', plan: 'free only' },
]
