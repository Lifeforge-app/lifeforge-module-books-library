import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import z from 'zod'

import { useModuleTranslation } from '@lifeforge/localization'
import {
  Button,
  FileField,
  type FileValue,
  FormModal,
  ListboxField,
  NumberField,
  TextField,
  createDefaultValues,
  fileValueSchema,
  toast,
  useModalStore
} from '@lifeforge/ui'

import { forgeAPI } from '@/manifest'
import { isDoubanCoverUrl, makeCoverValue } from '@/utils/cover'

import CoverPickerModal from '../CoverPickerModal'
import useCoverPreview from './hooks/useCoverPreview'
import useLanguageOptions from './hooks/useLanguageOptions'
import useLanguageResolver from './hooks/useLanguageResolver'
import useScanIsbn from './hooks/useScanIsbn'
import useSubmitBook from './hooks/useSubmitBook'

export interface BookInitialData {
  id?: string
  title?: string
  authors?: string
  edition?: string
  isbn?: string
  publisher?: string
  year_published?: number
  page_count?: number
  collection?: string
  languages?: string[]
  formats?: ('ebook' | 'physical')[]
  thumbnail?: string
  thumbnailUrl?: string
  file?: FileValue
}

const schema = z.object({
  title: z.string().min(1, 'Required'),
  authors: z.string().min(1, 'Required'),
  publisher: z.string().min(1, 'Required'),
  year_published: z.number().nonnegative(),
  page_count: z.number().nonnegative(),
  edition: z.string().catch(''),
  isbn: z.string().catch(''),
  collection: z.string(),
  languages: z.array(z.string()).min(1, 'Required'),
  formats: z.array(z.enum(['ebook', 'physical'])).min(1, 'Required'),
  file: fileValueSchema,
  thumbnail: fileValueSchema
})

export type BookFormData = z.infer<typeof schema>

