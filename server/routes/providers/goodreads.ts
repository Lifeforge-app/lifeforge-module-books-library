import z from 'zod'

import forge from '../../forge'

import type { ProviderBook, ProviderSearchResult } from './types'

const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36'

const PER_PAGE = 20

interface GoodreadsAutocompleteItem {
  imageUrl?: string
  bookId?: string | number
  title?: string
  bookTitleBare?: string
  numPages?: number
  author?: { name?: string }
}

interface GoodreadsSearchBook {
  legacyId?: number | string
  title?: string
  imageUrl?: string
  details?: { publicationTime?: number }
  primaryContributorEdge?: { node?: { name?: string } }
  secondaryContributorEdges?: {
    node?: { name?: string } | null
    role?: string
  }[]
}

let buildIdPromise: Promise<string> | null = null

function headers() {
  return { 'User-Agent': USER_AGENT }
}

function hiResCover(url: string) {
  return url.replace(/\._[A-Z0-9_]+_\.(jpe?g|png)$/i, '._SL500_.$1')
}

async function fetchBuildId() {
  const res = await fetch(
    `https://www.goodreads.com/book/popular_by_date/${new Date().getFullYear()}`,
    { headers: headers(), signal: AbortSignal.timeout(10000) }
  ).catch(() => null)

  if (!res?.ok) {
    throw new Error('Failed to reach Goodreads')
  }

  const html = await res.text()
  const buildId = html.match(/"buildId":"([^"]+)"/)?.[1]

  if (!buildId) {
    throw new Error('Failed to resolve Goodreads build id')
  }

  return buildId
}

function getBuildId() {
  if (!buildIdPromise) {
    buildIdPromise = fetchBuildId().catch(error => {
      buildIdPromise = null
      throw error
    })
  }

  return buildIdPromise
}

async function searchAutocomplete(q: string): Promise<ProviderBook[]> {
  const res = await fetch(
    `https://www.goodreads.com/book/auto_complete?format=json&q=${encodeURIComponent(q)}`,
    { headers: headers(), signal: AbortSignal.timeout(10000) }
  ).catch(() => null)

  if (!res?.ok) {
    return []
  }

  const json = (await res.json().catch(() => null)) as
    | GoodreadsAutocompleteItem[]
    | null

  if (!Array.isArray(json)) {
    return []
  }

  return json
    .filter(item => item.bookId)
    .map(item => ({
      key: String(item.bookId),
      title: item.bookTitleBare || item.title || '',
      authors: item.author?.name ?? '',
      publisher: '',
      year: 0,
      isbn: '',
      coverUrl: hiResCover(item.imageUrl ?? ''),
      pageCount: item.numPages ?? 0,
      languages: []
    }))
}

function decodeNextFlight(html: string) {
  const chunks: string[] = []
  const re = /self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g

  let match: RegExpExecArray | null

  while ((match = re.exec(html))) {
    try {
      chunks.push(JSON.parse(`"${match[1]}"`) as string)
    } catch {
      // ignore malformed chunks
    }
  }

  return chunks.join('')
}

function extractBookObjects(text: string) {
  const needle = '{"__typename":"Book",'
  const books: GoodreadsSearchBook[] = []

  let index = 0

  while ((index = text.indexOf(needle, index)) !== -1) {
    let depth = 0
    let inString = false
    let escaped = false
    let end = index

    for (; end < text.length; end += 1) {
      const char = text[end]

      if (inString) {
        if (escaped) {
          escaped = false
        } else if (char === '\\') {
          escaped = true
        } else if (char === '"') {
          inString = false
        }

        continue
      }

      if (char === '"') {
        inString = true
      } else if (char === '{') {
        depth += 1
      } else if (char === '}') {
        depth -= 1

        if (depth === 0) {
          end += 1
          break
        }
      }
    }

    try {
      const parsed = JSON.parse(text.slice(index, end)) as GoodreadsSearchBook

      if (parsed.legacyId != null) {
        books.push(parsed)
      }
    } catch {
      // ignore malformed objects
    }

    index = end
  }

  return books
}

function getAuthors(book: GoodreadsSearchBook) {
  const secondaryAuthors = (book.secondaryContributorEdges ?? [])
    .filter(edge => !edge.role || edge.role === 'Author')
    .map(edge => edge.node?.name)

  return [book.primaryContributorEdge?.node?.name, ...secondaryAuthors]
    .filter((name): name is string => !!name)
    .filter((name, index, names) => names.indexOf(name) === index)
    .join(', ')
}

