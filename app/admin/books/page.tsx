'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Download, Plus, Printer } from 'lucide-react'
import { DashboardLayout } from '@/components/layout/DashboardLayout'
import { Button } from '@/components/ui/Button'
import { Input, TextArea } from '@/components/ui/Form'
import Table from '@/components/ui/Table'
import { useToast } from '@/components/ui/Toast'
import { KpiStrip, StatusPill } from '@/components/admin/detail'
import { DetailField, ResourceModal } from '@/components/admin/resources/ResourceModal'
import { useConfirmDialog } from '@/lib/useConfirmDialog'
import { downloadCsv, printReport } from '@/lib/resource-exports'
import { apiErrorMessage, sortRows, useResourcePage, type SortDir } from '@/lib/use-resource-page'

interface BookRow {
  id: string
  title: string
  author: string | null
  isbn: string | null
  category: string | null
  publisher: string | null
  publicationYear: number | null
  shelfLocation: string | null
  totalCopies: number
  notes: string | null
  onLoan: number
  lost: number
  overdue: number
  available: number
}

interface BookLoanSummary {
  id: string
  borrowerName: string
  borrowerType: 'STUDENT' | 'TEACHER'
  issuedAt: string
  dueDate: string
  returnedAt: string | null
  status: 'ISSUED' | 'RETURNED' | 'LOST'
  overdue: boolean
  daysOverdue: number
}

interface Summary {
  titles: number
  totalCopies: number
  onLoan: number
  overdue: number
}

const EMPTY_FORM = {
  title: '',
  author: '',
  isbn: '',
  category: '',
  publisher: '',
  publicationYear: '',
  shelfLocation: '',
  totalCopies: '1',
  notes: '',
}

const PAGE_SIZE = 10

type AvailabilityTone = 'success' | 'pending' | 'danger'

