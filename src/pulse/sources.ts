// The labs (and their CEOs) whose news AI Pulse collects. A new source is a new entry here; fetching lives in ./feeds.ts.

export type FeedSource = {
  id: string
  name: string
  /** Where the lab's news live. */
  home: string
  /** rss/atom: a feed URL. page: a listing page whose post links match `link`. */
  kind: 'rss' | 'atom' | 'page'
  url: string
  /** For kind "page": post URLs look like this (absolute or path). */
  link?: RegExp
  /** Only posts whose URL matches, e.g. the lab's own posts in a blog that also carries guest posts. */
  only?: RegExp
  /** For kind "page" whose listing shows no dates: read each post's date from the post itself. */
  postDates?: boolean
  /** The lab in ./makers.ts the source speaks for (its colour on the page). */
  maker?: string
  /** For a person's own essays: their role, shown with their quote of the week. */
  role?: string
}

export const labs: FeedSource[] = [
  { id: 'openai', name: 'OpenAI', home: 'https://openai.com/news/', kind: 'rss', url: 'https://openai.com/news/rss.xml', maker: 'openai' },
  {
    id: 'anthropic',
    name: 'Anthropic',
    home: 'https://www.anthropic.com/news',
    kind: 'page',
    url: 'https://www.anthropic.com/news',
    link: /^\/news\/[a-z0-9-]+$/,
    maker: 'anthropic',
  },
  // The CEOs' own essays: where strategy shows first (what gets released, and when).
  {
    id: 'amodei',
    name: 'Dario Amodei',
    home: 'https://darioamodei.com',
    kind: 'page',
    url: 'https://darioamodei.com',
    link: /^\/(?:post|essay)\/[a-z0-9-]+$/,
    postDates: true,
    maker: 'anthropic',
    role: 'CEO, Anthropic',
  },
  { id: 'altman', name: 'Sam Altman', home: 'https://blog.samaltman.com', kind: 'atom', url: 'https://blog.samaltman.com/posts.atom', maker: 'openai', role: 'CEO, OpenAI' },
  { id: 'deepmind', name: 'Google DeepMind', home: 'https://deepmind.google/blog/', kind: 'rss', url: 'https://deepmind.google/blog/rss.xml', maker: 'google' },
  { id: 'google', name: 'Google', home: 'https://blog.google/technology/ai/', kind: 'rss', url: 'https://blog.google/technology/ai/rss/', maker: 'google' },
  {
    id: 'meta',
    name: 'Meta',
    home: 'https://ai.meta.com/blog/',
    kind: 'page',
    url: 'https://ai.meta.com/blog/',
    link: /^https:\/\/ai\.meta\.com\/blog\/[a-z0-9-]+\/$/,
    maker: 'meta',
  },
  { id: 'mistral', name: 'Mistral', home: 'https://mistral.ai/news', kind: 'rss', url: 'https://mistral.ai/rss.xml', maker: 'mistral' },
  { id: 'qwen', name: 'Qwen', home: 'https://qwenlm.github.io/blog/', kind: 'rss', url: 'https://qwenlm.github.io/blog/index.xml', maker: 'qwen' },
  {
    id: 'microsoft',
    name: 'Microsoft',
    home: 'https://www.microsoft.com/en-us/research/blog/',
    kind: 'rss',
    url: 'https://www.microsoft.com/en-us/research/feed/',
  },
  { id: 'nvidia', name: 'NVIDIA', home: 'https://blogs.nvidia.com/', kind: 'rss', url: 'https://blogs.nvidia.com/feed/' },
  {
    id: 'huggingface',
    name: 'Hugging Face',
    home: 'https://huggingface.co/blog',
    kind: 'rss',
    url: 'https://huggingface.co/blog/feed.xml',
    // Partner posts live under /blog/<org>/<slug>; Hugging Face's own under /blog/<slug>.
    only: /^https:\/\/huggingface\.co\/blog\/[^/]+$/,
  },
]

export const labName: Record<string, string> = Object.fromEntries(labs.map((l) => [l.id, l.name]))
export const people = labs.filter((l) => l.role)
export const labMaker: Record<string, string | null> = Object.fromEntries(labs.map((l) => [l.id, l.maker ?? null]))
