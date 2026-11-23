'use client'

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { getClientLocale, translateText } from '@/lib/client-i18n'
import {
  ArrowDownUp,
  ChevronLeft,
  ChevronRight,
  Download,
  Filter,
  MoreHorizontal,
  Search,
} from 'lucide-react'

function placeFixedMenu(
  buttonRect: DOMRect,
  menuWidth: number,
  menuHeight: number
): { top: number; left: number } {
  const gap = 6
  const padding = 8
  let left = Math.min(
    Math.max(padding, buttonRect.right - menuWidth),
    window.innerWidth - menuWidth - padding
  )
  let top = buttonRect.bottom + gap
  if (
    top + menuHeight > window.innerHeight - padding &&
    buttonRect.top - gap - menuHeight >= padding
  ) {
    top = buttonRect.top - gap - menuHeight
  }
  return { top, left }
}

type RowData = object

type TableColumn<T extends RowData = RowData> = {
  key: string
  label: string
  sortable?: boolean
  renderCell?: (row: T) => React.ReactNode
  exportValue?: (row: T) => string | number | boolean | null | undefined
}

type TableAction<T extends RowData = RowData> = {
  label: string
  danger?: boolean
  onClick?: (row: T) => void
}

type FilterOption = {
  value: string
  label: string
}

type TableProps<T extends RowData = RowData> = {
  title?: string
  columns?: TableColumn<T>[]
  data?: T[]
  onSort?: (key: string) => void
  onSearch?: (value: string) => void
  onPageChange?: (page: number) => void
  page?: number
  pageSize?: number
  totalCount?: number
  loading?: boolean
  emptyMessage?: string
  searchPlaceholder?: string
  filterLabel?: string
  filterOptions?: FilterOption[]
  activeFilter?: string
  onFilterChange?: (value: string) => void
  onFilterClick?: () => void
  onExport?: () => void
  headerControls?: React.ReactNode
  getRowActions?: (row: T) => TableAction<T>[]
  onRowClick?: (row: T) => void
  rowKey?: string
  ariaLabel?: string
  selectable?: boolean
  selectedKeys?: Array<string | number>
  onSelectionChange?: (keys: Array<string | number>) => void
}

function buildPageWindow(currentPage: number, totalPages: number) {
  if (totalPages <= 5) {
    return Array.from({ length: totalPages }, (_, index) => index + 1)
  }

  if (currentPage <= 3) {
    return [1, 2, 3, 4, 5]
  }

  if (currentPage >= totalPages - 2) {
    return [totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages]
  }

  return [currentPage - 2, currentPage - 1, currentPage, currentPage + 1, currentPage + 2]
}

function formatRange(startIndex: number, endIndex: number, totalCount: number, locale: ReturnType<typeof getClientLocale>) {
  const showing = translateText('Showing', locale)
  const ofWord = translateText('of', locale)
  const results = translateText('results', locale)
  if (totalCount === 0) return `${showing} 0 ${ofWord} 0 ${results}`
  return `${showing} ${startIndex + 1}–${Math.min(endIndex, totalCount)} ${ofWord} ${totalCount} ${results}`
}

function normalizeExportValue(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (value instanceof Date) return value.toISOString()
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value)
  }
  return ''
}

