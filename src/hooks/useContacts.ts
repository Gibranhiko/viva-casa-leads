import { useCallback, useRef, useState } from 'react'
import { api } from '@/lib/api'
import { failed } from '@/lib/contacts'

export function useContacts<T>(kind: string) {
  const [leads, setLeads] = useState<T[]>([])
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const cursor = useRef<string | null | undefined>(undefined)
  const busy = useRef(false)
  const load = useCallback(
    async (more: boolean) => {
      if (busy.current || (!more && cursor.current !== undefined) || (more && !cursor.current)) return
      busy.current = true
      const toggle = more ? setLoadingMore : setLoading
      toggle(true)
      try {
        const page = await api<{ rows: { createdAt: number }[]; next: string | null }>('contacts', {
          kind,
          cursor: cursor.current || null,
        })
        cursor.current = page.next
        setHasMore(!!page.next)
        const rows = page.rows.map(
          (row) =>
            ({
              zonasInteres: [],
              redFlags: [],
              ...Object.fromEntries(Object.entries(row).filter(([, v]) => v != null)),
              createdAt: new Date(row.createdAt),
            }) as T,
        )
        setLeads((prev) => (more ? [...prev, ...rows] : rows))
      } catch {
        failed()
      } finally {
        busy.current = false
        toggle(false)
      }
    },
    [kind],
  )
  return {
    leads,
    loading,
    loadingMore,
    hasMore,
    loadInitial: useCallback(() => load(false), [load]),
    loadMore: useCallback(() => load(true), [load]),
  }
}
