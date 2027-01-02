import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import type { UseFormReturn } from 'react-hook-form'

import { forgeAPI } from '@/manifest'

import type { BookFormData } from '..'
import { NEW_LANGUAGE_PREFIX } from './useLanguageOptions'

export default function useLanguageResolver({
  form,
  languages
}: {
  form: UseFormReturn<BookFormData>
  languages: string[]
}) {
  const queryClient = useQueryClient()
  const ensureMutation = useMutation(
    forgeAPI.languages.ensure.mutationOptions()
  )

  const resolveLanguageIds = async (values: string[]) => {
    const newCodes = [
      ...new Set(
        values
          .filter(value => value.startsWith(NEW_LANGUAGE_PREFIX))
          .map(value => value.slice(NEW_LANGUAGE_PREFIX.length))
      )
    ]

    if (newCodes.length === 0) {
      return values
    }

    const created = await ensureMutation.mutateAsync({ codes: newCodes })

    const idByCode = new Map(created.map(lang => [lang.code, lang.id]))

    return [
      ...new Set(
        values.map(value =>
          value.startsWith(NEW_LANGUAGE_PREFIX)
            ? (idByCode.get(value.slice(NEW_LANGUAGE_PREFIX.length)) ?? value)
            : value
        )
      )
    ]
  }

  const pendingLanguageCodes = languages
    .filter(value => value.startsWith(NEW_LANGUAGE_PREFIX))
    .join(',')

  useEffect(() => {
    if (pendingLanguageCodes === '') {
      return
    }

    const state = { cancelled: false }

    void (async () => {
      const resolved = await resolveLanguageIds(form.getValues('languages'))

      if (state.cancelled) {
        return
      }

      await queryClient.invalidateQueries({ queryKey: forgeAPI.count.key })

      form.setValue('languages', resolved, { shouldDirty: true })
    })()

    return () => {
      state.cancelled = true
    }
  }, [pendingLanguageCodes])

  return resolveLanguageIds
}
