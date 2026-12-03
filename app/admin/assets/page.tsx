'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Download, Plus, Printer } from 'lucide-react'
import { DashboardLayout } from '@/components/layout/DashboardLayout'
import { Button } from '@/components/ui/Button'
import { Input, Select, TextArea } from '@/components/ui/Form'
import Table from '@/components/ui/Table'
import { useToast } from '@/components/ui/Toast'
import { KpiStrip, StatusPill } from '@/components/admin/detail'
import { DetailField, ResourceModal } from '@/components/admin/resources/ResourceModal'
import { useConfirmDialog } from '@/lib/useConfirmDialog'
import { useCurrency } from '@/lib/currency-context'
import { downloadCsv, printReport } from '@/lib/resource-exports'
import { apiErrorMessage, sortRows, useResourcePage, type SortDir } from '@/lib/use-resource-page'

type AssetCategory =
  | 'ELECTRONICS'
  | 'LAB_EQUIPMENT'
  | 'APPLIANCE'
  | 'VEHICLE'
  | 'FURNITURE'
  | 'SPORTS_EQUIPMENT'
  | 'OTHER'
type AssetStatus = 'IN_USE' | 'MAINTENANCE' | 'RETIRED'

interface AssetRow {
  id: string
  assetTag: string
  name: string
  category: AssetCategory
  location: string | null
  purchaseDate: string | null
  cost: number
  status: AssetStatus
  serialNumber: string | null
  supplier: string | null
  notes: string | null
  createdAt: string
  updatedAt: string
}

interface AssetHistoryEntry {
  id: string
  action: string
  summary: string | null
  createdAt: string
  actorName: string
}

interface Summary {
  total: number
  inUse: number
  maintenance: number
  retired: number
  totalValue: number
}

const CATEGORIES: AssetCategory[] = [
  'ELECTRONICS',
  'LAB_EQUIPMENT',
  'APPLIANCE',
  'VEHICLE',
  'FURNITURE',
  'SPORTS_EQUIPMENT',
  'OTHER',
]
const STATUSES: AssetStatus[] = ['IN_USE', 'MAINTENANCE', 'RETIRED']

const CATEGORY_KEYS: Record<AssetCategory, [string, string]> = {
  ELECTRONICS: ['catElectronics', 'Électronique'],
  LAB_EQUIPMENT: ['catLabEquipment', 'Équipement de laboratoire'],
  APPLIANCE: ['catAppliance', 'Appareil électroménager'],
  VEHICLE: ['catVehicle', 'Véhicule'],
  FURNITURE: ['catFurniture', 'Mobilier'],
  SPORTS_EQUIPMENT: ['catSports', 'Équipement sportif'],
  OTHER: ['catOther', 'Autre'],
}

const STATUS_KEYS: Record<AssetStatus, [string, string]> = {
  IN_USE: ['statusInUse', 'En service'],
  MAINTENANCE: ['statusMaintenance', 'En maintenance'],
  RETIRED: ['statusRetired', 'Retiré'],
}

const STATUS_TONE: Record<AssetStatus, 'success' | 'pending' | 'neutral'> = {
  IN_USE: 'success',
  MAINTENANCE: 'pending',
  RETIRED: 'neutral',
}

const EMPTY_FORM = {
  assetTag: '',
  name: '',
  category: 'ELECTRONICS' as AssetCategory,
  location: '',
  purchaseDate: '',
  cost: '',
  status: 'IN_USE' as AssetStatus,
  serialNumber: '',
  supplier: '',
  notes: '',
}

const PAGE_SIZE = 10

