'use client'

import { useEffect, type ReactNode } from 'react'

type ResourceModalProps = {
  title: string
  subtitle?: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  size?: 'md' | 'lg' | 'xl'
}

const SIZE_CLASS: Record<NonNullable<ResourceModalProps['size']>, string> = {
  md: 'max-w-md',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
}

/** Flat modal matching the existing admin dialogs (overlay token, 10px card, border). */
export function ResourceModal({ title, subtitle, onClose, children, footer, size = 'md' }: ResourceModalProps) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-(--overlay) p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div
        className={`flex max-h-[90vh] w-full ${SIZE_CLASS[size]} flex-col rounded-[10px] border border-(--border-subtle) bg-(--surface)`}
      >
        <div className="border-b border-(--border-subtle) px-5 py-4">
          <h2 className="text-[1.25rem] font-semibold ui-text-primary">{title}</h2>
          {subtitle ? <p className="mt-1 text-sm ui-text-secondary">{subtitle}</p> : null}
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? (
          <div className="flex justify-end gap-2 border-t border-(--border-subtle) px-5 py-3">{footer}</div>
        ) : null}
      </div>
    </div>
  )
}

/** Compact read-only key/value used inside details modals. */
export function DetailField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.07em] ui-text-secondary">{label}</p>
      <div className="mt-1 break-words text-sm ui-text-primary">{children}</div>
    </div>
  )
}