export default function AdminBooksPage() {
  const router = useRouter()
  const { isReady, status, session, t, tCommon, formatDate, navItems, layoutUser } = useResourcePage('booksPage')
  const { showToast } = useToast()
  const { confirm } = useConfirmDialog()

  const [books, setBooks] = useState<BookRow[]>([])
  const [summary, setSummary] = useState<Summary>({ titles: 0, totalCopies: 0, onLoan: 0, overdue: 0 })
  const [schoolName, setSchoolName] = useState('')
  const [loading, setLoading] = useState(true)

  const [searchTerm, setSearchTerm] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [page, setPage] = useState(1)
  const [sort, setSort] = useState<{ key: string; dir: SortDir }>({ key: 'title', dir: 'asc' })

  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<BookRow | null>(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [saving, setSaving] = useState(false)

  const [detail, setDetail] = useState<{ book: BookRow; loans: BookLoanSummary[] | null } | null>(null)

  const fetchBooks = useCallback(async () => {
    try {
      setLoading(true)
      const res = await fetch('/api/books', { cache: 'no-store' })
      const data = await res.json()
      if (!res.ok) {
        showToast(apiErrorMessage(data, t('failedLoad', 'Échec du chargement du catalogue')), 'error')
        return
      }
      setBooks(Array.isArray(data.books) ? data.books : [])
      setSummary(data.summary)
      setSchoolName(data.schoolName || '')
    } catch {
      showToast(t('failedLoad', 'Échec du chargement du catalogue'), 'error')
    } finally {
      setLoading(false)
    }
  }, [showToast, t])

  useEffect(() => {
    if (isReady) void fetchBooks()
  }, [isReady, fetchBooks])

  const availabilityOf = useCallback(
    (book: BookRow): { tone: AvailabilityTone; label: string } => {
      if (book.overdue > 0) return { tone: 'danger', label: t('availOverdue', 'En retard') }
      if (book.available === 0) return { tone: 'pending', label: t('availAllOut', 'Tout prêté') }
      return { tone: 'success', label: t('availAvailable', 'Disponible') }
    },
    [t]
  )

  const categoryOptions = useMemo(() => {
    const set = new Set<string>()
    books.forEach((book) => {
      if (book.category) set.add(book.category)
    })
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [books])

  const filtered = useMemo(() => {
    const query = searchTerm.trim().toLowerCase()
    const rows = books.filter((book) => {
      if (categoryFilter && book.category !== categoryFilter) return false
      if (!query) return true
      return [book.title, book.author, book.isbn, book.category, book.shelfLocation, book.publisher].some((value) =>
        String(value || '').toLowerCase().includes(query)
      )
    })
    return sortRows(rows, sort.key, sort.dir, {
      title: (b) => b.title,
      category: (b) => b.category,
      shelfLocation: (b) => b.shelfLocation,
      totalCopies: (b) => b.totalCopies,
      available: (b) => b.available,
    })
  }, [books, searchTerm, categoryFilter, sort])

  const pageRows = useMemo(() => filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), [filtered, page])

  const handleSort = (key: string) => {
    setSort((prev) => (prev.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }))
  }

  const openCreate = () => {
    setEditing(null)
    setForm(EMPTY_FORM)
    setShowForm(true)
  }

  const openEdit = (book: BookRow) => {
    setEditing(book)
    setForm({
      title: book.title,
      author: book.author || '',
      isbn: book.isbn || '',
      category: book.category || '',
      publisher: book.publisher || '',
      publicationYear: book.publicationYear ? String(book.publicationYear) : '',
      shelfLocation: book.shelfLocation || '',
      totalCopies: String(book.totalCopies),
      notes: book.notes || '',
    })
    setDetail(null)
    setShowForm(true)
  }

  const openDetails = async (book: BookRow) => {
    setDetail({ book, loans: null })
    try {
      const res = await fetch(`/api/books/${book.id}`, { cache: 'no-store' })
      const data = await res.json()
      if (res.ok) setDetail({ book: { ...book, ...data.book }, loans: data.loans })
      else setDetail({ book, loans: [] })
    } catch {
      setDetail({ book, loans: [] })
    }
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setSaving(true)
    try {
      const res = await fetch(editing ? `/api/books/${editing.id}` : '/api/books', {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          publicationYear: form.publicationYear === '' ? null : Number(form.publicationYear),
          totalCopies: form.totalCopies === '' ? 1 : Number(form.totalCopies),
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        showToast(apiErrorMessage(data, t('failedSave', "Échec de l'enregistrement du livre")), 'error')
        return
      }
      setShowForm(false)
      setEditing(null)
      await fetchBooks()
      showToast(t('saved', 'Livre enregistré avec succès'), 'success')
    } catch {
      showToast(t('failedSave', "Échec de l'enregistrement du livre"), 'error')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (book: BookRow) => {
    const confirmed = await confirm({
      title: t('confirmDeleteTitle', 'Supprimer le livre'),
      description: t(
        'confirmDeleteDesc',
        "Ce livre et son historique de prêts seront définitivement supprimés. Impossible si des exemplaires sont encore prêtés."
      ),
      variant: 'danger',
      confirmLabel: tCommon('delete', 'Supprimer'),
      cancelLabel: tCommon('cancel', 'Annuler'),
      entity: { name: book.title, subtitle: book.author || undefined },
      allowBackdropClose: false,
      allowEscapeClose: false,
    })
    if (!confirmed) return

    try {
      const res = await fetch(`/api/books/${book.id}`, { method: 'DELETE' })
      const data = await res.json()
      if (!res.ok) {
        showToast(apiErrorMessage(data, t('failedDelete', 'Échec de la suppression du livre')), 'error')
        return
      }
      setDetail(null)
      await fetchBooks()
      showToast(t('deleted', 'Livre supprimé'), 'success')
    } catch {
      showToast(t('failedDelete', 'Échec de la suppression du livre'), 'error')
    }
  }

  const exportHeaders = useMemo(
    () => [
      t('colTitle', 'Titre'),
      t('colAuthor', 'Auteur'),
      t('labelIsbn', 'ISBN'),
      t('colCategory', 'Catégorie'),
      t('colShelf', 'Étagère'),
      t('colTotal', 'Exemplaires'),
      t('colAvailable', 'Disponibles'),
      t('colOnLoan', 'Prêtés'),
    ],
    [t]
  )

  const buildExportRows = useCallback(
    () =>
      filtered.map((book) => [
        book.title,
        book.author || '',
        book.isbn || '',
        book.category || '',
        book.shelfLocation || '',
        book.totalCopies,
        book.available,
        book.onLoan,
      ]),
    [filtered]
  )

  const handleExportCsv = () => {
    downloadCsv(`books-${new Date().toISOString().slice(0, 10)}`, exportHeaders, buildExportRows())
  }

  const handlePrint = () => {
    const ok = printReport({
      title: t('printTitle', 'Catalogue des livres'),
      schoolName,
      subtitle: t('printSubtitle', 'Bibliothèque de l’école'),
      kpis: [
        { label: t('kpiTitles', 'Titres'), value: summary.titles },
        { label: t('kpiCopies', 'Exemplaires'), value: summary.totalCopies },
        { label: t('kpiOnLoan', 'Prêtés'), value: summary.onLoan },
        { label: t('kpiOverdue', 'En retard'), value: summary.overdue },
      ],
      headers: exportHeaders,
      rows: buildExportRows(),
      rightAlignedColumns: [5, 6, 7],
    })
    if (!ok) showToast(t('popupBlocked', 'Autorisez les fenêtres pop-up pour imprimer.'), 'warning')
  }

  const columns = useMemo(
    () => [
      {
        key: 'title',
        label: t('colTitle', 'Titre'),
        sortable: true,
        renderCell: (b: BookRow) => (
          <div className="flex flex-col">
            <span className="font-medium ui-text-primary">{b.title}</span>
            <span className="text-xs ui-text-secondary">
              {[b.author, b.isbn].filter(Boolean).join(' · ') || '—'}
            </span>
          </div>
        ),
      },
      {
        key: 'category',
        label: t('colCategory', 'Catégorie'),
        sortable: true,
        renderCell: (b: BookRow) => <span className="ui-text-secondary">{b.category || '—'}</span>,
      },
      {
        key: 'shelfLocation',
        label: t('colShelf', 'Étagère'),
        sortable: true,
        renderCell: (b: BookRow) => <span className="ui-text-secondary">{b.shelfLocation || '—'}</span>,
      },
      {
        key: 'totalCopies',
        label: t('colTotal', 'Exemplaires'),
        sortable: true,
        renderCell: (b: BookRow) => <span className="font-semibold ui-text-primary">{b.totalCopies}</span>,
      },
      {
        key: 'available',
        label: t('colAvailable', 'Disponibles'),
        sortable: true,
        renderCell: (b: BookRow) => <span className="font-semibold ui-text-primary">{b.available}</span>,
      },
      {
        key: 'status',
        label: t('colStatus', 'Statut'),
        renderCell: (b: BookRow) => {
          const state = availabilityOf(b)
          return <StatusPill tone={state.tone}>{state.label}</StatusPill>
        },
      },
      { key: 'actions', label: t('colActions', 'Actions') },
    ],
    [t, availabilityOf]
  )

  const getRowActions = (book: BookRow) => [
    { label: t('actionView', 'Voir les détails'), onClick: () => void openDetails(book) },
    {
      label: t('actionIssue', 'Prêter ce livre'),
      onClick: () => router.push(`/admin/book-loans?issue=${book.id}`),
    },
    { label: tCommon('edit', 'Modifier'), onClick: () => openEdit(book) },
    { label: tCommon('delete', 'Supprimer'), danger: true, onClick: () => void handleDelete(book) },
  ]

  const filterOptions = useMemo(
    () => [
      { value: '', label: t('allCategories', 'Toutes les catégories') },
      ...categoryOptions.map((value) => ({ value, label: value })),
    ],
    [t, categoryOptions]
  )

  const kpiItems = useMemo(
    () => [
      { id: 'titles', label: t('kpiTitles', 'Titres'), value: summary.titles },
      { id: 'copies', label: t('kpiCopies', 'Exemplaires'), value: summary.totalCopies },
      { id: 'onLoan', label: t('kpiOnLoan', 'Prêtés'), value: summary.onLoan },
      { id: 'overdue', label: t('kpiOverdue', 'En retard'), value: summary.overdue },
    ],
    [t, summary]
  )

  if (status === 'loading' || !session || !layoutUser) {
    return <div>{tCommon('loading', 'Chargement...')}</div>
  }
  if (!isReady) return null

  const hasFilters = Boolean(categoryFilter || searchTerm.trim())

  return (
    <DashboardLayout user={layoutUser} navItems={navItems}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-[1.25rem] font-semibold ui-text-primary">{t('title', 'Catalogue des livres')}</h1>
            <p className="mt-1 text-sm ui-text-secondary">
              {t('subtitle', "Gérez les livres de la bibliothèque et leurs exemplaires.")}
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
            <Button type="button" className="inline-flex items-center gap-1.5" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              {t('addBook', 'Ajouter un livre')}
            </Button>
          </div>
        </div>

        <KpiStrip items={kpiItems} />

        <Table
          title={t('register', 'Catalogue')}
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
          searchPlaceholder={t('searchPlaceholder', 'Rechercher un livre...')}
          filterLabel={t('colCategory', 'Catégorie')}
          filterOptions={filterOptions}
          activeFilter={categoryFilter}
          onFilterChange={(value) => {
            setCategoryFilter(value)
            setPage(1)
          }}
          headerControls={
            hasFilters ? (
              <button
                type="button"
                className="ui-table-link text-sm whitespace-nowrap"
                onClick={() => {
                  setCategoryFilter('')
                  setPage(1)
                }}
              >
                {t('clearFilters', 'Effacer')}
              </button>
            ) : null
          }
          getRowActions={getRowActions}
          onRowClick={(book) => void openDetails(book)}
          emptyMessage={
            hasFilters
              ? t('noResults', 'Aucun livre ne correspond à votre recherche.')
              : t('noBooks', 'Aucun livre au catalogue. Cliquez sur « Ajouter un livre » pour commencer.')
          }
          rowKey="id"
          ariaLabel={t('register', 'Catalogue')}
        />
      </div>

      {showForm ? (
        <ResourceModal
          size="lg"
          title={editing ? t('editBook', 'Modifier le livre') : t('addBook', 'Ajouter un livre')}
          onClose={() => {
            setShowForm(false)
            setEditing(null)
          }}
          footer={
            <>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setShowForm(false)
                  setEditing(null)
                }}
              >
                {tCommon('cancel', 'Annuler')}
              </Button>
              <Button type="submit" form="book-form" isLoading={saving}>
                {editing ? tCommon('update', 'Mettre à jour') : tCommon('create', 'Créer')}
              </Button>
            </>
          }
        >
          <form id="book-form" onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Input
                label={t('colTitle', 'Titre')}
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                required
              />
            </div>
            <Input
              label={t('colAuthor', 'Auteur')}
              value={form.author}
              onChange={(e) => setForm({ ...form, author: e.target.value })}
            />
            <Input
              label={t('labelIsbn', 'ISBN')}
              value={form.isbn}
              onChange={(e) => setForm({ ...form, isbn: e.target.value })}
            />
            <div>
              <Input
                label={t('colCategory', 'Catégorie')}
                list="book-category-suggestions"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                placeholder={t('placeholderCategory', 'ex. : Manuel scolaire')}
              />
              <datalist id="book-category-suggestions">
                {[
                  t('suggestTextbook', 'Manuel scolaire'),
                  t('suggestFiction', 'Fiction'),
                  t('suggestNonFiction', 'Documentaire'),
                  t('suggestReference', 'Référence'),
                  t('suggestScience', 'Sciences'),
                  t('suggestLanguages', 'Langues'),
                  ...categoryOptions,
                ].map((value) => (
                  <option key={value} value={value} />
                ))}
              </datalist>
            </div>
            <Input
              label={t('colShelf', 'Étagère')}
              value={form.shelfLocation}
              onChange={(e) => setForm({ ...form, shelfLocation: e.target.value })}
              placeholder={t('placeholderShelf', 'ex. : Rayon B2')}
            />
            <Input
              label={t('labelPublisher', 'Éditeur')}
              value={form.publisher}
              onChange={(e) => setForm({ ...form, publisher: e.target.value })}
            />
            <Input
              label={t('labelYear', 'Année de publication')}
              type="number"
              min="1000"
              max="2100"
              value={form.publicationYear}
              onChange={(e) => setForm({ ...form, publicationYear: e.target.value })}
            />
            <Input
              label={t('colTotal', 'Exemplaires')}
              type="number"
              min="1"
              required
              value={form.totalCopies}
              onChange={(e) => setForm({ ...form, totalCopies: e.target.value })}
            />
            <div className="sm:col-span-2">
              <TextArea
                label={t('labelNotes', 'Notes')}
                rows={3}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </div>
          </form>
        </ResourceModal>
      ) : null}

      {detail ? (
        <ResourceModal
          size="lg"
          title={detail.book.title}
          subtitle={detail.book.author || undefined}
          onClose={() => setDetail(null)}
          footer={
            <>
              <Button type="button" variant="secondary" onClick={() => setDetail(null)}>
                {t('close', 'Fermer')}
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={detail.book.available === 0}
                onClick={() => router.push(`/admin/book-loans?issue=${detail.book.id}`)}
              >
                {t('actionIssue', 'Prêter ce livre')}
              </Button>
              <Button type="button" onClick={() => openEdit(detail.book)}>
                {tCommon('edit', 'Modifier')}
              </Button>
            </>
          }
        >
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              <DetailField label={t('labelIsbn', 'ISBN')}>{detail.book.isbn || '—'}</DetailField>
              <DetailField label={t('colCategory', 'Catégorie')}>{detail.book.category || '—'}</DetailField>
              <DetailField label={t('colShelf', 'Étagère')}>{detail.book.shelfLocation || '—'}</DetailField>
              <DetailField label={t('labelPublisher', 'Éditeur')}>{detail.book.publisher || '—'}</DetailField>
              <DetailField label={t('labelYear', 'Année de publication')}>
                {detail.book.publicationYear || '—'}
              </DetailField>
              <DetailField label={t('colStatus', 'Statut')}>
                <StatusPill tone={availabilityOf(detail.book).tone}>{availabilityOf(detail.book).label}</StatusPill>
              </DetailField>
              <DetailField label={t('colTotal', 'Exemplaires')}>{detail.book.totalCopies}</DetailField>
              <DetailField label={t('colAvailable', 'Disponibles')}>{detail.book.available}</DetailField>
              <DetailField label={t('colOnLoan', 'Prêtés')}>{detail.book.onLoan}</DetailField>
              <div className="col-span-2 sm:col-span-3">
                <DetailField label={t('labelNotes', 'Notes')}>{detail.book.notes || '—'}</DetailField>
              </div>
            </div>

            <div>
              <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.07em] ui-text-secondary">
                {t('loanHistory', 'Historique des prêts')}
              </p>
              {detail.loans === null ? (
                <p className="mt-2 text-sm ui-text-secondary">{tCommon('loading', 'Chargement...')}</p>
              ) : detail.loans.length === 0 ? (
                <p className="mt-2 text-sm ui-text-secondary">{t('noLoans', "Ce livre n'a pas encore été prêté.")}</p>
              ) : (
                <div className="mt-2 space-y-2">
                  {detail.loans.map((loan) => (
                    <div
                      key={loan.id}
                      className="flex items-start justify-between gap-3 rounded-[10px] border border-(--border-subtle) bg-(--surface-soft) px-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium ui-text-primary">{loan.borrowerName}</p>
                        <p className="text-xs ui-text-secondary">
                          {formatDate(loan.issuedAt)} → {formatDate(loan.dueDate)}
                          {loan.returnedAt ? ` · ${t('returnedOn', 'Rendu le')} ${formatDate(loan.returnedAt)}` : ''}
                        </p>
                      </div>
                      <StatusPill
                        tone={loan.status === 'RETURNED' ? 'success' : loan.status === 'LOST' || loan.overdue ? 'danger' : 'pending'}
                      >
                        {loan.status === 'RETURNED'
                          ? t('loanReturned', 'Rendu')
                          : loan.status === 'LOST'
                            ? t('loanLost', 'Perdu')
                            : loan.overdue
                              ? t('availOverdue', 'En retard')
                              : t('loanIssued', 'Prêté')}
                      </StatusPill>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </ResourceModal>
      ) : null}
    </DashboardLayout>
  )
}
