import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'

import { forgeAPI } from '@/manifest'

export const NEW_LANGUAGE_PREFIX = '__new__:'

export default function useLanguageOptions(
  detected: { code: string; name: string }[]
) {
  const languagesQuery = useQuery(forgeAPI.count.languages.queryOptions())

  return useMemo(() => {
    const libraryLanguages = languagesQuery.data ?? []
    const options: { text: string; value: string; icon: string }[] = []
    const seen = new Set<string>()

    for (const item of detected) {
      const rows = libraryLanguages.filter(row => row.code === item.code)

      if (rows.length > 0) {
        for (const row of rows) {
          if (!seen.has(row.id)) {
            options.push({
              text: row.name.charAt(0).toUpperCase() + row.name.slice(1),
              value: row.id,
              icon: row.icon
            })
            seen.add(row.id)
          }
        }
      } else {
        const value = `${NEW_LANGUAGE_PREFIX}${item.code}`

        if (!seen.has(value)) {
          options.push({ text: item.name, value, icon: 'tabler:plus' })
          seen.add(value)
        }
      }
    }

    for (const row of libraryLanguages) {
      if (!seen.has(row.id)) {
        options.push({
          text: row.name.charAt(0).toUpperCase() + row.name.slice(1),
          value: row.id,
          icon: row.icon
        })
        seen.add(row.id)
      }
    }

    return options
  }, [detected, languagesQuery.data])
}
