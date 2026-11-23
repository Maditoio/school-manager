'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { KeyRound } from 'lucide-react'

export interface PromptDialogProps {
  isOpen: boolean
  isClosing?: boolean
  title: string
  description: string
  label?: string
  placeholder?: string
  confirmLabel?: string
  cancelLabel?: string
  inputType?: 'text' | 'password'
  minLength?: number
  onClose: () => void
  onSubmit: (value: string) => void
}

export default function PromptDialog({
  isOpen,
  isClosing = false,
  title,
  description,
  label = 'Value',
  placeholder = '',
  confirmLabel = 'Continue',
  cancelLabel = 'Cancel',
  inputType = 'text',
  minLength = 0,
  onClose,
  onSubmit,
}: PromptDialogProps) {
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLInputElement | null>(null)
  const panelRef = useRef<HTMLDivElement | null>(null)
  const lastFocusedElementRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (!isOpen) return
    setValue('')
    setError('')
    lastFocusedElementRef.current = document.activeElement as HTMLElement | null
    const timer = window.setTimeout(() => inputRef.current?.focus(), 120)
    return () => {
      window.clearTimeout(timer)
      lastFocusedElementRef.current?.focus?.()
    }
  }, [isOpen])

  const dialogTitleId = useMemo(
    () => `prompt-dialog-title-${title.replace(/\s+/g, '-').toLowerCase()}`,
    [title]
  )
  const dialogDescriptionId = useMemo(
    () => `prompt-dialog-desc-${title.replace(/\s+/g, '-').toLowerCase()}`,
    [title]
  )

  const handleSubmit = () => {
    const trimmed = value.trim()
    if (minLength > 0 && trimmed.length < minLength) {
      setError(`Must be at least ${minLength} characters`)
      return
    }
    if (!trimmed) {
      setError('This field is required')
      return
    }
    onSubmit(trimmed)
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      onClose()
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      handleSubmit()
    }
  }

  if (typeof document === 'undefined' || (!isOpen && !isClosing)) return null

  const panelEntering = isOpen && !isClosing

  return createPortal(
    <div className="fixed inset-0 z-[130]" aria-hidden={false}>
      <div
        className="absolute inset-0"
        onClick={onClose}
        style={{
          backgroundColor: 'rgba(0,0,0,0.75)',
          opacity: panelEntering ? 1 : 0,
          transition: 'opacity 200ms ease',
        }}
      />

      <div className="absolute inset-0 flex items-center justify-center p-4">
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={dialogTitleId}
          aria-describedby={dialogDescriptionId}
          onKeyDown={handleKeyDown}
          className="relative w-[90vw] max-w-md overflow-hidden"
          style={{
            background: '#111420',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: 20,
            boxShadow: '0 32px 80px rgba(0,0,0,0.65)',
            padding: 28,
            opacity: panelEntering ? 1 : 0,
            transform: panelEntering ? 'scale(1)' : 'scale(0.92)',
            transition: panelEntering
              ? 'transform 260ms cubic-bezier(0.34, 1.56, 0.64, 1), opacity 260ms ease'
              : 'transform 180ms ease, opacity 180ms ease',
          }}
        >
          <div className="flex justify-center">
            <div
              className="flex h-14 w-14 items-center justify-center rounded-full"
              style={{
                background: 'rgba(99,91,255,0.12)',
                border: '1px solid rgba(99,91,255,0.28)',
              }}
            >
              <KeyRound className="h-6 w-6" style={{ color: '#635bff' }} />
            </div>
          </div>

          <h2
            id={dialogTitleId}
            className="mt-4 text-center text-[1.125rem] font-bold"
            style={{ color: '#e2e8f0' }}
          >
            {title}
          </h2>
          <p
            id={dialogDescriptionId}
            className="mx-auto mt-2 max-w-sm text-center text-sm"
            style={{ color: '#94a3b8', lineHeight: 1.6 }}
          >
            {description}
          </p>

          <div className="mt-5">
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.07em] text-[#8898aa]">
              {label}
            </label>
            <input
              ref={inputRef}
              type={inputType}
              value={value}
              onChange={(e) => {
                setValue(e.target.value)
                if (error) setError('')
              }}
              placeholder={placeholder}
              className="w-full rounded-[8px] border border-white/10 bg-[#1a1f2e] px-3 py-2.5 text-sm text-[#e2e8f0] outline-none placeholder:text-[#64748b] focus:border-[#635bff] focus:ring-2 focus:ring-[#635bff]/25"
              autoComplete="new-password"
            />
            {error ? <p className="mt-1.5 text-sm text-[#fa755a]">{error}</p> : null}
          </div>

          <div className="mt-6 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-11 rounded-xl text-sm font-semibold transition-all duration-150 active:scale-[0.98]"
              style={{
                background: 'rgba(255,255,255,0.06)',
                color: '#cbd5e1',
                border: '1px solid rgba(255,255,255,0.08)',
              }}
            >
              {cancelLabel}
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              className="h-11 rounded-xl text-sm font-bold text-white transition-all duration-150 hover:brightness-110 active:scale-[0.98]"
              style={{ backgroundColor: '#635bff' }}
            >
              {confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  )
}
