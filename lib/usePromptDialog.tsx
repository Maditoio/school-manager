'use client'

import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'
import PromptDialog from '@/components/ui/PromptDialog'

interface PromptOptions {
  title: string
  description: string
  label?: string
  placeholder?: string
  confirmLabel?: string
  cancelLabel?: string
  inputType?: 'text' | 'password'
  minLength?: number
}

interface PromptDialogContextValue {
  prompt: (options: PromptOptions) => Promise<string | null>
}

type PendingState = {
  id: number
  options: PromptOptions
  resolve: (value: string | null) => void
} | null

const PromptDialogContext = createContext<PromptDialogContextValue | undefined>(undefined)

export function PromptDialogProvider({ children }: { children: React.ReactNode }) {
  const [pending, setPending] = useState<PendingState>(null)
  const [isClosing, setIsClosing] = useState(false)
  const closeTimerRef = useRef<number | null>(null)
  const requestCounterRef = useRef(0)

  const closeDialog = useCallback(() => {
    setIsClosing(true)
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current)
    }
    closeTimerRef.current = window.setTimeout(() => {
      setPending(null)
      setIsClosing(false)
    }, 180)
  }, [])

  const prompt = useCallback((options: PromptOptions) => {
    return new Promise<string | null>((resolve) => {
      setIsClosing(false)
      requestCounterRef.current += 1
      setPending({ id: requestCounterRef.current, options, resolve })
    })
  }, [])

  const handleClose = useCallback(() => {
    if (!pending) return
    pending.resolve(null)
    closeDialog()
  }, [pending, closeDialog])

  const handleSubmit = useCallback(
    (value: string) => {
      if (!pending) return
      pending.resolve(value)
      closeDialog()
    },
    [pending, closeDialog]
  )

  const value = useMemo(() => ({ prompt }), [prompt])

  return (
    <PromptDialogContext.Provider value={value}>
      {children}
      {pending ? (
        <PromptDialog
          key={pending.id}
          isOpen={!isClosing}
          isClosing={isClosing}
          title={pending.options.title}
          description={pending.options.description}
          label={pending.options.label}
          placeholder={pending.options.placeholder}
          confirmLabel={pending.options.confirmLabel}
          cancelLabel={pending.options.cancelLabel}
          inputType={pending.options.inputType}
          minLength={pending.options.minLength}
          onClose={handleClose}
          onSubmit={handleSubmit}
        />
      ) : null}
    </PromptDialogContext.Provider>
  )
}

export function usePromptDialog() {
  const context = useContext(PromptDialogContext)
  if (!context) {
    throw new Error('usePromptDialog must be used within PromptDialogProvider')
  }
  return context
}
