import { useEffect, useState } from 'react'

import { forgeAPI } from '@/manifest'

const DOUBAN_HOSTS = ['douban.com', 'doubanio.com']

export function isDoubanCoverUrl(url: string | undefined | null): boolean {
  if (!url) return false

  try {
    const parsed = new URL(url)
    const hostname = parsed.hostname

    return (
      parsed.protocol === 'https:' &&
      DOUBAN_HOSTS.some(
        host => hostname === host || hostname.endsWith(`.${host}`)
      )
    )
  } catch {
    return false
  }
}

export async function fetchDoubanCoverBlobUrl(url: string): Promise<string> {
  const response = await forgeAPI.providers.douban.cover
    .input({ url: url.replace('/l/', '/m/') })
    .query({ raw: true })

  const contentType = String(response.headers['content-type'] ?? 'image/jpeg')
  const blob = new Blob([response.data as unknown as BlobPart], {
    type: contentType
  })

  return URL.createObjectURL(blob)
}

export function makeCoverValue(url: string, preview?: string) {
  return {
    type: 'url' as const,
    url,
    preview: preview ?? (isDoubanCoverUrl(url) ? undefined : url)
  }
}

export class CoverPreviewManager {
  private readonly objectUrls = new Set<string>()

  async resolve(url: string): Promise<string> {
    if (!isDoubanCoverUrl(url)) return url

    try {
      const blobUrl = await fetchDoubanCoverBlobUrl(url)

      this.objectUrls.add(blobUrl)

      return blobUrl
    } catch {
      return ''
    }
  }

  async resolveValue(url: string) {
    return makeCoverValue(url, await this.resolve(url))
  }

  release(url: string | undefined) {
    if (!url || !this.objectUrls.has(url)) return

    URL.revokeObjectURL(url)
    this.objectUrls.delete(url)
  }

  dispose() {
    for (const url of this.objectUrls) {
      URL.revokeObjectURL(url)
    }

    this.objectUrls.clear()
  }
}

export default function useDoubanCover(url: string | undefined): string {
  const [src, setSrc] = useState(() =>
    url && !isDoubanCoverUrl(url) ? url : ''
  )

  useEffect(() => {
    if (!url) {
      setSrc('')

      return
    }

    if (!isDoubanCoverUrl(url)) {
      setSrc(url)

      return
    }

    let cancelled = false
    let objectUrl: string | undefined

    setSrc('')

    void fetchDoubanCoverBlobUrl(url)
      .then(blobUrl => {
        if (cancelled) {
          URL.revokeObjectURL(blobUrl)

          return
        }

        objectUrl = blobUrl
        setSrc(blobUrl)
      })
      .catch(() => {})

    return () => {
      cancelled = true

      if (objectUrl) {
        URL.revokeObjectURL(objectUrl)
      }
    }
  }, [url])

  return src
}
