'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Download, Plus, Printer } from 'lucide-react'
import { DashboardLayout } from '@/components/layout/DashboardLayout'
import { Button } from '@/components/ui/Button'
import { Input, TextArea } from '@/components/ui/Form'
import Table from '@/components/ui/Table'
import { useToast } from '@/components/ui/Toast'
import { DetailCard, DetailTabs, KpiStrip, StatusPill } from '@/components/admin/detail'
import { IssueSearchPicker, type IssueSearchItem } from '@/components/admin/resources/IssueSearchPicker'
import { ResourceModal } from '@/components/admin/resources/ResourceModal'
import { useConfirmDialog } from '@/lib/useConfirmDialog'
import { downloadCsv, printReport } from '@/lib/resource-exports'
import { apiErrorMessage, sortRows, useResourcePage, type SortDir } from '@/lib/use-resource-page'

type LoanTab = 'issued' | 'overdue' | 'history'
type BorrowerType = 'STUDENT' | 'TEACHER'

interface LoanRow {
  id: string
  bookId: string
  bookTitle: string
  bookAuthor: string | null
  borrowerType: BorrowerType
  borrowerName: string
  borrowerDetail: string | null
  issuedAt: string
  dueDate: string
  returnedAt: string | null
  status: 'ISSUED' | 'RETURNED' | 'LOST'
  overdue: boolean
  daysOverdue: number
  notes: string | null
}

interface LoanSummary {
  issued: number
  overdue: number
  returned: number
  lost: number
}

interface BookOption {
  id: string
  title: string
  author: string | null
  isbn: string | null
  category: string | null
  shelfLocation: string | null
  available: number
  totalCopies: number
}

interface Borrower {
  id: string
  name: string
  detail: string | null
}

const PAGE_SIZE = 10
const FALLBACK_LOAN_DAYS = 14
const MIN_LOAN_DAYS = 1
const MAX_LOAN_DAYS = 365

/** Default due date = today + the school's loan period (still editable per loan). */
function defaultDueDate(loanDays: number) {
  const date = new Date()
  date.setDate(date.getDate() + loanDays)
  return date.toISOString().slice(0, 10)
}