function ModifyBookModal({
  data: { initialData = {}, detectedLanguages = [] },
  onClose
}: {
  data: {
    initialData?: BookInitialData
    detectedLanguages?: { code: string; name: string }[]
  }
  onClose: () => void
}) {
  const isEdit = Boolean(initialData.id)

  const { t } = useModuleTranslation()
  const queryClient = useQueryClient()
  const { open } = useModalStore()
  const [detected, setDetected] = useState(detectedLanguages)
  const collectionsQuery = useQuery(forgeAPI.collections.list.queryOptions())

  const handleSuccess = () => {
    queryClient.invalidateQueries({ queryKey: forgeAPI.entries.key })
    queryClient.invalidateQueries({ queryKey: forgeAPI.collections.key })
    queryClient.invalidateQueries({ queryKey: forgeAPI.count.key })
    queryClient.invalidateQueries({ queryKey: forgeAPI.formats.key })
    queryClient.invalidateQueries({ queryKey: forgeAPI.providers.key })
  }

  const createMutation = useMutation(
    forgeAPI.entries.create.mutationOptions({
      onSuccess: () => {
        handleSuccess()
        toast.success(t('modals.book.addSuccess'))
      },
      onError: () => {
        toast.error('Failed to add book')
      }
    })
  )

  const updateMutation = useMutation(
    forgeAPI.entries.update
      .input({ id: initialData.id || '' })
      .mutationOptions({
        onSuccess: handleSuccess,
        onError: () => {
          toast.error('Failed to update book data')
        }
      })
  )

  const form = useForm({
    defaultValues: {
      ...createDefaultValues(schema),
      title: initialData.title ?? '',
      authors: initialData.authors ?? '',
      edition: initialData.edition ?? '',
      isbn: initialData.isbn ?? '',
      publisher: initialData.publisher ?? '',
      year_published: initialData.year_published ?? 0,
      page_count: initialData.page_count ?? 0,
      collection: initialData.collection ?? '',
      languages: initialData.languages ?? [],
      formats: initialData.formats ?? ['ebook'],
      file: initialData.file ?? { type: 'empty' as const },
      thumbnail: initialData.thumbnail
        ? {
            type: 'existing' as const,
            id: initialData.thumbnail,
            filename: 'cover',
            preview: forgeAPI.getMedia({ key: initialData.thumbnail })
          }
        : initialData.thumbnailUrl
          ? makeCoverValue(
              initialData.thumbnailUrl,
              isDoubanCoverUrl(initialData.thumbnailUrl)
                ? undefined
                : initialData.thumbnailUrl
            )
          : { type: 'empty' as const }
    },
    resolver: zodResolver(schema)
  })

  const { coverPreviews, setCoverValue } = useCoverPreview({
    form,
    initialUrl: initialData.thumbnailUrl
  })

  const formats = useWatch({ control: form.control, name: 'formats' })
  const languages = useWatch({ control: form.control, name: 'languages' })
  const isbn = useWatch({ control: form.control, name: 'isbn' })
  const title = useWatch({ control: form.control, name: 'title' })

  const collectionOptions = collectionsQuery.data
    ? collectionsQuery.data.map(({ id, name, icon }) => ({
        text: name.charAt(0).toUpperCase() + name.slice(1),
        value: id,
        icon
      }))
    : []

  const languageOptions = useLanguageOptions(detected)
  const resolveLanguageIds = useLanguageResolver({ form, languages })

  const formatOptions = [
    {
      value: 'ebook' as const,
      text: t('formats.eBook'),
      icon: 'tabler:device-tablet'
    },
    {
      value: 'physical' as const,
      text: t('formats.physical'),
      icon: 'tabler:book'
    }
  ]

  const scanIsbn = useScanIsbn({
    form,
    coverPreviews: coverPreviews.current,
    setCoverValue,
    setDetected
  })

  const openCoverPicker = () => {
    open(CoverPickerModal, {
      isbn: isbn || undefined,
      title: title || undefined,
      onSelect: async url => {
        setCoverValue(await coverPreviews.current.resolveValue(url))
      }
    })
  }

  const handleSubmit = useSubmitBook({
    isEdit,
    resolveLanguageIds,
    update: data => updateMutation.mutateAsync(data),
    create: data => createMutation.mutateAsync(data)
  })

  return (
    <FormModal
      form={form}
      submissionConfig={{
        template: isEdit ? 'update' : 'create',
        handler: handleSubmit
      }}
      uiConfig={{
        icon: isEdit ? 'tabler:pencil' : 'keyline-icons:book-plus',
        loading: collectionsQuery.isLoading,
        title: isEdit ? 'book.update' : 'book.create',
        onClose
      }}
    >
      <TextField
        actionButtonProps={{
          icon: 'tabler:scan',
          onClick: scanIsbn
        }}
        control={form.control}
        icon="tabler:barcode"
        label="ISBN"
        name="isbn"
        placeholder="ISBN"
      />
      <ListboxField
        multiple
        required
        control={form.control}
        icon="tabler:bookmark"
        label="Format"
        name="formats"
        options={formatOptions}
      />
      <ListboxField
        control={form.control}
        icon="heroicons-outline:collection"
        label="Collection"
        name="collection"
        options={collectionOptions}
      />
      <TextField
        required
        control={form.control}
        icon="tabler:book"
        label="Book Title"
        name="title"
        placeholder="Title of the Book"
      />
      <TextField
        control={form.control}
        icon="tabler:number"
        label="Edition"
        name="edition"
        placeholder="Edition"
      />
      <TextField
        required
        control={form.control}
        icon="tabler:users"
        label="Authors"
        name="authors"
        placeholder="Authors"
      />
      <TextField
        required
        control={form.control}
        icon="tabler:building"
        label="Publisher"
        name="publisher"
        placeholder="Publisher"
      />
      <NumberField
        required
        control={form.control}
        icon="tabler:calendar"
        label="Publication Year"
        name="year_published"
        placeholder="20xx"
      />
      <NumberField
        control={form.control}
        icon="tabler:file-text"
        label="Page Count"
        name="page_count"
        placeholder="0"
      />
      <ListboxField
        multiple
        required
        control={form.control}
        icon="tabler:language"
        label="Languages"
        name="languages"
        options={languageOptions}
      />
      <FileField
        control={form.control}
        icon="tabler:photo"
        label="Cover"
        name="thumbnail"
        sources={{ url: true }}
      />
      {(isbn.trim() !== '' || title.trim() !== '') && (
        <Button
          icon="tabler:photo-search"
          variant="secondary"
          onClick={openCoverPicker}
        >
          pickCover
        </Button>
      )}
      {formats.includes('ebook') && (
        <FileField
          required
          control={form.control}
          icon="tabler:file-upload"
          label="Upload Book File"
          mimeTypes={{
            application: ['pdf', 'epub+zip']
          }}
          name="file"
        />
      )}
    </FormModal>
  )
}

export default ModifyBookModal
