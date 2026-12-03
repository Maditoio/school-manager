'use client'

import { useCallback, useEffect, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { ADMIN_NAV_ITEMS, DEPUTY_ADMIN_NAV_ITEMS } from '@/lib/admin-nav'
import { useAdminUi } from '@/lib/use-admin-ui'

/**
 * Shared page plumbing for the Resources modules (assets, stock, books, loans):
 * role guard, nav items, layout user, namespaced message lookup and date formatting.
 */
export function useResourcePage(namespace: string) {
  const router = useRouter()
  const { data: session, status } = useSession()
  const { locale, languageMessages, tCommon } = useAdminUi()

  const messages = useMemo(
    () => ((languageMessages as Record<string, unknown>)[namespace] || {}) as Record<string, string>,
    [languageMessages, namespace]
  )
  const t = useCallback((key: string, fallback: string) => messages[key] || fallback, [messages])

  const role = session?.user?.role
  const isAllowed = role === 'SCHOOL_ADMIN' || role === 'DEPUTY_ADMIN'

  useEffect(() => {
    if (status === 'unauthenticated') router.replace('/login')
    else if (status === 'authenticated' && !isAllowed) router.replace('/login')
  }, [status, isAllowed, router])

  const dateLocale = locale === 'fr' ? 'fr-FR' : locale === 'sw' ? 'sw-TZ' : 'en-GB'

  const formatDate = useCallback(
    (value: string | Date | null | undefined) => {
      if (!value) return '—'
      const date = typeof value === 'string' ? new Date(value) : value
      if (Number.isNaN(date.getTime())) return '—'
      return date.toLocaleDateString(dateLocale, { timeZone: 'UTC' })
    },
    [dateLocale]
  )

  const formatDateTime = useCallback(
    (value: string | Date | null | undefined) => {
      if (!value) return '—'
      const date = typeof value === 'string' ? new Date(value) : value
      if (Number.isNaN(date.getTime())) return '—'
      return date.toLocaleString(dateLocale)
    },
    [dateLocale]
  )

  const navItems = role === 'DEPUTY_ADMIN' ? DEPUTY_ADMIN_NAV_ITEMS : ADMIN_NAV_ITEMS

  const layoutUser = session?.user
    ? {
        name: `${session.user.firstName || ''} ${session.user.lastName || ''}`.trim() || 'Admin',
        role: role === 'DEPUTY_ADMIN' ? 'Deputy Admin' : 'School Admin',
        email: session.user.email,
      }
    : null

  return {
    session,
    status,
    isReady: status === 'authenticated' && isAllowed,
    locale,
    t,
    tCommon,
    dateLocale,
    formatDate,
    formatDateTime,
    navItems,
    layoutUser,
  }
}

/** Pull a readable message out of our API error shapes (string or zod issues). */
export function apiErrorMessage(payload: unknown, fallback: string): string {
  const error = (payload as { error?: unknown } | null)?.error
  if (typeof error === 'string') return error
  if (Array.isArray(error) && typeof (error[0] as { message?: unknown } | undefined)?.message === 'string') {
    return String((error[0] as { message: string }).message)
  }
  return fallback
}

export type SortDir = 'asc' | 'desc'

export function sortRows<T>(
  rows: T[],
  key: string,
  dir: SortDir,
  accessors: Record<string, (row: T) => string | number | null | undefined>
): T[] {
  const get = accessors[key]
  if (!get) return rows
  const factor = dir === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    const av = get(a)
    const bv = get(b)
    if (av == null && bv == null) return 0
    if (av == null) return 1
    if (bv == null) return -1
    if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * factor
    return String(av).localeCompare(String(bv), undefined, { numeric: true, sensitivity: 'base' }) * factor
  })
}
