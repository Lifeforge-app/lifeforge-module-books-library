import { useEffect, useRef } from 'react'
import type { UseFormReturn } from 'react-hook-form'

import type { FileValue } from '@lifeforge/ui'

import { CoverPreviewManager, isDoubanCoverUrl } from '@/utils/cover'

import type { BookFormData } from '..'

export default function useCoverPreview({
  form,
  initialUrl
}: {
  form: UseFormReturn<BookFormData>
  initialUrl?: string
}) {
  const coverPreviews = useRef(new CoverPreviewManager())

  function setCoverValue(value: Extract<FileValue, { type: 'url' }>) {
    const current = form.getValues('thumbnail')

    if (current.type === 'url' && current.preview !== value.preview) {
      coverPreviews.current.release(current.preview)
    }

    form.setValue('thumbnail', value, { shouldDirty: true })
  }

  useEffect(() => {
    if (!initialUrl || !isDoubanCoverUrl(initialUrl)) return

    let cancelled = false

    void coverPreviews.current.resolve(initialUrl).then(preview => {
      if (cancelled) {
        coverPreviews.current.release(preview)

        return
      }

      const current = form.getValues('thumbnail')

      if (current.type === 'url' && current.url === initialUrl) {
        form.setValue('thumbnail', { ...current, preview })
      } else {
        coverPreviews.current.release(preview)
      }
    })

    return () => {
      cancelled = true
    }
  }, [])

  useEffect(
    () => () => {
      coverPreviews.current.dispose()
    },
    []
  )

  return { coverPreviews, setCoverValue }
}