async function searchNext(
  q: string,
  page: number
): Promise<{ totalPages: number; results: ProviderBook[] }> {
  const load = async () => {
    const buildId = await getBuildId()

    return fetch(
      `https://www.goodreads.com/_next/data/${encodeURIComponent(
        buildId
      )}/search.json?q=${encodeURIComponent(q)}&search_type=books${
        page > 1 ? `&page=${page}` : ''
      }`,
      { headers: headers(), signal: AbortSignal.timeout(10000) }
    ).catch(() => null)
  }

  let res = await load()

  if (res?.status === 404) {
    buildIdPromise = null
    res = await load()
  }

  if (!res?.ok) {
    throw new Error('Failed to reach Goodreads')
  }

  const books = extractBookObjects(decodeNextFlight(await res.text()))

  const results = books.map(
    (book): ProviderBook => ({
      key: String(book.legacyId),
      title: book.title ?? '',
      authors: getAuthors(book),
      publisher: '',
      year: book.details?.publicationTime
        ? new Date(book.details.publicationTime).getFullYear()
        : 0,
      isbn: '',
      coverUrl: hiResCover(book.imageUrl ?? ''),
      pageCount: 0,
      languages: []
    })
  )

  return {
    totalPages: results.length >= PER_PAGE ? page + 1 : page,
    results
  }
}

export async function searchGoodreads(
  q: string,
  page: number
): Promise<ProviderSearchResult> {
  const parsedPage = Math.max(page || 1, 1)

  const autocomplete = await searchAutocomplete(q)

  if (autocomplete.length > 0) {
    return { totalPages: 1, results: autocomplete }
  }

  return searchNext(q, parsedPage)
}

interface GoodreadsApolloEntry {
  title?: string
  imageUrl?: string
  details?: {
    publisher?: string
    publicationTime?: number
    isbn?: string
    isbn13?: string
    numPages?: number
  }
  primaryContributorEdge?: { node?: { __ref?: string } }
  secondaryContributorEdges?: {
    node?: { __ref?: string } | string | null
  }[]
}

function extractNextData(html: string): unknown {
  const match = html.match(
    /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/
  )

  if (!match) {
    return null
  }

  try {
    return JSON.parse(match[1]!)
  } catch {
    return null
  }
}

export const detail = forge
  .query({
    description: 'Get detailed book metadata from Goodreads by book id',
    input: {
      query: z.object({ id: z.string() })
    },
    output: {
      OK: z.object({
        title: z.string(),
        authors: z.string(),
        publisher: z.string(),
        year: z.number(),
        isbn: z.string(),
        pageCount: z.number(),
        coverUrl: z.string()
      })
    }
  })
  .callback(async ({ query: { id }, response }) => {
    const res = await fetch(`https://www.goodreads.com/en/book/show/${id}`, {
      headers: headers(),
      signal: AbortSignal.timeout(10000)
    }).catch(() => null)

    if (!res?.ok) {
      return response.badRequest('Failed to reach Goodreads')
    }

    const data = extractNextData(await res.text()) as {
      props?: { pageProps?: { apolloState?: Record<string, unknown> } }
    } | null

    const apollo = data?.props?.pageProps?.apolloState

    if (!apollo) {
      return response.badRequest('Unexpected response from Goodreads')
    }

    const book = Object.values(apollo).find(
      (entry): entry is GoodreadsApolloEntry =>
        typeof entry === 'object' &&
        entry !== null &&
        'details' in entry &&
        'primaryContributorEdge' in entry
    )

    if (!book) {
      return response.badRequest('Book not found on Goodreads')
    }

    const refs = [
      book.primaryContributorEdge?.node?.__ref,
      ...(book.secondaryContributorEdges ?? []).map(edge =>
        typeof edge.node === 'object' ? edge.node?.__ref : edge.node
      )
    ].filter((ref): ref is string => !!ref)

    const authors = refs
      .map(ref => {
        const entry = apollo[ref] as { name?: string } | null | undefined

        return entry?.name
      })
      .filter((name): name is string => !!name)

    const details = book.details ?? {}

    return response.ok({
      title: book.title ?? '',
      authors: authors.join(', '),
      publisher: details.publisher ?? '',
      year: details.publicationTime
        ? new Date(details.publicationTime).getFullYear()
        : 0,
      isbn: details.isbn13 || details.isbn || '',
      pageCount: details.numPages ?? 0,
      coverUrl: book.imageUrl ?? ''
    })
  })
