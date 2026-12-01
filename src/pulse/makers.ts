// The labs whose models AI Pulse compares, how the data sources name them, and their chat apps.
// Shared by the server (models.ts) and the page, so it holds no server code.

export type Maker = {
  id: string
  name: string
  /** Organisation names in Epoch AI's data. */
  orgs: string[]
  /** Prefix of the lab's model ids on OpenRouter. */
  router: string
  app: string
  appUrl: string
  /** Only the four labs drawn in the chart get a colour; it follows the lab everywhere. */
  color: string | null
}

export const makers: Maker[] = [
  { id: 'anthropic', name: 'Anthropic', orgs: ['Anthropic'], router: 'anthropic', app: 'Claude', appUrl: 'https://claude.ai', color: '#eb6834' },
  { id: 'google', name: 'Google', orgs: ['Google DeepMind', 'Google'], router: 'google', app: 'Gemini', appUrl: 'https://gemini.google.com', color: '#2a78d6' },
  { id: 'openai', name: 'OpenAI', orgs: ['OpenAI'], router: 'openai', app: 'ChatGPT', appUrl: 'https://chatgpt.com', color: '#1baf7a' },
  { id: 'meta', name: 'Meta', orgs: ['Meta AI'], router: 'meta', app: 'Meta AI', appUrl: 'https://www.meta.ai', color: '#eda100' },
  { id: 'xai', name: 'xAI', orgs: ['xAI'], router: 'x-ai', app: 'Grok', appUrl: 'https://grok.com', color: null },
  { id: 'qwen', name: 'Qwen', orgs: ['Alibaba'], router: 'qwen', app: 'Qwen Chat', appUrl: 'https://chat.qwen.ai', color: null },
  { id: 'deepseek', name: 'DeepSeek', orgs: ['DeepSeek'], router: 'deepseek', app: 'DeepSeek', appUrl: 'https://chat.deepseek.com', color: null },
  { id: 'moonshot', name: 'Moonshot', orgs: ['Moonshot'], router: 'moonshotai', app: 'Kimi', appUrl: 'https://www.kimi.com', color: null },
  { id: 'mistral', name: 'Mistral', orgs: ['Mistral AI'], router: 'mistralai', app: 'Le Chat', appUrl: 'https://chat.mistral.ai', color: null },
  { id: 'zai', name: 'Z.ai', orgs: ['Z.ai (Zhipu AI)'], router: 'z-ai', app: 'Z.ai', appUrl: 'https://chat.z.ai', color: null },
]

/** The best open-weights model of any lab, drawn as its own line. */
export const openLine = { id: 'open', name: 'Open weights', color: '#e87ba4' }

export const maker: Record<string, Maker> = Object.fromEntries(makers.map((m) => [m.id, m]))

/** Lab id for an organisation name in Epoch AI's data. */
export const makerOf = new Map(makers.flatMap((m) => m.orgs.map((o) => [o, m.id] as const)))