export default function AdminBookLoansPage() {
  const { isReady, status, session, t, tCommon, formatDate, navItems, layoutUser } = useResourcePage('loansPage')
  const { showToast } = useToast()
  const { confirm } = useConfirmDialog()

  const [loans, setLoans] = useState<LoanRow[]>([])
  const [summary, setSummary] = useState<LoanSummary>({ issued: 0, overdue: 0, returned: 0, lost: 0 })
  const [schoolName, setSchoolName] = useState('')
  const [loading, setLoading] = useState(true)

  const [tab, setTab] = useState<LoanTab>('issued')
  const [searchTerm, setSearchTerm] = useState('')
  const [page, setPage] = useState(1)
  const [sort, setSort] = useState<{ key: string; dir: SortDir }>({ key: 'dueDate', dir: 'asc' })
  const [busyId, setBusyId] = useState<string | null>(null)

  const [showIssue, setShowIssue] = useState(false)
  const [bookResults, setBookResults] = useState<BookOption[]>([])
  const [booksLoading, setBooksLoading] = useState(false)
  const [selectedBook, setSelectedBook] = useState<BookOption | null>(null)
  const [borrowers, setBorrowers] = useState<Borrower[]>([])
  const [borrowersLoading, setBorrowersLoading] = useState(false)
  const [selectedBorrower, setSelectedBorrower] = useState<Borrower | null>(null)
  // School-level default loan period (SchoolSettings.libraryLoanDays); only SCHOOL_ADMIN can change it.
  const [loanDays, setLoanDays] = useState(FALLBACK_LOAN_DAYS)
  const [loanDaysInput, setLoanDaysInput] = useState(String(FALLBACK_LOAN_DAYS))
  const [loanDaysLoaded, setLoanDaysLoaded] = useState(false)
  const [savingLoanDays, setSavingLoanDays] = useState(false)
  const canEditLoanDays = session?.user?.role === 'SCHOOL_ADMIN'
  const [issueForm, setIssueForm] = useState({
    bookId: '',
    borrowerType: 'STUDENT' as BorrowerType,
    borrowerId: '',
    borrowerQuery: '',
    bookQuery: '',
    dueDate: defaultDueDate(FALLBACK_LOAN_DAYS),
    notes: '',
  })
  const [issuing, setIssuing] = useState(false)

  const fetchLoans = useCallback(async () => {
    try {
      setLoading(true)
      const res = await fetch('/api/book-loans', { cache: 'no-store' })
      const data = await res.json()
      if (!res.ok) {
        showToast(apiErrorMessage(data, t('failedLoad', 'Échec du chargement des prêts')), 'error')
        return
      }
      setLoans(Array.isArray(data.loans) ? data.loans : [])
      setSummary(data.summary)
      setSchoolName(data.schoolName || '')
    } catch {
      showToast(t('failedLoad', 'Échec du chargement des prêts'), 'error')
    } finally {
      setLoading(false)
    }
  }, [showToast, t])

  const fetchBookById = useCallback(async (bookId: string) => {
    try {
      const res = await fetch(`/api/books/search?id=${encodeURIComponent(bookId)}`, { cache: 'no-store' })
      const data = await res.json()
      const book = res.ok && Array.isArray(data.books) ? (data.books[0] as BookOption | undefined) : undefined
      if (book) {
        setSelectedBook(book)
        setIssueForm((prev) => ({ ...prev, bookId: book.id }))
      }
    } catch {
      /* deep-link book stays unselected if lookup fails */
    }
  }, [])

  useEffect(() => {
    if (isReady) void fetchLoans()
  }, [isReady, fetchLoans])

  // Prefetch the school's loan period so the issue form can default the due date from it.
  useEffect(() => {
    if (!isReady) return
    let cancelled = false
    void (async () => {
      try {
        const res = await fetch('/api/schools/settings', { cache: 'no-store' })
        const data = await res.json()
        const days = Number(data?.libraryLoanDays)
        if (!cancelled && res.ok && Number.isInteger(days) && days >= MIN_LOAN_DAYS && days <= MAX_LOAN_DAYS) {
          setLoanDays(days)
          setLoanDaysInput(String(days))
        }
      } catch {
        /* keep the 14-day fallback */
      } finally {
        if (!cancelled) setLoanDaysLoaded(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [isReady])

  const parsedLoanDays = Number(loanDaysInput)
  const loanDaysValid =
    loanDaysInput.trim() !== '' &&
    Number.isInteger(parsedLoanDays) &&
    parsedLoanDays >= MIN_LOAN_DAYS &&
    parsedLoanDays <= MAX_LOAN_DAYS

  const handleSaveLoanDays = async () => {
    if (!loanDaysValid) {
      showToast(t('loanDaysInvalid', 'Saisissez un nombre entier de jours entre 1 et 365.'), 'warning')
      return
    }
    setSavingLoanDays(true)
    try {
      const res = await fetch('/api/schools/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ libraryLoanDays: parsedLoanDays }),
      })
      const data = await res.json()
      if (!res.ok) {
        showToast(apiErrorMessage(data, t('loanDaysFailed', 'Échec de l’enregistrement de la durée de prêt')), 'error')
        return
      }
      setLoanDays(parsedLoanDays)
      showToast(t('loanDaysSaved', 'Durée de prêt enregistrée'), 'success')
    } catch {
      showToast(t('loanDaysFailed', 'Échec de l’enregistrement de la durée de prêt'), 'error')
    } finally {
      setSavingLoanDays(false)
    }
  }

  const openIssue = useCallback(
    (bookId = '') => {
      setIssueForm({
        bookId: '',
        borrowerType: 'STUDENT',
        borrowerId: '',
        borrowerQuery: '',
        bookQuery: '',
        dueDate: defaultDueDate(loanDays),
        notes: '',
      })
      setSelectedBook(null)
      setSelectedBorrower(null)
      setBookResults([])
      setBorrowers([])
      setShowIssue(true)
      if (bookId) void fetchBookById(bookId)
    },
    [fetchBookById, loanDays]
  )

  // Deep-link from the Books Catalog: /admin/book-loans?issue=<bookId>
  useEffect(() => {
    if (!isReady || !loanDaysLoaded) return
    const bookId = new URLSearchParams(window.location.search).get('issue')
    if (bookId) {
      openIssue(bookId)
      window.history.replaceState(null, '', window.location.pathname)
    }
  }, [isReady, loanDaysLoaded, openIssue])

  // Debounced catalog search — results only appear after the user types.
  useEffect(() => {
    if (!showIssue || selectedBook) return
    const q = issueForm.bookQuery.trim()
    if (!q) {
      setBookResults([])
      setBooksLoading(false)
      return
    }
    let cancelled = false
    const handle = window.setTimeout(async () => {
      try {
        setBooksLoading(true)
        const res = await fetch(`/api/books/search?q=${encodeURIComponent(q)}`, { cache: 'no-store' })
        const data = await res.json()
        if (!cancelled) setBookResults(res.ok && Array.isArray(data.books) ? data.books : [])
      } catch {
        if (!cancelled) setBookResults([])
      } finally {
        if (!cancelled) setBooksLoading(false)
      }
    }, 250)
    return () => {
      cancelled = true
      window.clearTimeout(handle)
    }
  }, [showIssue, selectedBook, issueForm.bookQuery])

  // Debounced borrower search — no default dump of the student roll.
  useEffect(() => {
    if (!showIssue || selectedBorrower) return
    const q = issueForm.borrowerQuery.trim()
    if (!q) {
      setBorrowers([])
      setBorrowersLoading(false)
      return
    }
    let cancelled = false
    const handle = window.setTimeout(async () => {
      try {
        setBorrowersLoading(true)
        const params = new URLSearchParams({ type: issueForm.borrowerType, q })
        const res = await fetch(`/api/book-loans/borrowers?${params}`, { cache: 'no-store' })
        const data = await res.json()
        if (!cancelled) setBorrowers(res.ok && Array.isArray(data.borrowers) ? data.borrowers : [])
      } catch {
        if (!cancelled) setBorrowers([])
      } finally {
        if (!cancelled) setBorrowersLoading(false)
      }
    }, 250)
    return () => {
      cancelled = true
      window.clearTimeout(handle)
    }
  }, [showIssue, selectedBorrower, issueForm.borrowerType, issueForm.borrowerQuery])

  const tabCounts = useMemo(
    () => ({
      issued: loans.filter((l) => l.status === 'ISSUED').length,
      overdue: loans.filter((l) => l.overdue).length,
      history: loans.filter((l) => l.status !== 'ISSUED').length,
    }),
    [loans]
  )

  const tabs = useMemo(
    () => [
      { key: 'issued' as const, label: `${t('tabIssued', 'Prêtés')} (${tabCounts.issued})` },
      { key: 'overdue' as const, label: `${t('tabOverdue', 'En retard')} (${tabCounts.overdue})` },
      { key: 'history' as const, label: `${t('tabHistory', 'Historique')} (${tabCounts.history})` },
    ],
    [t, tabCounts]
  )

  const statusLabel = useCallback(
    (loan: LoanRow) => {
      if (loan.status === 'RETURNED') return t('statusReturned', 'Rendu')
      if (loan.status === 'LOST') return t('statusLost', 'Perdu')
      if (loan.overdue) return `${t('statusOverdue', 'En retard')} · ${loan.daysOverdue} ${t('daysShort', 'j')}`
      return t('statusIssued', 'Prêté')
    },
    [t]
  )
  const statusTone = (loan: LoanRow): 'success' | 'pending' | 'danger' | 'neutral' =>
    loan.status === 'RETURNED' ? 'success' : loan.status === 'LOST' || loan.overdue ? 'danger' : 'pending'

  const filtered = useMemo(() => {
    const query = searchTerm.trim().toLowerCase()
    const rows = loans.filter((loan) => {
      if (tab === 'issued' && loan.status !== 'ISSUED') return false
      if (tab === 'overdue' && !loan.overdue) return false
      if (tab === 'history' && loan.status === 'ISSUED') return false
      if (!query) return true
      return [loan.bookTitle, loan.bookAuthor, loan.borrowerName, loan.borrowerDetail].some((value) =>
        String(value || '').toLowerCase().includes(query)
      )
    })
    return sortRows(rows, sort.key, sort.dir, {
      bookTitle: (l) => l.bookTitle,
      borrowerName: (l) => l.borrowerName,
      issuedAt: (l) => l.issuedAt,
      dueDate: (l) => l.dueDate,
      returnedAt: (l) => l.returnedAt,
    })
  }, [loans, tab, searchTerm, sort])

  const pageRows = useMemo(() => filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), [filtered, page])

  const handleSort = (key: string) => {
    setSort((prev) => (prev.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }))
  }

  const handleIssue = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!issueForm.bookId) {
      showToast(t('selectBookFirst', 'Sélectionnez un livre.'), 'warning')
      return
    }
    if (!issueForm.borrowerId) {
      showToast(t('selectBorrowerFirst', "Sélectionnez l'emprunteur."), 'warning')
      return
    }
    setIssuing(true)
    try {
      const res = await fetch('/api/book-loans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookId: issueForm.bookId,
          borrowerType: issueForm.borrowerType,
          studentId: issueForm.borrowerType === 'STUDENT' ? issueForm.borrowerId : null,
          teacherId: issueForm.borrowerType === 'TEACHER' ? issueForm.borrowerId : null,
          dueDate: issueForm.dueDate,
          notes: issueForm.notes,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        showToast(apiErrorMessage(data, t('failedIssue', 'Échec du prêt du livre')), 'error')
        return
      }
      setShowIssue(false)
      setTab('issued')
      await fetchLoans()
      showToast(t('issued', 'Livre prêté avec succès'), 'success')
    } catch {
      showToast(t('failedIssue', 'Échec du prêt du livre'), 'error')
    } finally {
      setIssuing(false)
    }
  }

  const closeLoan = async (loan: LoanRow, outcome: 'RETURNED' | 'LOST') => {
    if (outcome === 'LOST') {
      const confirmed = await confirm({
        title: t('confirmLostTitle', 'Marquer comme perdu'),
        description: t(
          'confirmLostDesc',
          "Cet exemplaire sera retiré du stock disponible de la bibliothèque. Cette action ne peut pas être annulée."
        ),
        variant: 'danger',
        confirmLabel: t('actionLost', 'Marquer comme perdu'),
        cancelLabel: tCommon('cancel', 'Annuler'),
        entity: { name: loan.bookTitle, subtitle: loan.borrowerName },
        allowBackdropClose: false,
        allowEscapeClose: false,
      })
      if (!confirmed) return
    }

    setBusyId(loan.id)
    try {
      const res = await fetch(`/api/book-loans/${loan.id}/return`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ outcome }),
      })
      const data = await res.json()
      if (!res.ok) {
        showToast(apiErrorMessage(data, t('failedReturn', 'Échec de la mise à jour du prêt')), 'error')
        return
      }
      await fetchLoans()
      showToast(
        outcome === 'LOST' ? t('markedLost', 'Livre marqué comme perdu') : t('returned', 'Livre rendu avec succès'),
        'success'
      )
    } catch {
      showToast(t('failedReturn', 'Échec de la mise à jour du prêt'), 'error')
    } finally {
      setBusyId(null)
    }
  }

  const exportHeaders = useMemo(
    () => [
      t('colBook', 'Livre'),
      t('colBorrower', 'Emprunteur'),
      t('colType', 'Type'),
      t('colIssued', 'Prêté le'),
      t('colDue', 'À rendre le'),
      t('colReturned', 'Rendu le'),
      t('colStatus', 'Statut'),
    ],
    [t]
  )

  const buildExportRows = useCallback(
    () =>
      filtered.map((loan) => [
        loan.bookTitle,
        loan.borrowerName,
        loan.borrowerType === 'STUDENT' ? t('typeStudent', 'Élève') : t('typeTeacher', 'Enseignant'),
        formatDate(loan.issuedAt),
        formatDate(loan.dueDate),
        loan.returnedAt ? formatDate(loan.returnedAt) : '',
        statusLabel(loan),
      ]),
    [filtered, t, formatDate, statusLabel]
  )

  const handleExportCsv = () => {
    downloadCsv(`book-loans-${tab}-${new Date().toISOString().slice(0, 10)}`, exportHeaders, buildExportRows())
  }

  const handlePrint = () => {
    const tabLabel = tabs.find((item) => item.key === tab)?.label || ''
    const ok = printReport({
      title: t('printTitle', 'Prêts et retours de livres'),
      schoolName,
      subtitle: tabLabel,
      kpis: [
        { label: t('kpiIssued', 'Prêtés'), value: summary.issued },
        { label: t('kpiOverdue', 'En retard'), value: summary.overdue },
        { label: t('kpiReturned', 'Rendus'), value: summary.returned },
        { label: t('kpiLost', 'Perdus'), value: summary.lost },
      ],
      headers: exportHeaders,
      rows: buildExportRows(),
    })
    if (!ok) showToast(t('popupBlocked', 'Autorisez les fenêtres pop-up pour imprimer.'), 'warning')
  }

  const columns = useMemo(
    () => [
      {
        key: 'bookTitle',
        label: t('colBook', 'Livre'),
        sortable: true,
        renderCell: (l: LoanRow) => (
          <div className="flex flex-col">
            <span className="font-medium ui-text-primary">{l.bookTitle}</span>
            {l.bookAuthor ? <span className="text-xs ui-text-secondary">{l.bookAuthor}</span> : null}
          </div>
        ),
      },
      {
        key: 'borrowerName',
        label: t('colBorrower', 'Emprunteur'),
        sortable: true,
        renderCell: (l: LoanRow) => (
          <div className="flex flex-col">
            <span className="font-medium ui-text-primary">{l.borrowerName}</span>
            <span className="text-xs ui-text-secondary">
              {l.borrowerType === 'STUDENT'
                ? [t('typeStudent', 'Élève'), l.borrowerDetail].filter(Boolean).join(' · ')
                : t('typeTeacher', 'Enseignant')}
            </span>
          </div>
        ),
      },
      {
        key: 'issuedAt',
        label: t('colIssued', 'Prêté le'),
        sortable: true,
        renderCell: (l: LoanRow) => <span className="ui-text-secondary">{formatDate(l.issuedAt)}</span>,
      },
      {
        key: 'dueDate',
        label: t('colDue', 'À rendre le'),
        sortable: true,
        renderCell: (l: LoanRow) => (
          <span className={l.overdue ? 'font-semibold text-(--danger)' : 'ui-text-secondary'}>
            {formatDate(l.dueDate)}
          </span>
        ),
      },
      ...(tab === 'history'
        ? [
            {
              key: 'returnedAt',
              label: t('colReturned', 'Rendu le'),
              sortable: true,
              renderCell: (l: LoanRow) => <span className="ui-text-secondary">{formatDate(l.returnedAt)}</span>,
            },
          ]
        : []),
      {
        key: 'status',
        label: t('colStatus', 'Statut'),
        renderCell: (l: LoanRow) => <StatusPill tone={statusTone(l)}>{statusLabel(l)}</StatusPill>,
      },
      // Closed loans have no actions, so skip the empty ⋯ menu on the history tab.
      ...(tab === 'history' ? [] : [{ key: 'actions', label: t('colActions', 'Actions') }]),
    ],
    [t, tab, formatDate, statusLabel]
  )

  const getRowActions = (loan: LoanRow) => {
    if (loan.status !== 'ISSUED') return []
    return [
      {
        label: t('actionReturn', 'Marquer comme rendu'),
        onClick: () => {
          if (busyId !== loan.id) void closeLoan(loan, 'RETURNED')
        },
      },
      {
        label: t('actionLost', 'Marquer comme perdu'),
        danger: true,
        onClick: () => {
          if (busyId !== loan.id) void closeLoan(loan, 'LOST')
        },
      },
    ]
  }

  const kpiItems = useMemo(
    () => [
      { id: 'issued', label: t('kpiIssued', 'Prêtés'), value: summary.issued },
      { id: 'overdue', label: t('kpiOverdue', 'En retard'), value: summary.overdue },
      { id: 'returned', label: t('kpiReturned', 'Rendus'), value: summary.returned },
      { id: 'lost', label: t('kpiLost', 'Perdus'), value: summary.lost },
    ],
    [t, summary]
  )

  if (status === 'loading' || !session || !layoutUser) {
    return <div>{tCommon('loading', 'Chargement...')}</div>
  }
  if (!isReady) return null

  const bookMeta = (book: BookOption) => (
    <StatusPill tone={book.available > 0 ? 'success' : 'danger'}>
      {book.available > 0
        ? `${book.available} ${t('availableShort', 'dispo.')}`
        : t('unavailable', 'Indisponible')}
    </StatusPill>
  )

  const bookSubtitle = (book: BookOption) =>
    [book.author, book.isbn ? `ISBN ${book.isbn}` : null, book.category, book.shelfLocation]
      .filter(Boolean)
      .join(' · ') || null

  const bookItems: IssueSearchItem[] = bookResults.map((book) => ({
    id: book.id,
    title: book.title,
    subtitle: bookSubtitle(book),
    meta: bookMeta(book),
    disabled: book.available === 0,
  }))

  const selectedBookItem: IssueSearchItem | null = selectedBook
    ? {
        id: selectedBook.id,
        title: selectedBook.title,
        subtitle: bookSubtitle(selectedBook),
        meta: bookMeta(selectedBook),
      }
    : null

  const borrowerItems: IssueSearchItem[] = borrowers.map((borrower) => ({
    id: borrower.id,
    title: borrower.name,
    subtitle: borrower.detail,
  }))

  const selectedBorrowerItem: IssueSearchItem | null = selectedBorrower
    ? { id: selectedBorrower.id, title: selectedBorrower.name, subtitle: selectedBorrower.detail }
    : null

  return (
    <DashboardLayout user={layoutUser} navItems={navItems}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-[1.25rem] font-semibold ui-text-primary">{t('title', 'Prêt / Retour')}</h1>
            <p className="mt-1 text-sm ui-text-secondary">
              {t('subtitle', 'Prêtez des livres aux élèves et enseignants, et suivez les retours.')}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              className="inline-flex items-center gap-1.5"
              onClick={handleExportCsv}
              disabled={filtered.length === 0}
            >
              <Download className="h-4 w-4" />
              {t('exportCsv', 'Exporter CSV')}
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="inline-flex items-center gap-1.5"
              onClick={handlePrint}
              disabled={filtered.length === 0}
            >
              <Printer className="h-4 w-4" />
              {t('printPdf', 'Imprimer / PDF')}
            </Button>
            <Button type="button" className="inline-flex items-center gap-1.5" onClick={() => openIssue()}>
              <Plus className="h-4 w-4" />
              {t('issueBook', 'Prêter un livre')}
            </Button>
          </div>
        </div>

        <KpiStrip items={kpiItems} />

        <DetailCard className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 sm:py-3">
          <div className="min-w-0 flex-1">
            <label
              htmlFor="loan-days"
              className="block text-[0.6875rem] font-semibold uppercase tracking-[0.07em] ui-text-secondary"
            >
              {t('loanDaysLabel', 'Durée de prêt (jours)')}
            </label>
            <p className="mt-1 text-sm ui-text-secondary">
              {canEditLoanDays
                ? t('loanDaysHint', 'Date de retour proposée par défaut lors d’un prêt. Modifiable pour chaque prêt.')
                : t('loanDaysReadOnly', 'Définie par l’administrateur de l’école. Modifiable pour chaque prêt.')}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <input
              id="loan-days"
              type="number"
              inputMode="numeric"
              min={MIN_LOAN_DAYS}
              max={MAX_LOAN_DAYS}
              step={1}
              className="ui-input w-24"
              value={loanDaysInput}
              onChange={(e) => setLoanDaysInput(e.target.value)}
              disabled={!canEditLoanDays || savingLoanDays}
              aria-invalid={canEditLoanDays && !loanDaysValid}
            />
            {canEditLoanDays ? (
              <Button
                type="button"
                variant="secondary"
                onClick={() => void handleSaveLoanDays()}
                isLoading={savingLoanDays}
                disabled={!loanDaysValid || parsedLoanDays === loanDays}
              >
                {tCommon('save', 'Enregistrer')}
              </Button>
            ) : null}
          </div>
        </DetailCard>

        <DetailTabs
          tabs={tabs}
          active={tab}
          onChange={(next) => {
            setTab(next)
            setPage(1)
            setSort(next === 'history' ? { key: 'returnedAt', dir: 'desc' } : { key: 'dueDate', dir: 'asc' })
          }}
        />

        <Table
          title={t('register', 'Prêts')}
          columns={columns}
          data={pageRows}
          loading={loading}
          totalCount={filtered.length}
          page={page}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
          onSort={handleSort}
          onSearch={(value) => {
            setSearchTerm(value)
            setPage(1)
          }}
          searchPlaceholder={t('searchPlaceholder', 'Rechercher un livre ou un emprunteur...')}
          getRowActions={getRowActions}
          emptyMessage={
            searchTerm.trim()
              ? t('noResults', 'Aucun prêt ne correspond à votre recherche.')
              : tab === 'overdue'
                ? t('noOverdue', 'Aucun livre en retard.')
                : tab === 'history'
                  ? t('noHistory', 'Aucun historique de prêt.')
                  : t('noIssued', 'Aucun livre prêté actuellement.')
          }
          rowKey="id"
          ariaLabel={t('register', 'Prêts')}
        />
      </div>

      {showIssue ? (
        <ResourceModal
          size="lg"
          title={t('issueBook', 'Prêter un livre')}
          subtitle={t('issueSubtitle', 'Trouvez un livre, puis l’élève ou l’enseignant qui l’emprunte.')}
          onClose={() => setShowIssue(false)}
          footer={
            <>
              <Button type="button" variant="secondary" onClick={() => setShowIssue(false)}>
                {tCommon('cancel', 'Annuler')}
              </Button>
              <Button
                type="submit"
                form="issue-form"
                isLoading={issuing}
                disabled={!issueForm.bookId || !issueForm.borrowerId || (selectedBook?.available ?? 0) === 0}
              >
                {t('issueConfirm', 'Prêter')}
              </Button>
            </>
          }
        >
          <form id="issue-form" onSubmit={handleIssue} className="space-y-4">
            <IssueSearchPicker
              label={t('colBook', 'Livre')}
              placeholder={t('searchBook', 'Rechercher par titre, ISBN, auteur…')}
              hint={t('searchBookHint', 'Saisissez un titre, un ISBN, un auteur, une catégorie ou un rayon.')}
              emptyLabel={t('noBooksFound', 'Aucun livre ne correspond à cette recherche.')}
              loadingLabel={tCommon('loading', 'Chargement...')}
              changeLabel={t('changeSelection', 'Changer')}
              query={issueForm.bookQuery}
              onQueryChange={(value) => setIssueForm((prev) => ({ ...prev, bookQuery: value, bookId: '' }))}
              results={bookItems}
              loading={booksLoading}
              selected={selectedBookItem}
              onSelect={(item) => {
                const book = bookResults.find((row) => row.id === item.id)
                if (!book || book.available === 0) return
                setSelectedBook(book)
                setIssueForm((prev) => ({ ...prev, bookId: book.id, bookQuery: '' }))
              }}
              onClear={() => {
                setSelectedBook(null)
                setBookResults([])
                setIssueForm((prev) => ({ ...prev, bookId: '', bookQuery: '' }))
              }}
            />
            {selectedBook && selectedBook.available === 0 ? (
              <p className="text-xs text-(--danger)">{t('noCopies', 'Aucun exemplaire disponible pour ce livre.')}</p>
            ) : null}

            <div>
              <p className="mb-2 block text-sm font-medium ui-text-secondary">{t('lendTo', 'Prêter à')}</p>
              <div className="inline-flex rounded-[6px] border border-(--border-subtle) bg-(--surface-soft) p-0.5">
                {(['STUDENT', 'TEACHER'] as const).map((type) => {
                  const active = issueForm.borrowerType === type
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={() => {
                        setSelectedBorrower(null)
                        setBorrowers([])
                        setIssueForm((prev) => ({
                          ...prev,
                          borrowerType: type,
                          borrowerId: '',
                          borrowerQuery: '',
                        }))
                      }}
                      className={`rounded-[6px] px-3 py-1.5 text-sm font-medium transition-colors ${
                        active ? 'bg-(--surface) text-[#635bff]' : 'ui-text-secondary hover:ui-text-primary'
                      }`}
                      aria-pressed={active}
                    >
                      {type === 'STUDENT' ? t('typeStudent', 'Élève') : t('typeTeacher', 'Enseignant')}
                    </button>
                  )
                })}
              </div>
            </div>

            <IssueSearchPicker
              label={issueForm.borrowerType === 'STUDENT' ? t('typeStudent', 'Élève') : t('typeTeacher', 'Enseignant')}
              placeholder={
                issueForm.borrowerType === 'STUDENT'
                  ? t('searchStudent', 'Rechercher par nom ou identifiant élève')
                  : t('searchTeacher', 'Rechercher un enseignant par nom')
              }
              hint={
                issueForm.borrowerType === 'STUDENT'
                  ? t('searchStudentHint', 'Saisissez le nom d’un élève ou son numéro d’admission.')
                  : t('searchTeacherHint', 'Saisissez le nom ou l’e-mail d’un enseignant.')
              }
              emptyLabel={t('noBorrowers', 'Aucun résultat.')}
              loadingLabel={tCommon('loading', 'Chargement...')}
              changeLabel={t('changeSelection', 'Changer')}
              query={issueForm.borrowerQuery}
              onQueryChange={(value) =>
                setIssueForm((prev) => ({ ...prev, borrowerQuery: value, borrowerId: '' }))
              }
              results={borrowerItems}
              loading={borrowersLoading}
              selected={selectedBorrowerItem}
              onSelect={(item) => {
                const borrower = borrowers.find((row) => row.id === item.id)
                if (!borrower) return
                setSelectedBorrower(borrower)
                setIssueForm((prev) => ({ ...prev, borrowerId: borrower.id, borrowerQuery: '' }))
              }}
              onClear={() => {
                setSelectedBorrower(null)
                setBorrowers([])
                setIssueForm((prev) => ({ ...prev, borrowerId: '', borrowerQuery: '' }))
              }}
            />

            <Input
              label={t('colDue', 'À rendre le')}
              type="date"
              required
              min={new Date().toISOString().slice(0, 10)}
              value={issueForm.dueDate}
              onChange={(e) => setIssueForm({ ...issueForm, dueDate: e.target.value })}
            />

            <TextArea
              label={t('labelNotes', 'Notes')}
              rows={2}
              value={issueForm.notes}
              onChange={(e) => setIssueForm({ ...issueForm, notes: e.target.value })}
            />
          </form>
        </ResourceModal>
      ) : null}
    </DashboardLayout>
  )
}
