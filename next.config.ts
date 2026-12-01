import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // /pulse summarises every new post with an AI model when it is built; the first build has a backlog.
  staticPageGenerationTimeout: 180,
}

export default nextConfig
