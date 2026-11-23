'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { redirect } from 'next/navigation'
import { ArrowLeft, Check } from 'lucide-react'
import { DashboardLayout } from '@/components/layout/DashboardLayout'
import { Button } from '@/components/ui/Button'
import { Select } from '@/components/ui/Form'
import { useToast } from '@/components/ui/Toast'
import { ADMIN_NAV_ITEMS, DEPUTY_ADMIN_NAV_ITEMS } from '@/lib/admin-nav'
import { translateText } from '@/lib/client-i18n'
import { useLocale } from '@/lib/locale-context'

type AcademicYear = { id: string; year: number; name: string; isCurrent: boolean }
type ClassRow = { id: string; name: string; academicYear: number | null }
type StudentRow = {
  id: string
  firstName: string
  lastName: string
  admissionNumber: string | null
  classId: string
  class?: { id: string; name: string } | null
}

type PlacementAction = 'PROMOTE' | 'REMAIN' | 'GRADUATE'

type DraftPlacement = {
  action: PlacementAction
  toClassId: string
}

export default function YearPlacementPage() {
  const { data: session, status } = useSession()
  const { showToast } = useToast()
  const { locale } = useLocale()
  const t = useCallback((s: string) => translateText(s, locale), [locale])

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [years, setYears] = useState<AcademicYear[]>([])
  const [classes, setClasses] = useState<ClassRow[]>([])
  const [students, setStudents] = useState<StudentRow[]>([])
  const [targetYearId, setTargetYearId] = useState('')
  const [classFilter, setClassFilter] = useState('')
  const [bulkPromoteClassId, setBulkPromoteClassId] = useState('')
  const [drafts, setDrafts] = useState<Record<string, DraftPlacement>>({})

  useEffect(() => {
    if (status === 'unauthenticated') redirect('/login')
    if (session?.user?.role && session.user.role !== 'SCHOOL_ADMIN' && session.user.role !== 'DEPUTY_ADMIN') {
      redirect('/admin/dashboard')
    }
  }, [session, status])

  const load = useCallback(async () => {
    try {
      setLoading(true)
      const [termsRes, classesRes, studentsRes] = await Promise.all([
        fetch('/api/terms'),
        fetch('/api/classes'),
        fetch('/api/students?status=ACTIVE'),
      ])

      const termsData = termsRes.ok ? await termsRes.json() : { academicYears: [] }
      const classesData = classesRes.ok ? await classesRes.json() : { classes: [] }
      const studentsData = studentsRes.ok ? await studentsRes.json() : { students: [] }

      const academicYears: AcademicYear[] = Array.isArray(termsData.academicYears)
        ? termsData.academicYears
        : []
      const classRows: ClassRow[] = Array.isArray(classesData.classes)
        ? classesData.classes.filter((c: ClassRow) => c.name !== 'Unassigned')
        : []
      const studentRows: StudentRow[] = Array.isArray(studentsData.students)
        ? studentsData.students
        : Array.isArray(studentsData)
          ? studentsData
          : []

      setYears(academicYears)
      setClasses(classRows)
      setStudents(studentRows)

      const current = academicYears.find((y) => y.isCurrent) || academicYears[0]
      setTargetYearId(current?.id || '')

      const initial: Record<string, DraftPlacement> = {}
      for (const student of studentRows) {
        initial[student.id] = { action: 'REMAIN', toClassId: student.classId }
      }
      setDrafts(initial)
    } catch {
      showToast(t('Failed to load placement data'), 'error')
    } finally {
      setLoading(false)
    }
  }, [showToast, t])

  useEffect(() => {
    if (session?.user) void load()
  }, [session?.user, load])

  const classOptions = useMemo(() => {
    const nameCounts = classes.reduce<Record<string, number>>((acc, c) => {
      acc[c.name] = (acc[c.name] || 0) + 1
      return acc
    }, {})
    return [...classes]
      .sort(
        (a, b) =>
          a.name.localeCompare(b.name) ||
          (a.academicYear ?? 0) - (b.academicYear ?? 0)
      )
      .map((c) => ({
        value: c.id,
        label:
          (nameCounts[c.name] || 0) > 1
            ? `${c.name}${c.academicYear != null ? ` (${c.academicYear})` : ''}`
            : c.name,
      }))
  }, [classes])

  const promoteTargetsFor = useCallback(
    (studentClassId: string) => classOptions.filter((opt) => opt.value !== studentClassId),
    [classOptions]
  )

  const filteredStudents = useMemo(() => {
    if (!classFilter) return students
    return students.filter((s) => s.classId === classFilter)
  }, [students, classFilter])

  const summary = useMemo(() => {
    let promote = 0
    let remain = 0
    let graduate = 0
    for (const student of filteredStudents) {
      const action = drafts[student.id]?.action || 'REMAIN'
      if (action === 'PROMOTE') promote += 1
      else if (action === 'GRADUATE') graduate += 1
      else remain += 1
    }
    return { promote, remain, graduate }
  }, [filteredStudents, drafts])

  const setAction = (studentId: string, action: PlacementAction) => {
    const student = students.find((s) => s.id === studentId)
    setDrafts((prev) => {
      if (action === 'REMAIN') {
        return {
          ...prev,
          [studentId]: { action, toClassId: student?.classId || '' },
        }
      }
      if (action === 'GRADUATE') {
        return {
          ...prev,
          [studentId]: { action, toClassId: '' },
        }
      }
      // PROMOTE: require an explicit different class
      const targets = promoteTargetsFor(student?.classId || '')
      return {
        ...prev,
        [studentId]: {
          action,
          toClassId: targets.length === 1 ? targets[0].value : '',
        },
      }
    })
  }

  const setTargetClass = (studentId: string, toClassId: string) => {
    setDrafts((prev) => ({
      ...prev,
      [studentId]: {
        action: prev[studentId]?.action || 'PROMOTE',
        toClassId,
      },
    }))
  }

  const applyBulkAction = (action: PlacementAction) => {
    setDrafts((prev) => {
      const next = { ...prev }
      for (const student of filteredStudents) {
        next[student.id] = {
          action,
          toClassId:
            action === 'REMAIN'
              ? student.classId
              : action === 'GRADUATE'
                ? ''
                : next[student.id]?.toClassId || '',
        }
      }
      return next
    })
  }

  const bulkPromoteTargets = useMemo(() => {
    if (!classFilter) return classOptions
    return classOptions.filter((opt) => opt.value !== classFilter)
  }, [classOptions, classFilter])

  const applyBulkPromote = () => {
    if (!bulkPromoteClassId) {
      showToast(t('Choose a class to promote everyone into'), 'warning')
      return
    }
    if (filteredStudents.length === 0) {
      showToast(t('No active students to place.'), 'warning')
      return
    }
    setDrafts((prev) => {
      const next = { ...prev }
      for (const student of filteredStudents) {
        if (student.classId === bulkPromoteClassId) {
          next[student.id] = { action: 'REMAIN', toClassId: student.classId }
          continue
        }
        next[student.id] = { action: 'PROMOTE', toClassId: bulkPromoteClassId }
      }
      return next
    })
    showToast(t('All shown students marked for promote'), 'success')
  }

  const handleSubmit = async () => {
    if (!targetYearId) {
      showToast(t('Select the academic year these placements apply to'), 'warning')
      return
    }

    const placements = filteredStudents.map((student) => {
      const draft = drafts[student.id] || { action: 'REMAIN' as PlacementAction, toClassId: student.classId }
      return {
        studentId: student.id,
        action: draft.action,
        toClassId:
          draft.action === 'GRADUATE'
            ? undefined
            : draft.action === 'REMAIN'
              ? draft.toClassId || student.classId
              : draft.toClassId,
      }
    })

    const missingPromote = placements.filter((p) => p.action === 'PROMOTE' && !p.toClassId)
    if (missingPromote.length > 0) {
      showToast(t('Choose a target class for every promoted student'), 'warning')
      return
    }

    try {
      setSaving(true)
      const res = await fetch('/api/students/year-placement', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ academicYearId: targetYearId, placements }),
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || t('Failed to apply placements'))
      }

      const s = data.summary || {}
      showToast(
        t('Placements applied') +
          `: ${s.promoted || 0} ${t('promoted')}, ${s.remained || 0} ${t('remained')}, ${s.graduated || 0} ${t('graduated')}`,
        'success'
      )
      await load()
    } catch (error) {
      showToast(error instanceof Error ? error.message : t('Failed to apply placements'), 'error')
    } finally {
      setSaving(false)
    }
  }

  if (status === 'loading' || !session?.user) {
    return <div className="p-6 text-sm ui-text-secondary">{t('Loading...')}</div>
  }

  return (
    <DashboardLayout
      user={{
        name: session.user.name || '',
        email: session.user.email || '',
        role: session.user.role || '',
      }}
      navItems={session.user.role === 'DEPUTY_ADMIN' ? DEPUTY_ADMIN_NAV_ITEMS : ADMIN_NAV_ITEMS}
    >
      <div className="space-y-4 p-4 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <Link
              href="/admin/students"
              className="mb-2 inline-flex items-center gap-1 text-sm font-medium text-[#635bff] hover:text-[#5146e8]"
            >
              <ArrowLeft className="h-4 w-4" />
              {t('Students')} →
            </Link>
            <h1 className="text-[1.25rem] font-semibold ui-text-primary">{t('Year placement')}</h1>
            <p className="mt-1 max-w-2xl text-sm ui-text-secondary">
              {t(
                'Classes stay the same (teachers and subjects included). Move students into the right class for the new year, keep repeaters, or graduate leavers.'
              )}
            </p>
          </div>
          <Button
            className="inline-flex items-center gap-1.5"
            isLoading={saving}
            disabled={loading || filteredStudents.length === 0}
            onClick={() => void handleSubmit()}
          >
            <Check className="h-4 w-4" />
            {t('Apply placements')}
          </Button>
        </div>

        <div className="rounded-[10px] border border-[#e0e6ed] bg-white p-4 sm:p-5 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label={t('Placement year')}
              value={targetYearId}
              onChange={(e) => setTargetYearId(e.target.value)}
              options={years.map((y) => ({
                value: y.id,
                label: `${y.name} (${y.year})${y.isCurrent ? ` · ${t('Current')}` : ''}`,
              }))}
            />
            <Select
              label={t('Filter by current class')}
              value={classFilter}
              onChange={(e) => {
                setClassFilter(e.target.value)
                setBulkPromoteClassId('')
              }}
              options={[{ value: '', label: t('All classes') }, ...classOptions]}
            />
          </div>

          <div className="rounded-[6px] border border-[#e0e6ed] bg-[#f6f9fc] p-3">
            <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.07em] text-[#8898aa]">
              {t('Promote whole class')}
            </p>
            <p className="mt-1 text-xs ui-text-secondary">
              {t('Filter a class above, pick the next class, then promote everyone shown.')}
            </p>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
              <div className="min-w-0 flex-1">
                <Select
                  label={t('Promote all into')}
                  value={bulkPromoteClassId}
                  onChange={(e) => setBulkPromoteClassId(e.target.value)}
                  options={[
                    { value: '', label: t('Select class') },
                    ...bulkPromoteTargets,
                  ]}
                />
              </div>
              <Button
                type="button"
                variant="secondary"
                className="shrink-0"
                disabled={bulkPromoteTargets.length === 0 || filteredStudents.length === 0}
                onClick={applyBulkPromote}
              >
                {t('Promote all shown')}
              </Button>
            </div>
            {bulkPromoteTargets.length === 0 ? (
              <p className="mt-2 text-xs text-[#b07d00]">
                {t(
                  'Promotion needs at least two classes (for example Grade 5 → Grade 6). Create the next grade under Classes, then return here.'
                )}{' '}
                <Link href="/admin/classes" className="font-medium text-[#635bff] hover:text-[#5146e8]">
                  {t('Open classes')} →
                </Link>
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              className="text-xs font-medium text-[#635bff] hover:text-[#5146e8]"
              onClick={() => applyBulkAction('REMAIN')}
            >
              {t('Mark all remain')}
            </button>
            <button
              type="button"
              className="text-xs font-medium text-[#635bff] hover:text-[#5146e8]"
              onClick={() => applyBulkAction('GRADUATE')}
            >
              {t('Mark all graduate')}
            </button>
          </div>

          <p className="text-xs ui-text-secondary">
            {summary.promote} {t('promote')} · {summary.remain} {t('remain')} · {summary.graduate}{' '}
            {t('graduate')} · {filteredStudents.length} {t('students shown')}
          </p>
        </div>

        <div className="overflow-hidden rounded-[10px] border border-[#e0e6ed] bg-white">
          {loading ? (
            <p className="p-5 text-sm ui-text-secondary">{t('Loading...')}</p>
          ) : filteredStudents.length === 0 ? (
            <p className="p-5 text-sm ui-text-secondary">{t('No active students to place.')}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="ui-table min-w-full text-sm">
                <thead>
                  <tr>
                    <th>{t('Student')}</th>
                    <th>{t('Current class')}</th>
                    <th>{t('Action')}</th>
                    <th>{t('Target class')}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredStudents.map((student) => {
                    const draft = drafts[student.id] || {
                      action: 'REMAIN' as PlacementAction,
                      toClassId: student.classId,
                    }
                    const promoteTargets = promoteTargetsFor(student.classId)
                    return (
                      <tr key={student.id}>
                        <td>
                          <div className="font-medium ui-text-primary">
                            {student.firstName} {student.lastName}
                          </div>
                          <div className="text-xs ui-text-secondary">
                            {student.admissionNumber || '—'}
                          </div>
                        </td>
                        <td>{student.class?.name || '—'}</td>
                        <td>
                          <select
                            className="rounded-[6px] border border-[#e0e6ed] bg-white px-2 py-1.5 text-sm"
                            value={draft.action}
                            onChange={(e) => setAction(student.id, e.target.value as PlacementAction)}
                          >
                            <option value="REMAIN">{t('Remain')}</option>
                            <option value="PROMOTE">{t('Promote')}</option>
                            <option value="GRADUATE">{t('Graduate')}</option>
                          </select>
                        </td>
                        <td>
                          {draft.action === 'GRADUATE' ? (
                            <span className="text-xs ui-text-secondary">—</span>
                          ) : draft.action === 'REMAIN' ? (
                            <span className="text-sm ui-text-secondary">
                              {student.class?.name || '—'}
                            </span>
                          ) : promoteTargets.length === 0 ? (
                            <span className="text-xs text-[#b07d00]">
                              {t('No other class available')}
                            </span>
                          ) : (
                            <select
                              className="min-w-[12rem] rounded-[6px] border border-[#e0e6ed] bg-white px-2 py-1.5 text-sm"
                              value={draft.toClassId}
                              onChange={(e) => setTargetClass(student.id, e.target.value)}
                            >
                              <option value="">{t('Select class')}</option>
                              {promoteTargets.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  )
}
