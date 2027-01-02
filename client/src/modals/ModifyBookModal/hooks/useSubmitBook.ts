import { type InferInput } from '@lifeforge/api'
import { convertFormFileFieldData } from '@lifeforge/ui'

import { forgeAPI } from '@/manifest'

import type { BookFormData } from '..'

type BookSubmitPayload = InferInput<typeof forgeAPI.entries.update>['body']

export default function useSubmitBook({
  isEdit,
  resolveLanguageIds,
  update,
  create
}: {
  isEdit: boolean
  resolveLanguageIds: (values: string[]) => Promise<string[]>
  update: (payload: BookSubmitPayload) => Promise<unknown>
  create: (payload: BookSubmitPayload) => Promise<unknown>
}) {
  return async (formData: BookFormData) => {
    if (formData.formats.includes('ebook') && formData.file.type === 'empty') {
      throw new Error('An ebook file is required')
    }

    const languages = await resolveLanguageIds(formData.languages)

    const base = {
      title: formData.title,
      authors: formData.authors,
      publisher: formData.publisher,
      year_published: formData.year_published,
      page_count: formData.page_count,
      edition: formData.edition,
      isbn: formData.isbn,
      collection: formData.collection || undefined,
      languages,
      formats: formData.formats
    }

    const thumbnailUrl =
      formData.thumbnail.type === 'url' ? formData.thumbnail.url : undefined
    const thumbnail =
      formData.thumbnail.type === 'url'
        ? undefined
        : convertFormFileFieldData(formData.thumbnail)
    const bookFile =
      formData.file.type === 'upload' ? formData.file.file : undefined

    if (isEdit) {
      await update({
        ...base,
        file: bookFile,
        thumbnail,
        thumbnailUrl
      })

      return
    }

    await create({
      ...base,
      file: bookFile,
      thumbnail,
      thumbnailUrl
    })
  }
}
