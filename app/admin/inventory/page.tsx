'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Download, Plus, Printer } from 'lucide-react'
import { DashboardLayout } from '@/components/layout/DashboardLayout'
import { Button } from '@/components/ui/Button'
import { Input, Select, TextArea } from '@/components/ui/Form'
import Table from '@/components/ui/Table'
import { useToast } from '@/components/ui/Toast'
import { KpiStrip, StatusPill } from '@/components/admin/detail'
import { ResourceModal } from '@/components/admin/resources/ResourceModal'
import { useConfirmDialog } from '@/lib/useConfirmDialog'
import { useCurrency } from '@/lib/currency-context'
import { downloadCsv, printReport } from '@/lib/resource-exports'
import { apiErrorMessage, sortRows, useResourcePage, type SortDir } from '@/lib/use-resource-page'
import type { StockHealth } from '@/lib/stock'

type StockCategory =
  | 'STATIONERY'
  | 'CLEANING'
  | 'OFFICE_PRINTING'
  | 'KITCHEN'
  | 'LAB_SUPPLIES'
  | 'MAINTENANCE'
  | 'OTHER'
type MovementType = 'INITIAL' | 'IN' | 'OUT' | 'ADJUSTMENT'
type MovementAction = 'IN' | 'OUT' | 'ADJUSTMENT'

interface StockRow {
  id: string
  name: string
  category: StockCategory
  unit: string
  quantity: number
  reorderLevel: number
  unitCost: number | null
  supplier: string | null
  notes: string | null
  health: StockHealth
  updatedAt: string
}

interface MovementRow {
  id: string
  type: MovementType
  quantityChange: number
  balanceAfter: number
  note: string | null
  createdAt: string
  actorName: string
}

interface Summary {
  total: number
  healthy: number
  low: number
  out: number
}

const CATEGORIES: StockCategory[] = [
  'STATIONERY',
  'CLEANING',
  'OFFICE_PRINTING',
  'KITCHEN',
  'LAB_SUPPLIES',
  'MAINTENANCE',
  'OTHER',
]
const HEALTHS: StockHealth[] = ['HEALTHY', 'LOW', 'OUT']

const CATEGORY_KEYS: Record<StockCategory, [string, string]> = {
  STATIONERY: ['catStationery', 'Papeterie'],
  CLEANING: ['catCleaning', 'Nettoyage'],
  OFFICE_PRINTING: ['catOfficePrinting', 'Bureau et impression'],
  KITCHEN: ['catKitchen', 'Cuisine'],
  LAB_SUPPLIES: ['catLabSupplies', 'Fournitures de laboratoire'],
  MAINTENANCE: ['catMaintenance', 'Entretien'],
  OTHER: ['catOther', 'Autre'],
}

const HEALTH_KEYS: Record<StockHealth, [string, string]> = {
  HEALTHY: ['healthHealthy', 'Bon'],
  LOW: ['healthLow', 'Stock faible'],
  OUT: ['healthOut', 'Rupture'],
}
const HEALTH_TONE: Record<StockHealth, 'success' | 'pending' | 'danger'> = {
  HEALTHY: 'success',
  LOW: 'pending',
  OUT: 'danger',
}

const MOVEMENT_KEYS: Record<MovementType, [string, string]> = {
  INITIAL: ['moveInitial', 'Stock initial'],
  IN: ['moveIn', 'Entrée'],
  OUT: ['moveOut', 'Sortie'],
  ADJUSTMENT: ['moveAdjustment', 'Ajustement'],
}

const EMPTY_FORM = {
  name: '',
  category: 'STATIONERY' as StockCategory,
  unit: '',
  quantity: '',
  reorderLevel: '',
  unitCost: '',
  supplier: '',
  notes: '',
}

const PAGE_SIZE = 10

function fmtQty(value: number) {
  return String(Math.round(value * 1000) / 1000)
}

