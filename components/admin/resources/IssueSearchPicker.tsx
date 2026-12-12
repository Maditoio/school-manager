'use client'

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Search, X } from 'lucide-react'

export type IssueSearchItem = {
  id: string
  title: string
  subtitle?: string | null
  meta?: ReactNode
  disabled?: boolean
}

type IssueSearchPickerProps = {
  label: string
  placeholder: string
  hint: string
  emptyLabel: string
  loadingLabel: string
  changeLabel: string
  query: string
  onQueryChange: (value: string) => void
  results: IssueSearchItem[]
  loading: boolean
  selected: IssueSearchItem | null
  onSelect: (item: IssueSearchItem) => void
  onClear: () => void
}

export function IssueSearchPicker({
  label,
  placeholder,
  hint,
  emptyLabel,
  loadingLabel,
  changeLabel,
  query,
  onQueryChange,
  results,
  loading,
  selected,
  onSelect,
  onClear,
}: IssueSearchPickerProps) {
  const inputId = useId()
  const listId = useId()
  const wrapRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)

  const trimmed = query.trim()
  const showList = open && !selected && trimmed.length > 0

  useEffect(() => {
    setActiveIndex(0)
  }, [query, results])

  useEffect(() => {
    const onPointer = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onPointer)
    return () => document.removeEventListener('mousedown', onPointer)
  }, [])

  const choose = (item: IssueSearchItem) => {
    if (item.disabled) return
    onSelect(item)
    setOpen(false)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      setOpen(false)
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      const item = results[activeIndex]
      if (item) choose(item)
      return
    }
    if (!showList || results.length === 0) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((index) => Math.min(index + 1, results.length - 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((index) => Math.max(index - 1, 0))
    }
  }

  if (selected) {
    return (
      <div>
        <p className="mb-2 block text-sm font-medium ui-text-secondary">{label}</p>
        <div className="flex items-start justify-between gap-3 rounded-[10px] border border-(--border-subtle) bg-(--surface-soft) px-3 py-2.5">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium ui-text-primary">{selected.title}</p>
            {selected.subtitle ? (
              <p className="mt-0.5 truncate text-xs ui-text-secondary">{selected.subtitle}</p>
            ) : null}
            {selected.meta ? <div className="mt-1.5">{selected.meta}</div> : null}
          </div>
          <button
            type="button"
            onClick={() => {
              onClear()
              window.setTimeout(() => inputRef.current?.focus(), 0)
            }}
            className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-[#635bff] transition-colors hover:text-[#5146e8]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            {changeLabel}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div ref={wrapRef} className="relative">
      <label htmlFor={inputId} className="mb-2 block text-sm font-medium ui-text-secondary">
        {label}
      </label>
      <div className="ui-search-field">
        <Search className="ui-search-field__icon" aria-hidden="true" />
        <input
          ref={inputRef}
          id={inputId}
          type="search"
          autoComplete="off"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          className="ui-input ui-input-search !h-[34px] !min-h-[34px]"
          placeholder={placeholder}
          value={query}
          onChange={(event) => {
            onQueryChange(event.target.value)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
        />
      </div>
      {!trimmed ? <p className="mt-1.5 text-xs ui-text-secondary">{hint}</p> : null}

      {showList ? (
        <div
          id={listId}
          role="listbox"
          className="mt-1 max-h-52 w-full overflow-y-auto rounded-[10px] border border-(--border-subtle) bg-(--surface)"
        >
          {loading ? (
            <p className="px-3 py-2.5 text-sm ui-text-secondary">{loadingLabel}</p>
          ) : results.length === 0 ? (
            <p className="px-3 py-2.5 text-sm ui-text-secondary">{emptyLabel}</p>
          ) : (
            results.map((item, index) => {
              const active = index === activeIndex
              return (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  disabled={item.disabled}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => choose(item)}
                  className={`flex w-full items-start justify-between gap-3 border-b border-(--border-subtle) px-3 py-2.5 text-left transition-colors last:border-b-0 ${
                    item.disabled
                      ? 'cursor-not-allowed opacity-60'
                      : active
                        ? 'bg-(--accent-soft)'
                        : 'hover:bg-(--surface-soft)'
                  }`}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium ui-text-primary">{item.title}</span>
                    {item.subtitle ? (
                      <span className="mt-0.5 block truncate text-xs ui-text-secondary">{item.subtitle}</span>
                    ) : null}
                  </span>
                  {item.meta ? <span className="shrink-0 pt-0.5">{item.meta}</span> : null}
                </button>
              )
            })
          )}
        </div>
      ) : null}
    </div>
  )
}