export default function AdminAssetsPage() {
  const { isReady, status, session, t, tCommon, formatDate, formatDateTime, navItems, layoutUser } =
    useResourcePage('assetsPage')
  const { showToast } = useToast()
  const { confirm } = useConfirmDialog()
  const { formatCurrency } = useCurrency()

  const [assets, setAssets] = useState<AssetRow[]>([])
  const [summary, setSummary] = useState<Summary>({ total: 0, inUse: 0, maintenance: 0, retired: 0, totalValue: 0 })
  const [schoolName, setSchoolName] = useState('')
  const [loading, setLoading] = useState(true)

  const [searchTerm, setSearchTerm] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [page, setPage] = useState(1)
  const [sort, setSort] = useState<{ key: string; dir: SortDir }>({ key: 'createdAt', dir: 'desc' })

  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<AssetRow | null>(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [saving, setSaving] = useState(false)

  const [detail, setDetail] = useState<{ asset: AssetRow; history: AssetHistoryEntry[] | null } | null>(null)

  const categoryLabel = useCallback(
    (category: AssetCategory) => t(CATEGORY_KEYS[category][0], CATEGORY_KEYS[category][1]),
    [t]
  )
  const statusLabel = useCallback(
    (value: AssetStatus) => t(STATUS_KEYS[value][0], STATUS_KEYS[value][1]),
    [t]
  )

  const fetchAssets = useCallback(async () => {
    try {
      setLoading(true)
      const res = await fetch('/api/assets', { cache: 'no-store' })
      const data = await res.json()
      if (!res.ok) {
        showToast(apiErrorMessage(data, t('failedLoad', 'Échec du chargement des actifs')), 'error')
        return
      }
      setAssets(Array.isArray(data.assets) ? data.assets : [])
      setSummary(data.summary)
      setSchoolName(data.schoolName || '')
    } catch {
      showToast(t('failedLoad', 'Échec du chargement des actifs'), 'error')
    } finally {
      setLoading(false)
    }
  }, [showToast, t])

  useEffect(() => {
    if (isReady) void fetchAssets()
  }, [isReady, fetchAssets])

  const filtered = useMemo(() => {
    const query = searchTerm.trim().toLowerCase()
    const rows = assets.filter((asset) => {
      if (categoryFilter && asset.category !== categoryFilter) return false
      if (statusFilter && asset.status !== statusFilter) return false
      if (!query) return true
      return [asset.assetTag, asset.name, asset.location, asset.serialNumber, asset.supplier, categoryLabel(asset.category)]
        .some((value) => String(value || '').toLowerCase().includes(query))
    })
    return sortRows(rows, sort.key, sort.dir, {
      assetTag: (a) => a.assetTag,
      name: (a) => a.name,
      category: (a) => categoryLabel(a.category),
      location: (a) => a.location,
      purchaseDate: (a) => a.purchaseDate,
      cost: (a) => a.cost,
      status: (a) => a.status,
      createdAt: (a) => a.createdAt,
    })
  }, [assets, searchTerm, categoryFilter, statusFilter, sort, categoryLabel])

  const pageRows = useMemo(() => filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), [filtered, page])

  const handleSort = (key: string) => {
    setSort((prev) => (prev.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }))
  }

  const openCreate = () => {
    setEditing(null)
    setForm(EMPTY_FORM)
    setShowForm(true)
  }

  const openEdit = (asset: AssetRow) => {
    setEditing(asset)
    setForm({
      assetTag: asset.assetTag,
      name: asset.name,
      category: asset.category,
      location: asset.location || '',
      purchaseDate: asset.purchaseDate ? asset.purchaseDate.slice(0, 10) : '',
      cost: String(asset.cost ?? ''),
      status: asset.status,
      serialNumber: asset.serialNumber || '',
      supplier: asset.supplier || '',
      notes: asset.notes || '',
    })
    setDetail(null)
    setShowForm(true)
  }

  const openDetails = async (asset: AssetRow) => {
    setDetail({ asset, history: null })
    try {
      const res = await fetch(`/api/assets/${asset.id}`, { cache: 'no-store' })
      const data = await res.json()
      if (res.ok) {
        setDetail({ asset: data.asset, history: data.history })
      } else {
        setDetail({ asset, history: [] })
      }
    } catch {
      setDetail({ asset, history: [] })
    }
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setSaving(true)
    try {
      const res = await fetch(editing ? `/api/assets/${editing.id}` : '/api/assets', {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, cost: form.cost === '' ? 0 : Number(form.cost) }),
      })
      const data = await res.json()
      if (!res.ok) {
        showToast(apiErrorMessage(data, t('failedSave', "Échec de l'enregistrement de l'actif")), 'error')
        return
      }
      setShowForm(false)
      setEditing(null)
      await fetchAssets()
      showToast(t('saved', 'Actif enregistré avec succès'), 'success')
    } catch {
      showToast(t('failedSave', "Échec de l'enregistrement de l'actif"), 'error')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (asset: AssetRow) => {
    const confirmed = await confirm({
      title: t('confirmDeleteTitle', "Supprimer l'actif"),
      description: t(
        'confirmDeleteDesc',
        "Cet actif sera définitivement retiré du registre. Pensez plutôt à le marquer comme « Retiré » pour conserver l'historique."
      ),
      variant: 'danger',
      confirmLabel: tCommon('delete', 'Supprimer'),
      cancelLabel: tCommon('cancel', 'Annuler'),
      entity: { name: asset.name, subtitle: asset.assetTag },
      allowBackdropClose: false,
      allowEscapeClose: false,
    })
    if (!confirmed) return

    try {
      const res = await fetch(`/api/assets/${asset.id}`, { method: 'DELETE' })
      const data = await res.json()
      if (!res.ok) {
        showToast(apiErrorMessage(data, t('failedDelete', "Échec de la suppression de l'actif")), 'error')
        return
      }
      setDetail(null)
      await fetchAssets()
      showToast(t('deleted', 'Actif supprimé'), 'success')
    } catch {
      showToast(t('failedDelete', "Échec de la suppression de l'actif"), 'error')
    }
  }

  const exportHeaders = useMemo(
    () => [
      t('colTag', "Étiquette"),
      t('colAsset', 'Actif'),
      t('colCategory', 'Catégorie'),
      t('colLocation', 'Emplacement'),
      t('colPurchased', "Date d'achat"),
      t('colCost', 'Coût'),
      t('colStatus', 'Statut'),
    ],
    [t]
  )

  const buildExportRows = useCallback(
    (money: (value: number) => string | number) =>
      filtered.map((asset) => [
        asset.assetTag,
        asset.name,
        categoryLabel(asset.category),
        asset.location || '',
        asset.purchaseDate ? formatDate(asset.purchaseDate) : '',
        money(asset.cost),
        statusLabel(asset.status),
      ]),
    [filtered, categoryLabel, statusLabel, formatDate]
  )

  const handleExportCsv = () => {
    downloadCsv(`assets-${new Date().toISOString().slice(0, 10)}`, exportHeaders, buildExportRows((v) => v))
  }

  const handlePrint = () => {
    const ok = printReport({
      title: t('printTitle', 'Registre des actifs'),
      schoolName,
      subtitle: t('printSubtitle', 'Actifs de l’école'),
      kpis: [
        { label: t('kpiTotal', 'Total des actifs'), value: summary.total },
        { label: t('kpiInUse', 'En service'), value: summary.inUse },
        { label: t('kpiMaintenance', 'En maintenance'), value: summary.maintenance },
        { label: t('kpiRetired', 'Retirés'), value: summary.retired },
        { label: t('kpiValue', 'Valeur totale'), value: formatCurrency(summary.totalValue) },
      ],
      headers: exportHeaders,
      rows: buildExportRows((v) => formatCurrency(v)),
      rightAlignedColumns: [5],
    })
    if (!ok) showToast(t('popupBlocked', "Autorisez les fenêtres pop-up pour imprimer."), 'warning')
  }

  const columns = useMemo(
    () => [
      {
        key: 'assetTag',
        label: t('colTag', 'Étiquette'),
        sortable: true,
        renderCell: (a: AssetRow) => <span className="font-semibold ui-text-primary">{a.assetTag}</span>,
      },
      {
        key: 'name',
        label: t('colAsset', 'Actif'),
        sortable: true,
        renderCell: (a: AssetRow) => (
          <div className="flex flex-col">
            <span className="font-medium ui-text-primary">{a.name}</span>
            {a.serialNumber ? <span className="text-xs ui-text-secondary">S/N {a.serialNumber}</span> : null}
          </div>
        ),
      },
      {
        key: 'category',
        label: t('colCategory', 'Catégorie'),
        sortable: true,
        renderCell: (a: AssetRow) => <span className="ui-text-secondary">{categoryLabel(a.category)}</span>,
      },
      {
        key: 'location',
        label: t('colLocation', 'Emplacement'),
        sortable: true,
        renderCell: (a: AssetRow) => <span className="ui-text-secondary">{a.location || '—'}</span>,
      },
      {
        key: 'purchaseDate',
        label: t('colPurchased', "Date d'achat"),
        sortable: true,
        renderCell: (a: AssetRow) => <span className="ui-text-secondary">{formatDate(a.purchaseDate)}</span>,
      },
      {
        key: 'cost',
        label: t('colCost', 'Coût'),
        sortable: true,
        renderCell: (a: AssetRow) => <span className="font-semibold ui-text-primary">{formatCurrency(a.cost)}</span>,
      },
      {
        key: 'status',
        label: t('colStatus', 'Statut'),
        sortable: true,
        renderCell: (a: AssetRow) => <StatusPill tone={STATUS_TONE[a.status]}>{statusLabel(a.status)}</StatusPill>,
      },
      { key: 'actions', label: t('colActions', 'Actions') },
    ],
    [t, categoryLabel, statusLabel, formatDate, formatCurrency]
  )

  const getRowActions = (asset: AssetRow) => [
    { label: t('actionView', 'Voir les détails'), onClick: () => void openDetails(asset) },
    { label: tCommon('edit', 'Modifier'), onClick: () => openEdit(asset) },
    { label: tCommon('delete', 'Supprimer'), danger: true, onClick: () => void handleDelete(asset) },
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
      {
        id: 'total',
        label: t('kpiTotal', 'Total des actifs'),
        value: summary.total,
        hint: `${t('kpiValue', 'Valeur totale')}: ${formatCurrency(summary.totalValue)}`,
      },
      { id: 'inUse', label: t('kpiInUse', 'En service'), value: summary.inUse },
      { id: 'maintenance', label: t('kpiMaintenance', 'En maintenance'), value: summary.maintenance },
      { id: 'retired', label: t('kpiRetired', 'Retirés'), value: summary.retired },
    ],
    [t, summary, formatCurrency]
  )

  if (status === 'loading' || !session || !layoutUser) {
    return <div>{tCommon('loading', 'Chargement...')}</div>
  }
  if (!isReady) return null

  const hasFilters = Boolean(categoryFilter || statusFilter || searchTerm.trim())

  return (
    <DashboardLayout user={layoutUser} navItems={navItems}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-[1.25rem] font-semibold ui-text-primary">{t('title', 'Actifs')}</h1>
            <p className="mt-1 text-sm ui-text-secondary">
              {t('subtitle', "Suivez les équipements et biens acquis par l'école.")}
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
              {t('addAsset', 'Ajouter un actif')}
            </Button>
          </div>
        </div>

        <KpiStrip items={kpiItems} />

        <Table
          title={t('register', 'Registre des actifs')}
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
          searchPlaceholder={t('searchPlaceholder', 'Rechercher un actif...')}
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
                value={statusFilter}
                onChange={(event) => {
                  setStatusFilter(event.target.value)
                  setPage(1)
                }}
                className="ui-select h-8 rounded-lg px-2.5 text-[0.75rem]"
                style={{ minHeight: '2rem', paddingTop: 0, paddingBottom: 0 }}
                aria-label={t('colStatus', 'Statut')}
              >
                <option value="">{t('allStatuses', 'Tous les statuts')}</option>
                {STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {statusLabel(value)}
                  </option>
                ))}
              </select>
              {hasFilters ? (
                <button
                  type="button"
                  className="ui-table-link text-sm whitespace-nowrap"
                  onClick={() => {
                    setCategoryFilter('')
                    setStatusFilter('')
                    setPage(1)
                  }}
                >
                  {t('clearFilters', 'Effacer')}
                </button>
              ) : null}
            </>
          }
          getRowActions={getRowActions}
          onRowClick={(asset) => void openDetails(asset)}
          emptyMessage={
            hasFilters
              ? t('noResults', 'Aucun actif ne correspond à votre recherche.')
              : t('noAssets', 'Aucun actif enregistré. Cliquez sur « Ajouter un actif » pour commencer.')
          }
          rowKey="id"
          ariaLabel={t('register', 'Registre des actifs')}
        />
      </div>

      {showForm ? (
        <ResourceModal
          size="lg"
          title={editing ? t('editAsset', "Modifier l'actif") : t('addAsset', 'Ajouter un actif')}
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
              <Button type="submit" form="asset-form" isLoading={saving}>
                {editing ? tCommon('update', 'Mettre à jour') : tCommon('create', 'Créer')}
              </Button>
            </>
          }
        >
          <form id="asset-form" onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label={t('labelName', "Nom de l'actif")}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
              placeholder={t('placeholderName', 'ex. : Ordinateur portable Dell')}
            />
            <div>
              <Input
                label={t('labelTag', "Étiquette d'actif")}
                value={form.assetTag}
                onChange={(e) => setForm({ ...form, assetTag: e.target.value })}
                placeholder="AST-0001"
              />
              {!editing ? (
                <p className="mt-1 text-xs ui-text-secondary">
                  {t('tagHint', 'Laissez vide pour générer automatiquement.')}
                </p>
              ) : null}
            </div>
            <Select
              label={t('colCategory', 'Catégorie')}
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value as AssetCategory })}
            >
              {CATEGORIES.map((value) => (
                <option key={value} value={value}>
                  {categoryLabel(value)}
                </option>
              ))}
            </Select>
            <Select
              label={t('colStatus', 'Statut')}
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as AssetStatus })}
            >
              {STATUSES.map((value) => (
                <option key={value} value={value}>
                  {statusLabel(value)}
                </option>
              ))}
            </Select>
            <Input
              label={t('colLocation', 'Emplacement')}
              value={form.location}
              onChange={(e) => setForm({ ...form, location: e.target.value })}
              placeholder={t('placeholderLocation', 'ex. : Laboratoire de sciences')}
            />
            <Input
              label={t('colPurchased', "Date d'achat")}
              type="date"
              value={form.purchaseDate}
              onChange={(e) => setForm({ ...form, purchaseDate: e.target.value })}
            />
            <Input
              label={t('colCost', 'Coût')}
              type="number"
              min="0"
              step="0.01"
              value={form.cost}
              onChange={(e) => setForm({ ...form, cost: e.target.value })}
              placeholder="0.00"
            />
            <Input
              label={t('labelSerial', 'Numéro de série')}
              value={form.serialNumber}
              onChange={(e) => setForm({ ...form, serialNumber: e.target.value })}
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

      {detail ? (
        <ResourceModal
          size="lg"
          title={detail.asset.name}
          subtitle={detail.asset.assetTag}
          onClose={() => setDetail(null)}
          footer={
            <>
              <Button type="button" variant="secondary" onClick={() => setDetail(null)}>
                {t('close', 'Fermer')}
              </Button>
              <Button type="button" onClick={() => openEdit(detail.asset)}>
                {tCommon('edit', 'Modifier')}
              </Button>
            </>
          }
        >
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              <DetailField label={t('colStatus', 'Statut')}>
                <StatusPill tone={STATUS_TONE[detail.asset.status]}>{statusLabel(detail.asset.status)}</StatusPill>
              </DetailField>
              <DetailField label={t('colCategory', 'Catégorie')}>{categoryLabel(detail.asset.category)}</DetailField>
              <DetailField label={t('colLocation', 'Emplacement')}>{detail.asset.location || '—'}</DetailField>
              <DetailField label={t('colPurchased', "Date d'achat")}>{formatDate(detail.asset.purchaseDate)}</DetailField>
              <DetailField label={t('colCost', 'Coût')}>
                <span className="font-semibold">{formatCurrency(detail.asset.cost)}</span>
              </DetailField>
              <DetailField label={t('labelSerial', 'Numéro de série')}>{detail.asset.serialNumber || '—'}</DetailField>
              <DetailField label={t('labelSupplier', 'Fournisseur')}>{detail.asset.supplier || '—'}</DetailField>
              <div className="col-span-2 sm:col-span-2">
                <DetailField label={t('labelNotes', 'Notes')}>{detail.asset.notes || '—'}</DetailField>
              </div>
            </div>

            <div>
              <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.07em] ui-text-secondary">
                {t('history', 'Historique')}
              </p>
              {detail.history === null ? (
                <p className="mt-2 text-sm ui-text-secondary">{tCommon('loading', 'Chargement...')}</p>
              ) : detail.history.length === 0 ? (
                <p className="mt-2 text-sm ui-text-secondary">{t('noHistory', "Aucun historique pour l'instant.")}</p>
              ) : (
                <div className="mt-2 space-y-2">
                  {detail.history.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex items-start justify-between gap-3 rounded-[10px] border border-(--border-subtle) bg-(--surface-soft) px-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium ui-text-primary">{entry.summary || entry.action}</p>
                        <p className="text-xs ui-text-secondary">
                          {t('by', 'par')} {entry.actorName}
                        </p>
                      </div>
                      <span className="shrink-0 text-xs ui-text-secondary">{formatDateTime(entry.createdAt)}</span>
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
