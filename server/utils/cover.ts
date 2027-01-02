export interface DoubanCover {
  data: Buffer
  contentType: string
  expiresAt: number
}

export class DoubanCoverService {
  private readonly USER_AGENT =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36'
  private readonly COVER_CACHE_TTL = 24 * 60 * 60 * 1000
  private readonly MAX_COVER_CACHE_ENTRIES = 200
  private readonly MAX_COVER_BYTES = 5 * 1024 * 1024
  private readonly DOUBAN_HOSTS = ['douban.com', 'doubanio.com'] as const

  private readonly cache = new Map<string, DoubanCover>()

  parseUrl(value: string): URL | null {
    let parsed: URL

    try {
      parsed = new URL(value)
    } catch {
      return null
    }

    const hostname = parsed.hostname
    const isAllowedHost = this.DOUBAN_HOSTS.some(
      host => hostname === host || hostname.endsWith(`.${host}`)
    )

    if (
      parsed.protocol !== 'https:' ||
      parsed.port !== '' ||
      parsed.username !== '' ||
      parsed.password !== '' ||
      !isAllowedHost
    ) {
      return null
    }

    return parsed
  }

  async fetch(url: URL): Promise<DoubanCover | null> {
    const key = url.toString()
    const cached = this.cache.get(key)

    if (cached) {
      if (cached.expiresAt > Date.now()) {
        return cached
      }

      this.cache.delete(key)
    }

    const upstream = await fetch(key, {
      headers: {
        'User-Agent': this.USER_AGENT,
        Referer: 'https://book.douban.com/'
      },
      signal: AbortSignal.timeout(8000)
    }).catch(() => null)

    if (!upstream?.ok) return null

    const contentType =
      upstream.headers
        .get('content-type')
        ?.split(';')[0]
        ?.trim()
        .toLowerCase() ?? ''

    if (!contentType.startsWith('image/')) return null

    const contentLength = Number(upstream.headers.get('content-length') ?? 0)

    if (contentLength > this.MAX_COVER_BYTES) return null

    const data = Buffer.from(await upstream.arrayBuffer())

    if (data.byteLength > this.MAX_COVER_BYTES) return null

    const entry: DoubanCover = {
      data,
      contentType,
      expiresAt: Date.now() + this.COVER_CACHE_TTL
    }

    this.cache.set(key, entry)

    if (this.cache.size > this.MAX_COVER_CACHE_ENTRIES) {
      const oldestKey = this.cache.keys().next().value

      if (oldestKey) this.cache.delete(oldestKey)
    }

    return entry
  }
}

export const doubanCoverService = new DoubanCoverService()