function escapeCsvCell(value: string): string {
  const escaped = value.replaceAll('"', '""')
  if (/[",\n\r]/.test(escaped)) {
    return `"${escaped}"`
  }
  return escaped
}

export default function Table<T extends RowData = RowData>({
  title = 'Data Table',
  columns = [],
  data = [],
  onSort,
  onSearch,
  onPageChange,
  page = 1,
  pageSize = 10,
  totalCount,
  loading = false,
  emptyMessage = 'No records found.',
  searchPlaceholder = 'Search...',
  filterLabel = 'Filter',
  filterOptions,
  activeFilter,
  onFilterChange,
  onFilterClick,
  onExport,
  headerControls,
  getRowActions,
  onRowClick,
  rowKey = 'id',
  ariaLabel,
  selectable = false,
  selectedKeys,
  onSelectionChange,
}: TableProps<T>) {
  const locale = getClientLocale()
  const tTitle = translateText(title, locale)
  const tEmptyMessage = translateText(emptyMessage, locale)
  const tFilterLabel = translateText(filterLabel, locale)
  const tSearchPlaceholder = translateText(searchPlaceholder, locale)

  const [searchValue, setSearchValue] = useState('')
  const [selectedRowKey, setSelectedRowKey] = useState<string | number | null>(null)
  const [openMenuState, setOpenMenuState] = useState<{
    key: string | number
    top: number
    left: number
    ready: boolean
    buttonRect: { top: number; bottom: number; left: number; right: number }
    row: T
    actions: TableAction<T>[]
  } | null>(null)
  const [isFilterOpen, setIsFilterOpen] = useState(false)
  const [menuPortalReady, setMenuPortalReady] = useState(false)

  const menuContainerRef = useRef<HTMLDivElement | null>(null)
  const filterContainerRef = useRef<HTMLDivElement | null>(null)
  const menuTriggerRef = useRef<HTMLButtonElement | null>(null)

  const resolvedTotal = Number.isFinite(totalCount) ? Number(totalCount) : data.length
  const resolvedPage = Math.max(1, Math.min(page, Math.max(1, Math.ceil(resolvedTotal / pageSize))))
  const startIndex = (resolvedPage - 1) * pageSize
  const endIndex = startIndex + pageSize
  const totalPages = Math.max(1, Math.ceil(resolvedTotal / pageSize))

  const visibleRows = Number.isFinite(totalCount) ? data : data.slice(startIndex, endIndex)

  const pageWindow = useMemo(() => buildPageWindow(resolvedPage, totalPages), [resolvedPage, totalPages])

  const selectedKeySet = useMemo(
    () => new Set((selectedKeys ?? []).map((key) => String(key))),
    [selectedKeys]
  )

  const visibleRowKeys = useMemo(
    () =>
      visibleRows.map((row, rowIndex) => {
        const rowRecord = row as Record<string, unknown>
        return String(rowRecord[rowKey] ?? `${rowIndex}`)
      }),
    [visibleRows, rowKey]
  )

  const allVisibleSelected =
    selectable && visibleRowKeys.length > 0 && visibleRowKeys.every((key) => selectedKeySet.has(key))
  const someVisibleSelected =
    selectable && visibleRowKeys.some((key) => selectedKeySet.has(key)) && !allVisibleSelected

  const toggleRowSelection = (key: string | number) => {
    if (!onSelectionChange) return
    const keyStr = String(key)
    const next = new Set(selectedKeySet)
    if (next.has(keyStr)) next.delete(keyStr)
    else next.add(keyStr)
    onSelectionChange(Array.from(next))
  }

  const toggleSelectAllVisible = () => {
    if (!onSelectionChange) return
    const next = new Set(selectedKeySet)
    if (allVisibleSelected) {
      visibleRowKeys.forEach((key) => next.delete(key))
    } else {
      visibleRowKeys.forEach((key) => next.add(key))
    }
    onSelectionChange(Array.from(next))
  }

  useEffect(() => {
    setMenuPortalReady(true)
  }, [])

  useLayoutEffect(() => {
    if (!openMenuState || !menuContainerRef.current) return

    const menu = menuContainerRef.current
    const buttonRect = new DOMRect(
      openMenuState.buttonRect.left,
      openMenuState.buttonRect.top,
      openMenuState.buttonRect.right - openMenuState.buttonRect.left,
      openMenuState.buttonRect.bottom - openMenuState.buttonRect.top
    )
    const next = placeFixedMenu(buttonRect, menu.offsetWidth, menu.offsetHeight)
    if (
      !openMenuState.ready ||
      next.top !== openMenuState.top ||
      next.left !== openMenuState.left
    ) {
      setOpenMenuState((prev) => (prev ? { ...prev, ...next, ready: true } : prev))
    }
  }, [openMenuState])

  useEffect(() => {
    const handleDocumentClick = (event: MouseEvent) => {
      const target = event.target as Node
      const clickedMenu = menuContainerRef.current?.contains(target)
      const clickedTrigger = menuTriggerRef.current?.contains(target)
      const clickedFilter = filterContainerRef.current?.contains(target)

      if (!clickedMenu && !clickedTrigger) {
        setOpenMenuState(null)
      }

      if (!clickedFilter) {
        setIsFilterOpen(false)
      }
    }

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenMenuState(null)
        setIsFilterOpen(false)
      }
    }

    const closeMenu = () => {
      setOpenMenuState(null)
    }

    document.addEventListener('mousedown', handleDocumentClick)
    document.addEventListener('keydown', handleEscape)
    window.addEventListener('scroll', closeMenu, true)
    window.addEventListener('resize', closeMenu)
    return () => {
      document.removeEventListener('mousedown', handleDocumentClick)
      document.removeEventListener('keydown', handleEscape)
      window.removeEventListener('scroll', closeMenu, true)
      window.removeEventListener('resize', closeMenu)
    }
  }, [])

  const handleSearchChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const next = event.target.value
    setSearchValue(next)
    onSearch?.(next)
    onPageChange?.(1)
  }

  const handlePageChange = (nextPage: number) => {
    const bounded = Math.max(1, Math.min(nextPage, totalPages))
    if (bounded === resolvedPage) return
    onPageChange?.(bounded)
  }

  const handleExport = () => {
    if (onExport) {
      onExport()
      return
    }

    const rowsForExport = visibleRows
    const csvHeader = columns.map((column) => escapeCsvCell(column.label)).join(',')
    const csvRows = rowsForExport.map((row) => {
      const rowRecord = row as Record<string, unknown>
      const cells = columns.map((column) => {
        const rawValue = column.exportValue ? column.exportValue(row) : rowRecord[column.key]
        return escapeCsvCell(normalizeExportValue(rawValue))
      })
      return cells.join(',')
    })

    const csvContent = [csvHeader, ...csvRows].join('\n')
    const blob = new Blob(['\uFEFF', csvContent], { type: 'text/csv;charset=utf-8;' })
    const blobUrl = URL.createObjectURL(blob)
    const link = document.createElement('a')
    const slug = (title || 'table-data')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')

    link.href = blobUrl
    link.download = `${slug || 'table-data'}.csv`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(blobUrl)
  }

  const renderHeaderCell = (column: TableColumn<T>) => {
    const sortable = Boolean(column.sortable)
    const tLabel = translateText(column.label, locale)
    const isActions = column.key === 'actions'

    if (!sortable) {
      return <span className={isActions ? 'block text-right' : undefined}>{tLabel}</span>
    }

    return (
      <button
        type="button"
        onClick={() => onSort?.(column.key)}
        className={`group inline-flex items-center gap-1.5 text-inherit ${
          isActions ? 'w-full justify-end text-right' : 'text-left'
        }`}
      >
        <span>{tLabel}</span>
        <ArrowDownUp className="h-3.5 w-3.5 opacity-0 transition-opacity duration-150 ease-in-out group-hover:opacity-70" />
      </button>
    )
  }

  const renderStatusPill = (value: unknown) => {
    const normalized = String(value || '').toUpperCase()

    if (normalized.includes('ACTIVE') || normalized.includes('PAID') || normalized.includes('GRADED') || normalized.includes('PRESENT')) {
      return <span className="ui-status ui-status-success">{String(value)}</span>
    }

    if (normalized.includes('PENDING') || normalized.includes('PARTIAL') || normalized.includes('LATE') || normalized.includes('NOT GRADED')) {
      return <span className="ui-status ui-status-pending">{String(value)}</span>
    }

    return <span className="ui-status ui-status-danger">{String(value)}</span>
  }

  return (
    <section
      className="ui-table-wrap relative overflow-visible"
      aria-label={ariaLabel || title || 'Data table'}
    >
      <div className="ui-table-toolbar px-4 sm:px-5">
        <h3 className="truncate text-[0.9375rem] font-semibold ui-text-primary">{tTitle}</h3>

        <div className="ui-table-toolbar-controls">
          <label className="ui-search-field hidden w-52 sm:block">
            <Search className="ui-search-field__icon" aria-hidden />
            <input
              type="search"
              value={searchValue}
              onChange={handleSearchChange}
              placeholder={tSearchPlaceholder}
              className="ui-input ui-input-search w-full text-[0.75rem]"
              style={{
                background: 'var(--field-bg)',
                color: 'var(--text-primary)',
                borderColor: 'var(--border-subtle)',
              }}
              aria-label="Search table"
            />
          </label>

          {headerControls ? <div className="flex flex-wrap items-center gap-2">{headerControls}</div> : null}

          <div className="relative" ref={filterContainerRef}>
            <button
              type="button"
              onClick={() => {
                if (filterOptions?.length) {
                  setIsFilterOpen((prev) => !prev)
                } else {
                  onFilterClick?.()
                }
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[0.75rem] font-medium transition-all duration-150 ease focus-visible:outline-none"
              style={{
                borderColor: 'var(--border-subtle)',
                background: 'var(--field-bg)',
                color: 'var(--text-primary)',
              }}
              aria-label="Filter table"
              onMouseEnter={(event) => {
                event.currentTarget.style.background = 'var(--field-focus-bg)'
              }}
              onMouseLeave={(event) => {
                event.currentTarget.style.background = 'var(--field-bg)'
              }}
            >
              <Filter className="h-3.5 w-3.5" />
              <span>{tFilterLabel}</span>
            </button>

            {filterOptions?.length && isFilterOpen ? (
              <div
                className="ui-popover absolute right-0 z-90 mt-1.5 min-w-44 max-w-80 rounded-[10px] p-1.5"
                style={{ width: 'max-content' }}
              >
                {filterOptions.map((option) => {
                  const active = option.value === activeFilter
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => {
                        onFilterChange?.(option.value)
                        onPageChange?.(1)
                        setIsFilterOpen(false)
                      }}
                      className="flex w-full items-center whitespace-nowrap rounded-lg px-3 py-2 text-left text-sm transition-all duration-150 ease-in-out"
                      style={{
                        background: active ? 'var(--accent-soft)' : 'transparent',
                        color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                      }}
                      onMouseEnter={(event) => {
                        if (!active) {
                          event.currentTarget.style.background = 'var(--field-bg)'
                          event.currentTarget.style.color = 'var(--text-primary)'
                        }
                      }}
                      onMouseLeave={(event) => {
                        if (!active) {
                          event.currentTarget.style.background = 'transparent'
                          event.currentTarget.style.color = 'var(--text-secondary)'
                        }
                      }}
                    >
                      {translateText(option.label, locale)}
                    </button>
                  )
                })}
              </div>
            ) : null}
          </div>

          <button
            type="button"
            onClick={handleExport}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-all duration-200 ease-in-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/45"
            style={{
              borderColor: 'var(--border-subtle)',
              background: 'var(--field-bg)',
              color: 'var(--text-primary)',
            }}
            aria-label="Export table data"
            onMouseEnter={(event) => {
              event.currentTarget.style.background = 'var(--field-focus-bg)'
            }}
            onMouseLeave={(event) => {
              event.currentTarget.style.background = 'var(--field-bg)'
            }}
          >
            <Download className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="max-w-full overflow-x-auto">
        <table className="ui-table no-table-stripes min-w-full table-auto">
          <thead>
            <tr className="text-left">
              {selectable ? (
                <th className="w-10">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    ref={(el) => {
                      if (el) el.indeterminate = someVisibleSelected
                    }}
                    onChange={toggleSelectAllVisible}
                    aria-label={translateText('Select all on this page', locale)}
                    className="h-4 w-4 rounded border-(--border-subtle) accent-[#635bff]"
                  />
                </th>
              ) : null}
              {columns.map((column) => (
                <th
                  key={column.key}
                  className={column.key === 'actions' ? 'text-right' : undefined}
                >
                  {renderHeaderCell(column)}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {loading
              ? Array.from({ length: Math.min(pageSize, 6) }).map((_, index) => (
                  <tr key={`skeleton-${index}`}>
                    {selectable ? <td /> : null}
                    {columns.map((column) => (
                      <td key={`${column.key}-${index}`}>
                        <div
                          className="h-4 w-full rounded-md"
                          style={{
                            background:
                              'linear-gradient(90deg, color-mix(in srgb, var(--text-secondary) 12%, transparent) 0%, color-mix(in srgb, var(--text-secondary) 24%, transparent) 50%, color-mix(in srgb, var(--text-secondary) 12%, transparent) 100%)',
                            backgroundSize: '200% 100%',
                            animation: 'table-shimmer 1.2s linear infinite',
                          }}
                        />
                      </td>
                    ))}
                  </tr>
                ))
              : visibleRows.map((row, rowIndex) => {
                  const rowRecord = row as Record<string, unknown>
                  const key = (rowRecord[rowKey] ?? `${rowIndex}`) as string | number
                  const actions = getRowActions?.(row) ?? []
                  const isSelected = key === selectedRowKey
                  const isChecked = selectedKeySet.has(String(key))

                  return (
                    <tr
                      key={String(key)}
                      onClick={() => {
                        setSelectedRowKey(key)
                        onRowClick?.(row)
                      }}
                      className={`group transition-colors duration-150 ease ${
                        onRowClick ? 'cursor-pointer' : ''
                      }`}
                      style={
                        isChecked || isSelected
                          ? {
                              background: 'color-mix(in srgb, var(--accent-soft) 70%, transparent)',
                              boxShadow: 'inset 3px 0 0 #635bff',
                            }
                          : undefined
                      }
                    >
                      {selectable ? (
                        <td onClick={(event) => event.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleRowSelection(key)}
                            aria-label={translateText('Select row', locale)}
                            className="h-4 w-4 rounded border-(--border-subtle) accent-[#635bff]"
                          />
                        </td>
                      ) : null}
                      {columns.map((column) => {
                        if (column.key === 'actions') {
                          return (
                            <td key={`${key}-${column.key}`} className="text-right">
                              <div className="relative inline-flex">
                                <button
                                  type="button"
                                  ref={openMenuState?.key === key ? menuTriggerRef : undefined}
                                  onClick={(event) => {
                                    event.stopPropagation()
                                    const rect = event.currentTarget.getBoundingClientRect()
                                    const estimatedHeight = Math.max(48, actions.length * 40 + 12)
                                    const provisional = placeFixedMenu(rect, 176, estimatedHeight)

                                    setOpenMenuState((prev) => {
                                      if (prev?.key === key) {
                                        return null
                                      }

                                      return {
                                        key,
                                        top: provisional.top,
                                        left: provisional.left,
                                        ready: false,
                                        buttonRect: {
                                          top: rect.top,
                                          bottom: rect.bottom,
                                          left: rect.left,
                                          right: rect.right,
                                        },
                                        row,
                                        actions,
                                      }
                                    })
                                  }}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-all duration-150 ease"
                                  style={{
                                    borderColor: 'var(--border-subtle)',
                                    background: 'var(--field-bg)',
                                    color: 'var(--text-secondary)',
                                  }}
                                  aria-label="Open row actions"
                                  onMouseEnter={(e) => {
                                    e.currentTarget.style.background = 'var(--field-focus-bg)'
                                    e.currentTarget.style.color = 'var(--text-primary)'
                                  }}
                                  onMouseLeave={(e) => {
                                    e.currentTarget.style.background = 'var(--field-bg)'
                                    e.currentTarget.style.color = 'var(--text-secondary)'
                                  }}
                                >
                                  <MoreHorizontal className="h-4 w-4" />
                                </button>
                              </div>
                            </td>
                          )
                        }

                        const rendered: React.ReactNode = column.renderCell
                          ? column.renderCell(row)
                          : typeof rowRecord[column.key] === 'string' && column.key.toLowerCase().includes('status')
                            ? renderStatusPill(rowRecord[column.key])
                            : (rowRecord[column.key] as React.ReactNode) ?? '—'

                        return (
                          <td key={`${key}-${column.key}`}>
                            {rendered}
                          </td>
                        )
                      })}
                    </tr>
                  )
                })}

            {!loading && visibleRows.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length + (selectable ? 1 : 0)}
                  className="py-8 text-center text-sm ui-text-secondary"
                >
                  {tEmptyMessage}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <div
        className="flex min-h-13 items-center justify-between border-t px-4 sm:px-5"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <p className="text-[0.75rem] ui-text-secondary">{formatRange(startIndex, endIndex, resolvedTotal, locale)}</p>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handlePageChange(resolvedPage - 1)}
            disabled={resolvedPage === 1}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-all duration-200 ease-in-out disabled:cursor-not-allowed disabled:opacity-50"
            style={{
              borderColor: 'var(--border-subtle)',
              background: 'var(--field-bg)',
              color: 'var(--text-secondary)',
            }}
            aria-label="Previous page"
            onMouseEnter={(e) => {
              if (!e.currentTarget.disabled) {
                e.currentTarget.style.background = 'var(--field-focus-bg)'
                e.currentTarget.style.color = 'var(--text-primary)'
              }
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'var(--field-bg)'
              e.currentTarget.style.color = 'var(--text-secondary)'
            }}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          {pageWindow.map((pageNumber) => (
            <button
              key={pageNumber}
              type="button"
              onClick={() => handlePageChange(pageNumber)}
              className="inline-flex h-8 min-w-8 items-center justify-center rounded-lg border px-2 text-xs font-semibold transition-all duration-200 ease-in-out"
              style={
                pageNumber === resolvedPage
                  ? {
                      borderColor: 'color-mix(in srgb, var(--accent) 55%, transparent)',
                      background: 'var(--accent-soft)',
                      color: 'var(--text-primary)',
                    }
                  : {
                      borderColor: 'var(--border-subtle)',
                      background: 'var(--field-bg)',
                      color: 'var(--text-secondary)',
                    }
              }
              aria-label={`Page ${pageNumber}`}
              aria-current={pageNumber === resolvedPage ? 'page' : undefined}
              onMouseEnter={(e) => {
                if (pageNumber !== resolvedPage) {
                  e.currentTarget.style.background = 'var(--field-focus-bg)'
                  e.currentTarget.style.color = 'var(--text-primary)'
                }
              }}
              onMouseLeave={(e) => {
                if (pageNumber !== resolvedPage) {
                  e.currentTarget.style.background = 'var(--field-bg)'
                  e.currentTarget.style.color = 'var(--text-secondary)'
                }
              }}
            >
              {pageNumber}
            </button>
          ))}

          <button
            type="button"
            onClick={() => handlePageChange(resolvedPage + 1)}
            disabled={resolvedPage === totalPages}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-all duration-200 ease-in-out disabled:cursor-not-allowed disabled:opacity-50"
            style={{
              borderColor: 'var(--border-subtle)',
              background: 'var(--field-bg)',
              color: 'var(--text-secondary)',
            }}
            aria-label="Next page"
            onMouseEnter={(e) => {
              if (!e.currentTarget.disabled) {
                e.currentTarget.style.background = 'var(--field-focus-bg)'
                e.currentTarget.style.color = 'var(--text-primary)'
              }
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'var(--field-bg)'
              e.currentTarget.style.color = 'var(--text-secondary)'
            }}
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <style jsx>{`
        @keyframes table-shimmer {
          0% {
            background-position: 200% 0;
          }
          100% {
            background-position: -200% 0;
          }
        }
      `}</style>

      {openMenuState && menuPortalReady
        ? createPortal(
            <div
              ref={menuContainerRef}
              className="ui-popover fixed z-120 min-w-44 rounded-[10px] p-1.5"
              style={{
                top: openMenuState.top,
                left: openMenuState.left,
                visibility: openMenuState.ready ? 'visible' : 'hidden',
              }}
            >
              {openMenuState.actions.length > 0 ? (
                openMenuState.actions.map((action) => (
                  <button
                    key={action.label}
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation()
                      action.onClick?.(openMenuState.row)
                      setOpenMenuState(null)
                    }}
                    className="w-full rounded-lg px-3 py-2 text-left text-sm transition-colors"
                    style={{ color: action.danger ? '#be123c' : 'var(--text-primary)' }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = action.danger
                        ? 'rgba(244, 63, 94, 0.12)'
                        : 'var(--field-bg)'
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'transparent'
                    }}
                  >
                    {translateText(action.label, locale)}
                  </button>
                ))
              ) : (
                <div className="px-3 py-2 text-sm ui-text-secondary">No actions</div>
              )}
            </div>,
            document.body
          )
        : null}
    </section>
  )
}