export default function AdminInventoryPage() {
  const { isReady, status, session, t, tCommon, formatDateTime, navItems, layoutUser } =
    useResourcePage('inventoryPage')
  const { showToast } = useToast()
  const { confirm } = useConfirmDialog()
  const { formatCurrency } = useCurrency()

  const [items, setItems] = useState<StockRow[]>([])
  const [summary, setSummary] = useState<Summary>({ total: 0, healthy: 0, low: 0, out: 0 })
  const [schoolName, setSchoolName] = useState('')
  const [loading, setLoading] = useState(true)

  const [searchTerm, setSearchTerm] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [healthFilter, setHealthFilter] = useState('')
  const [page, setPage] = useState(1)
  const [sort, setSort] = useState<{ key: string; dir: SortDir }>({ key: 'name', dir: 'asc' })

  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<StockRow | null>(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [saving, setSaving] = useState(false)

  const [movementTarget, setMovementTarget] = useState<{ item: StockRow; type: MovementAction } | null>(null)
  const [movementForm, setMovementForm] = useState({ quantity: '', note: '' })
  const [movementSaving, setMovementSaving] = useState(false)

  const [history, setHistory] = useState<{ item: StockRow; movements: MovementRow[] | null } | null>(null)

  const categoryLabel = useCallback(
    (value: StockCategory) => t(CATEGORY_KEYS[value][0], CATEGORY_KEYS[value][1]),
    [t]
  )
  const healthLabel = useCallback((value: StockHealth) => t(HEALTH_KEYS[value][0], HEALTH_KEYS[value][1]), [t])
  const movementLabel = useCallback(
    (value: MovementType) => t(MOVEMENT_KEYS[value][0], MOVEMENT_KEYS[value][1]),
    [t]
  )

  const fetchItems = useCallback(async () => {
    try {
      setLoading(true)
      const res = await fetch('/api/inventory', { cache: 'no-store' })
      const data = await res.json()
      if (!res.ok) {
        showToast(apiErrorMessage(data, t('failedLoad', 'Échec du chargement du stock')), 'error')
        return
      }
      setItems(Array.isArray(data.items) ? data.items : [])
      setSummary(data.summary)
      setSchoolName(data.schoolName || '')
    } catch {
      showToast(t('failedLoad', 'Échec du chargement du stock'), 'error')
    } finally {
      setLoading(false)
    }
  }, [showToast, t])

  useEffect(() => {
    if (isReady) void fetchItems()
  }, [isReady, fetchItems])

  const filtered = useMemo(() => {
    const query = searchTerm.trim().toLowerCase()
    const rows = items.filter((item) => {
      if (categoryFilter && item.category !== categoryFilter) return false
      if (healthFilter && item.health !== healthFilter) return false
      if (!query) return true
      return [item.name, item.supplier, categoryLabel(item.category)].some((value) =>
        String(value || '').toLowerCase().includes(query)
      )
    })
    return sortRows(rows, sort.key, sort.dir, {
      name: (i) => i.name,
      category: (i) => categoryLabel(i.category),
      quantity: (i) => i.quantity,
      reorderLevel: (i) => i.reorderLevel,
      health: (i) => HEALTHS.indexOf(i.health),
    })
  }, [items, searchTerm, categoryFilter, healthFilter, sort, categoryLabel])

  const pageRows = useMemo(() => filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), [filtered, page])

  const handleSort = (key: string) => {
    setSort((prev) => (prev.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }))
  }

  const openCreate = () => {
    setEditing(null)
    setForm(EMPTY_FORM)
    setShowForm(true)
  }

  const openEdit = (item: StockRow) => {
    setEditing(item)
    setForm({
      name: item.name,
      category: item.category,
      unit: item.unit,
      quantity: '',
      reorderLevel: String(item.reorderLevel),
      unitCost: item.unitCost == null ? '' : String(item.unitCost),
      supplier: item.supplier || '',
      notes: item.notes || '',
    })
    setShowForm(true)
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setSaving(true)
    try {
      const payload = {
        name: form.name,
        category: form.category,
        unit: form.unit.trim() || 'unit',
        reorderLevel: form.reorderLevel === '' ? 0 : Number(form.reorderLevel),
        unitCost: form.unitCost === '' ? null : Number(form.unitCost),
        supplier: form.supplier,
        notes: form.notes,
        ...(editing ? {} : { quantity: form.quantity === '' ? 0 : Number(form.quantity) }),
      }
      const res = await fetch(editing ? `/api/inventory/${editing.id}` : '/api/inventory', {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await res.json()
      if (!res.ok) {
        showToast(apiErrorMessage(data, t('failedSave', "Échec de l'enregistrement de l'article")), 'error')
        return
      }
      setShowForm(false)
      setEditing(null)
      await fetchItems()
      showToast(t('saved', 'Article enregistré avec succès'), 'success')
    } catch {
      showToast(t('failedSave', "Échec de l'enregistrement de l'article"), 'error')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (item: StockRow) => {
    const confirmed = await confirm({
      title: t('confirmDeleteTitle', "Supprimer l'article"),
      description: t(
        'confirmDeleteDesc',
        "Cet article et tout son historique de mouvements seront définitivement supprimés."
      ),
      variant: 'danger',
      confirmLabel: tCommon('delete', 'Supprimer'),
      cancelLabel: tCommon('cancel', 'Annuler'),
      entity: { name: item.name, subtitle: `${fmtQty(item.quantity)} ${item.unit}` },
      allowBackdropClose: false,
      allowEscapeClose: false,
    })
    if (!confirmed) return

    try {
      const res = await fetch(`/api/inventory/${item.id}`, { method: 'DELETE' })
      const data = await res.json()
      if (!res.ok) {
        showToast(apiErrorMessage(data, t('failedDelete', "Échec de la suppression de l'article")), 'error')
        return
      }
      await fetchItems()
      showToast(t('deleted', 'Article supprimé'), 'success')
    } catch {
      showToast(t('failedDelete', "Échec de la suppression de l'article"), 'error')
    }
  }

  const openMovement = (item: StockRow, type: MovementAction) => {
    setMovementTarget({ item, type })
    setMovementForm({ quantity: type === 'ADJUSTMENT' ? fmtQty(item.quantity) : '', note: '' })
  }

  const handleMovementSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!movementTarget) return
    setMovementSaving(true)
    try {
      const res = await fetch(`/api/inventory/${movementTarget.item.id}/movements`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: movementTarget.type,
          quantity: movementForm.quantity === '' ? 0 : Number(movementForm.quantity),
          note: movementForm.note,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        showToast(apiErrorMessage(data, t('failedMovement', "Échec de l'enregistrement du mouvement")), 'error')
        return
      }
      setMovementTarget(null)
      await fetchItems()
      showToast(t('movementSaved', 'Mouvement de stock enregistré'), 'success')
    } catch {
      showToast(t('failedMovement', "Échec de l'enregistrement du mouvement"), 'error')
    } finally {
      setMovementSaving(false)
    }
  }

  const loadMovements = async (item: StockRow): Promise<MovementRow[] | null> => {
    try {
      const res = await fetch(`/api/inventory/${item.id}/movements`, { cache: 'no-store' })
      const data = await res.json()
      if (!res.ok) {
        showToast(apiErrorMessage(data, t('failedHistory', "Échec du chargement de l'historique")), 'error')
        return null
      }
      return data.movements as MovementRow[]
    } catch {
      showToast(t('failedHistory', "Échec du chargement de l'historique"), 'error')
      return null
    }
  }

  const openHistory = async (item: StockRow) => {
    setHistory({ item, movements: null })
    const movements = await loadMovements(item)
    if (movements === null) setHistory(null)
    else setHistory({ item, movements })
  }

  const historyHeaders = useMemo(
    () => [
      t('histDate', 'Date'),
      t('histType', 'Type'),
      t('histChange', 'Variation'),
      t('histBalance', 'Solde'),
      t('histNote', 'Note'),
      t('histBy', 'Par'),
    ],
    [t]
  )

  const movementRows = useCallback(
    (movements: MovementRow[]) =>
      movements.map((m) => [
        formatDateTime(m.createdAt),
        movementLabel(m.type),
        `${m.quantityChange > 0 ? '+' : ''}${fmtQty(m.quantityChange)}`,
        fmtQty(m.balanceAfter),
        m.note || '',
        m.actorName,
      ]),
    [formatDateTime, movementLabel]
  )

  const downloadItemHistory = async (item: StockRow, preloaded?: MovementRow[] | null) => {
    const movements = preloaded ?? (await loadMovements(item))
    if (!movements) return
    const slug = item.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'item'
    downloadCsv(`stock-history-${slug}-${new Date().toISOString().slice(0, 10)}`, historyHeaders, movementRows(movements))
  }

  const exportHeaders = useMemo(
    () => [
      t('colItem', 'Article'),
      t('colCategory', 'Catégorie'),
      t('colInStock', 'En stock'),
      t('colUnit', 'Unité'),
      t('colReorder', 'Seuil de réapprovisionnement'),
      t('colHealth', 'État du stock'),
    ],
    [t]
  )

  const buildExportRows = useCallback(
    () =>
      filtered.map((item) => [
        item.name,
        categoryLabel(item.category),
        fmtQty(item.quantity),
        item.unit,
        fmtQty(item.reorderLevel),
        healthLabel(item.health),
      ]),
    [filtered, categoryLabel, healthLabel]
  )

  const handleExportCsv = () => {
    downloadCsv(`stock-${new Date().toISOString().slice(0, 10)}`, exportHeaders, buildExportRows())
  }

  const handlePrint = () => {
    const ok = printReport({
      title: t('printTitle', 'Inventaire du stock'),
      schoolName,
      subtitle: t('printSubtitle', 'Consommables de l’école'),
      kpis: [
        { label: t('kpiTotal', "Total d'articles"), value: summary.total },
        { label: t('kpiHealthy', 'Stock bon'), value: summary.healthy },
        { label: t('kpiLow', 'Stock faible'), value: summary.low },
        { label: t('kpiOut', 'En rupture'), value: summary.out },
      ],
      headers: exportHeaders,
      rows: buildExportRows(),
      rightAlignedColumns: [2, 4],
    })
    if (!ok) showToast(t('popupBlocked', 'Autorisez les fenêtres pop-up pour imprimer.'), 'warning')
  }

  const columns = useMemo(
    () => [
      {
        key: 'name',
        label: t('colItem', 'Article'),
        sortable: true,
        renderCell: (i: StockRow) => (
          <div className="flex flex-col">
            <span className="font-medium ui-text-primary">{i.name}</span>
            {i.supplier ? <span className="text-xs ui-text-secondary">{i.supplier}</span> : null}
          </div>
        ),
      },
      {
        key: 'category',
        label: t('colCategory', 'Catégorie'),
        sortable: true,
        renderCell: (i: StockRow) => <span className="ui-text-secondary">{categoryLabel(i.category)}</span>,
      },
      {
        key: 'quantity',
        label: t('colInStock', 'En stock'),
        sortable: true,
        renderCell: (i: StockRow) => (
          <span className="font-semibold ui-text-primary">
            {fmtQty(i.quantity)} <span className="font-normal ui-text-secondary">{i.unit}</span>
          </span>
        ),
      },
      {
        key: 'reorderLevel',
        label: t('colReorder', 'Seuil de réapprovisionnement'),
        sortable: true,
        renderCell: (i: StockRow) => <span className="ui-text-secondary">{fmtQty(i.reorderLevel)}</span>,
      },
      {
        key: 'health',
        label: t('colHealth', 'État du stock'),
        sortable: true,
        renderCell: (i: StockRow) => <StatusPill tone={HEALTH_TONE[i.health]}>{healthLabel(i.health)}</StatusPill>,
      },
      { key: 'actions', label: t('colActions', 'Actions') },
    ],
    [t, categoryLabel, healthLabel]
  )

  const getRowActions = (item: StockRow) => [
    { label: t('actionAddStock', 'Ajouter du stock'), onClick: () => openMovement(item, 'IN') },
    { label: t('actionUseStock', 'Enregistrer une sortie'), onClick: () => openMovement(item, 'OUT') },
    { label: t('actionHistory', 'Données historiques'), onClick: () => void openHistory(item) },
    { label: t('actionDownload', 'Télécharger'), onClick: () => void downloadItemHistory(item) },
    { label: tCommon('edit', 'Modifier'), onClick: () => openEdit(item) },
    { label: tCommon('delete', 'Supprimer'), danger: true, onClick: () => void handleDelete(item) },
  ]

  const filterOptions = useMemo(
    () => [
      { value: '', label: t('allCategories', 'Toutes les catégories') },
      ...CATEGORIES.map((value) => ({ value, label: categoryLabel(value) })),
    ],
    [t, categoryLabel]
  )

  const kpiItems = useMemo(
    () => [
      { id: 'total', label: t('kpiTotal', "Total d'articles"), value: summary.total },
      { id: 'healthy', label: t('kpiHealthy', 'Stock bon'), value: summary.healthy },
      { id: 'low', label: t('kpiLow', 'Stock faible'), value: summary.low },
      { id: 'out', label: t('kpiOut', 'En rupture'), value: summary.out },
    ],
    [t, summary]
  )

  if (status === 'loading' || !session || !layoutUser) {
    return <div>{tCommon('loading', 'Chargement...')}</div>
  }
  if (!isReady) return null

  const hasFilters = Boolean(categoryFilter || healthFilter || searchTerm.trim())
  const movementTitle = movementTarget
    ? movementTarget.type === 'IN'
      ? t('actionAddStock', 'Ajouter du stock')
      : movementTarget.type === 'OUT'
        ? t('actionUseStock', 'Enregistrer une sortie')
        : t('actionRecount', 'Recompter le stock')
    : ''

  return (
    <DashboardLayout user={layoutUser} navItems={navItems}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-[1.25rem] font-semibold ui-text-primary">{t('title', 'Stock / Inventaire')}</h1>
            <p className="mt-1 text-sm ui-text-secondary">
              {t('subtitle', 'Suivez les consommables : papier, craies, produits de nettoyage, toners et plus.')}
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
              {t('addItem', 'Ajouter un article')}
            </Button>
          </div>
        </div>

        <KpiStrip items={kpiItems} />

        <Table
          title={t('register', 'Registre du stock')}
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
          searchPlaceholder={t('searchPlaceholder', 'Rechercher un article...')}
          filterLabel={t('colCategory', 'Catégorie')}
          filterOptions={filterOptions}
          activeFilter={categoryFilter}
          onFilterChange={(value) => {
            setCategoryFilter(value)
            setPage(1)
          }}
          headerControls={
            <>
              <select
                value={healthFilter}
                onChange={(event) => {
                  setHealthFilter(event.target.value)
                  setPage(1)
                }}
                className="ui-select h-8 rounded-lg px-2.5 text-[0.75rem]"
                style={{ minHeight: '2rem', paddingTop: 0, paddingBottom: 0 }}
                aria-label={t('colHealth', 'État du stock')}
              >
                <option value="">{t('allHealth', 'Tous les états')}</option>
                {HEALTHS.map((value) => (
                  <option key={value} value={value}>
                    {healthLabel(value)}
                  </option>
                ))}
              </select>
              {hasFilters ? (
                <button
                  type="button"
                  className="ui-table-link text-sm whitespace-nowrap"
                  onClick={() => {
                    setCategoryFilter('')
                    setHealthFilter('')
                    setPage(1)
                  }}
                >
                  {t('clearFilters', 'Effacer')}
                </button>
              ) : null}
            </>
          }
          getRowActions={getRowActions}
          onRowClick={(item) => void openHistory(item)}
          emptyMessage={
            hasFilters
              ? t('noResults', 'Aucun article ne correspond à votre recherche.')
              : t('noItems', 'Aucun article en stock. Cliquez sur « Ajouter un article » pour commencer.')
          }
          rowKey="id"
          ariaLabel={t('register', 'Registre du stock')}
        />
      </div>

      {showForm ? (
        <ResourceModal
          size="lg"
          title={editing ? t('editItem', "Modifier l'article") : t('addItem', 'Ajouter un article')}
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
              <Button type="submit" form="stock-form" isLoading={saving}>
                {editing ? tCommon('update', 'Mettre à jour') : tCommon('create', 'Créer')}
              </Button>
            </>
          }
        >
          <form id="stock-form" onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label={t('colItem', 'Article')}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
              placeholder={t('placeholderName', 'ex. : Papier A4')}
            />
            <Select
              label={t('colCategory', 'Catégorie')}
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value as StockCategory })}
            >
              {CATEGORIES.map((value) => (
                <option key={value} value={value}>
                  {categoryLabel(value)}
                </option>
              ))}
            </Select>
            <Input
              label={t('labelUnit', 'Unité')}
              value={form.unit}
              onChange={(e) => setForm({ ...form, unit: e.target.value })}
              placeholder={t('placeholderUnit', 'ex. : ramette, boîte, bouteille')}
            />
            {editing ? (
              <div>
                <p className="mb-2 block text-sm font-medium ui-text-secondary">{t('colInStock', 'En stock')}</p>
                <p className="text-sm ui-text-primary">
                  {fmtQty(editing.quantity)} {editing.unit}
                </p>
                <p className="mt-1 text-xs ui-text-secondary">
                  {t('quantityHint', "Utilisez « Ajouter du stock » ou « Enregistrer une sortie » pour modifier la quantité.")}
                </p>
              </div>
            ) : (
              <Input
                label={t('labelOpening', 'Quantité initiale')}
                type="number"
                min="0"
                step="any"
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                placeholder="0"
              />
            )}
            <Input
              label={t('colReorder', 'Seuil de réapprovisionnement')}
              type="number"
              min="0"
              step="any"
              value={form.reorderLevel}
              onChange={(e) => setForm({ ...form, reorderLevel: e.target.value })}
              placeholder="0"
            />
            <Input
              label={t('labelUnitCost', 'Coût unitaire (optionnel)')}
              type="number"
              min="0"
              step="0.01"
              value={form.unitCost}
              onChange={(e) => setForm({ ...form, unitCost: e.target.value })}
              placeholder={formatCurrency(0)}
            />
            <div className="sm:col-span-2">
              <Input
                label={t('labelSupplier', 'Fournisseur')}
                value={form.supplier}
                onChange={(e) => setForm({ ...form, supplier: e.target.value })}
              />
            </div>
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

      {movementTarget ? (
        <ResourceModal
          title={movementTitle}
          subtitle={`${movementTarget.item.name} · ${t('colInStock', 'En stock')}: ${fmtQty(movementTarget.item.quantity)} ${movementTarget.item.unit}`}
          onClose={() => setMovementTarget(null)}
          footer={
            <>
              <Button type="button" variant="secondary" onClick={() => setMovementTarget(null)}>
                {tCommon('cancel', 'Annuler')}
              </Button>
              <Button type="submit" form="movement-form" isLoading={movementSaving}>
                {tCommon('save', 'Enregistrer')}
              </Button>
            </>
          }
        >
          <form id="movement-form" onSubmit={handleMovementSubmit} className="space-y-3">
            <Select
              label={t('histType', 'Type')}
              value={movementTarget.type}
              onChange={(e) => {
                const type = e.target.value as MovementAction
                setMovementTarget({ ...movementTarget, type })
                setMovementForm((prev) => ({
                  ...prev,
                  quantity: type === 'ADJUSTMENT' ? fmtQty(movementTarget.item.quantity) : '',
                }))
              }}
            >
              <option value="IN">{t('moveIn', 'Entrée')}</option>
              <option value="OUT">{t('moveOut', 'Sortie')}</option>
              <option value="ADJUSTMENT">{t('moveAdjustment', 'Ajustement')}</option>
            </Select>
            <Input
              label={
                movementTarget.type === 'ADJUSTMENT'
                  ? t('labelCounted', 'Quantité comptée')
                  : t('labelQuantity', 'Quantité')
              }
              type="number"
              min="0"
              step="any"
              required
              value={movementForm.quantity}
              onChange={(e) => setMovementForm({ ...movementForm, quantity: e.target.value })}
            />
            <TextArea
              label={t('histNote', 'Note')}
              rows={2}
              value={movementForm.note}
              onChange={(e) => setMovementForm({ ...movementForm, note: e.target.value })}
              placeholder={t('placeholderNote', 'ex. : Livraison du fournisseur, utilisé en salle 4')}
            />
          </form>
        </ResourceModal>
      ) : null}

      {history ? (
        <ResourceModal
          size="xl"
          title={t('historyTitle', 'Données historiques')}
          subtitle={`${history.item.name} · ${t('colInStock', 'En stock')}: ${fmtQty(history.item.quantity)} ${history.item.unit}`}
          onClose={() => setHistory(null)}
          footer={
            <>
              <Button type="button" variant="secondary" onClick={() => setHistory(null)}>
                {t('close', 'Fermer')}
              </Button>
              <Button
                type="button"
                variant="secondary"
                className="inline-flex items-center gap-1.5"
                disabled={!history.movements?.length}
                onClick={() => void downloadItemHistory(history.item, history.movements)}
              >
                <Download className="h-4 w-4" />
                {t('actionDownload', 'Télécharger')}
              </Button>
            </>
          }
        >
          {history.movements === null ? (
            <p className="text-sm ui-text-secondary">{tCommon('loading', 'Chargement...')}</p>
          ) : history.movements.length === 0 ? (
            <p className="text-sm ui-text-secondary">{t('noHistory', 'Aucun mouvement enregistré.')}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="ui-table no-table-stripes min-w-full table-auto">
                <thead>
                  <tr className="text-left">
                    {historyHeaders.map((header, index) => (
                      <th key={header} className={index === 2 || index === 3 ? 'text-right' : undefined}>
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {history.movements.map((m) => (
                    <tr key={m.id}>
                      <td className="ui-text-secondary whitespace-nowrap">{formatDateTime(m.createdAt)}</td>
                      <td>{movementLabel(m.type)}</td>
                      <td className="text-right font-semibold ui-text-primary">
                        {m.quantityChange > 0 ? '+' : ''}
                        {fmtQty(m.quantityChange)}
                      </td>
                      <td className="text-right ui-text-primary">{fmtQty(m.balanceAfter)}</td>
                      <td className="ui-text-secondary">{m.note || '—'}</td>
                      <td className="ui-text-secondary">{m.actorName}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </ResourceModal>
      ) : null}
    </DashboardLayout>
  )
}
