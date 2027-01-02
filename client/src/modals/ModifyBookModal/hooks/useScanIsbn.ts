import { useQueryClient } from '@tanstack/react-query'
import type { UseFormReturn } from 'react-hook-form'

import {
  type FileValue,
  QRCodeScanner,
  toast,
  useModalStore
} from '@lifeforge/ui'

import { forgeAPI } from '@/manifest'
import type { CoverPreviewManager } from '@/utils/cover'

import type { BookFormData } from '..'

export default function useScanIsbn({
  form,
  coverPreviews,
  setCoverValue,
  setDetected
}: {
  form: UseFormReturn<BookFormData>
  coverPreviews: CoverPreviewManager
  setCoverValue: (value: Extract<FileValue, { type: 'url' }>) => void
  setDetected: (languages: { code: string; name: string }[]) => void
}) {
  const queryClient = useQueryClient()
  const { open } = useModalStore()

  return () => {
    open(QRCodeScanner, {
      formats: ['linear_codes'],
      onScanned: async (data: string) => {
        const isbn = data.trim()

        form.setValue('isbn', isbn, { shouldDirty: true })

        const setCover = async (url: string) => {
          if (url) {
            setCoverValue(await coverPreviews.resolveValue(url))
          }
        }

        try {
          const search = await queryClient.fetchQuery(
            forgeAPI.providers.search
              .input({ q: isbn, page: '1' })
              .queryOptions()
          )

          const result = search.results[0]

          if (!result) {
            toast.error('No book found for this barcode')

            return
          }

          const detail =
            result.source === 'openlibrary'
              ? null
              : result.source === 'douban'
                ? await forgeAPI.providers.douban.detail
                    .input({ id: result.key })
                    .query()
                    .catch(() => null)
                : await forgeAPI.providers.kingstone.detail
                    .input({ id: result.key })
                    .query()
                    .catch(() => null)

          form.setValue('title', detail?.title || result.title, {
            shouldDirty: true
          })
          form.setValue('authors', detail?.authors || result.authors, {
            shouldDirty: true
          })
          form.setValue('publisher', detail?.publisher || result.publisher, {
            shouldDirty: true
          })
          form.setValue('year_published', detail?.year || result.year, {
            shouldDirty: true
          })
          form.setValue('page_count', detail?.pageCount || result.pageCount, {
            shouldDirty: true
          })
          form.setValue('isbn', detail?.isbn || result.isbn || isbn, {
            shouldDirty: true
          })

          if (result.source === 'openlibrary') {
            setDetected(result.languages)
          }

          await setCover(detail?.coverUrl || result.coverUrl)
        } catch {
          toast.error('Failed to look up this ISBN')
        }
      }
    })
  }
}
