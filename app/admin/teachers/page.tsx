'use client'

import { useState, useEffect, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Download, Upload, UserPlus } from 'lucide-react'
import { DashboardLayout } from '@/components/layout/DashboardLayout'
import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Form'
import { useSession } from 'next-auth/react'
import { redirect } from 'next/navigation'
import { useToast } from '@/components/ui/Toast'
import { ADMIN_NAV_ITEMS } from '@/lib/admin-nav'
import { useAdminUi } from '@/lib/use-admin-ui'
import { useConfirmDialog } from '@/lib/useConfirmDialog'
import { usePromptDialog } from '@/lib/usePromptDialog'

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

interface Teacher {
  id: string
  firstName: string
  lastName: string
  email: string
  username?: string | null
  title?: string
  phone?: string
  createdAt: string
  availability: 'Available' | 'Away'
}

function isSystemEmail(email: string) {
  return email.toLowerCase().endsWith('@system.local')
}

export default function TeachersPage() {
  const { data: session, status } = useSession()
  const { showToast } = useToast()
  const { confirm } = useConfirmDialog()
  const { prompt } = usePromptDialog()
  const { tAdmin, tCommon } = useAdminUi()
  const [teachers, setTeachers] = useState<Teacher[]>([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [showBulkModal, setShowBulkModal] = useState(false)
  const [bulkUploadLoading, setBulkUploadLoading] = useState(false)
  const [bulkUploadErrors, setBulkUploadErrors] = useState<Array<{ row: number; error: string }>>([])
  const [openActionMenuId, setOpenActionMenuId] = useState<string | null>(null)
  const [menuPosition, setMenuPosition] = useState<{
    top: number
    left: number
    ready: boolean
    buttonRect: { top: number; bottom: number; left: number; right: number }
  } | null>(null)
  const [menuPortalReady, setMenuPortalReady] = useState(false)
  const menuContainerRef = useRef<HTMLDivElement | null>(null)
  const menuTriggerRef = useRef<HTMLButtonElement | null>(null)
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Available' | 'Away'>('ALL')
  const [searchQuery, setSearchQuery] = useState('')
  const [formData, setFormData] = useState({
    title: '',
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    password: '',
  })

  const closeActionMenu = () => {
    setOpenActionMenuId(null)
    setMenuPosition(null)
  }

  useEffect(() => {
    if (status === 'unauthenticated') {
      redirect('/login')
    }
    if (session?.user?.role !== 'SCHOOL_ADMIN' && session?.user?.role !== 'DEPUTY_ADMIN') {
      redirect('/login')
    }
  }, [session, status])

  useEffect(() => {
    if (session) {
      fetchTeachers()
    }
  }, [session])

  useEffect(() => {
    setMenuPortalReady(true)
  }, [])

  useLayoutEffect(() => {
    if (!menuPosition || !menuContainerRef.current) return

    const menu = menuContainerRef.current
    const buttonRect = new DOMRect(
      menuPosition.buttonRect.left,
      menuPosition.buttonRect.top,
      menuPosition.buttonRect.right - menuPosition.buttonRect.left,
      menuPosition.buttonRect.bottom - menuPosition.buttonRect.top
    )
    const next = placeFixedMenu(buttonRect, menu.offsetWidth, menu.offsetHeight)
    if (
      !menuPosition.ready ||
      next.top !== menuPosition.top ||
      next.left !== menuPosition.left
    ) {
      setMenuPosition((prev) => (prev ? { ...prev, ...next, ready: true } : prev))
    }
  }, [menuPosition])

  useEffect(() => {
    const handleDocumentClick = (event: MouseEvent) => {
      const target = event.target as Node
      if (menuContainerRef.current?.contains(target) || menuTriggerRef.current?.contains(target)) {
        return
      }
      closeActionMenu()
    }

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeActionMenu()
    }

    document.addEventListener('mousedown', handleDocumentClick)
    document.addEventListener('keydown', handleEscape)
    window.addEventListener('scroll', closeActionMenu, true)
    window.addEventListener('resize', closeActionMenu)
    return () => {
      document.removeEventListener('mousedown', handleDocumentClick)
      document.removeEventListener('keydown', handleEscape)
      window.removeEventListener('scroll', closeActionMenu, true)
      window.removeEventListener('resize', closeActionMenu)
    }
  }, [])

  const fetchTeachers = async () => {
    try {
      const today = new Date().toISOString().slice(0, 10)
      const [teachersResponse, offDaysResponse] = await Promise.all([
        fetch('/api/users?role=TEACHER'),
        fetch(`/api/teacher-off-days?activeOn=${encodeURIComponent(today)}`),
      ])

      if (!teachersResponse.ok) {
        setTeachers([])
        return
      }

      const teachersPayload = await teachersResponse.json()
      const users = Array.isArray(teachersPayload.users) ? teachersPayload.users : []

      const offDaySet = new Set<string>()
      if (offDaysResponse.ok) {
        const offDaysPayload = await offDaysResponse.json()
        const offDays = Array.isArray(offDaysPayload.offDays) ? offDaysPayload.offDays : []
        offDays.forEach((row: { teacherId?: string }) => {
          if (row.teacherId) offDaySet.add(row.teacherId)
        })
      }

      const rows: Teacher[] = users
        .map((teacher: Omit<Teacher, 'availability'>) => ({
          ...teacher,
          availability: offDaySet.has(teacher.id) ? 'Away' : 'Available',
        }))
        .sort((a: Teacher, b: Teacher) => {
          if (a.availability !== b.availability) {
            return a.availability === 'Away' ? -1 : 1
          }
          return `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`)
        })

      setTeachers(rows)
    } catch (error) {
      console.error('Failed to fetch teachers:', error)
      setTeachers([])
    } finally {
      setLoading(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...formData, role: 'TEACHER' }),
      })

      if (res.ok) {
        const data = await res.json()
        await fetchTeachers()
        setShowModal(false)
        resetForm()
        const loginId = data.loginUsername || data.user?.username || data.user?.email
        const tempPassword = data.temporaryPassword
        if (loginId) {
          const passwordHint = tempPassword
            ? tAdmin(
                'teacherCreatedWithDefaultPassword',
                'Login: {login} · Temporary password: {password}'
              )
                .replace('{login}', String(loginId))
                .replace('{password}', String(tempPassword))
            : tAdmin('teacherCreatedWithLogin', 'Teacher created. Login username: {login}').replace(
                '{login}',
                String(loginId)
              )
          showToast(passwordHint, 'success')
        } else {
          showToast(tAdmin('teacherCreated', 'Teacher created successfully!'), 'success')
        }
      } else {
        const error = await res.json()
        const apiError =
          Array.isArray(error.error) && error.error[0]?.message
            ? String(error.error[0].message)
            : typeof error.error === 'string'
              ? error.error
              : tAdmin('failedSaveTeacher', 'Failed to save teacher')
        showToast(apiError, 'error')
      }
    } catch (error) {
      console.error('Failed to save teacher:', error)
      showToast(tAdmin('failedSaveTeacher', 'Failed to save teacher'), 'error')
    }
  }

  const handleBulkUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setBulkUploadLoading(true)
    setBulkUploadErrors([])

    try {
      const formDataToSend = new FormData()
      formDataToSend.append('file', file)

      const res = await fetch('/api/teachers/bulk-upload', {
        method: 'POST',
        body: formDataToSend,
      })

      const data = await res.json()

      if (res.ok) {
        await fetchTeachers()
        setShowBulkModal(false)
        showToast(
          tAdmin('bulkCreatedTeachers', 'Successfully created {n} teacher(s)!').replace('{n}', String(data.created)),
          'success'
        )
      } else {
        if (data.errors && data.errors.length > 0) {
          setBulkUploadErrors(data.errors)
          showToast(
            tAdmin('bulkFailedTeachers', 'Failed to create {n} row(s). See errors below.').replace('{n}', String(data.failed)),
            'error'
          )
        } else {
          showToast(data.error || tAdmin('failedUploadTeachers', 'Failed to upload teachers'), 'error')
        }
      }
    } catch (error) {
      console.error('Failed to upload teachers:', error)
      showToast(tAdmin('failedUploadTeachers', 'Failed to upload teachers'), 'error')
    } finally {
      setBulkUploadLoading(false)
    }
  }

  const handleDelete = async (id: string) => {
    const ok = await confirm({
      title: tAdmin('deleteTeacher', 'Delete teacher'),
      description: tAdmin('confirmDeleteTeacher', 'Are you sure you want to delete this teacher?'),
      variant: 'danger',
      confirmLabel: tCommon('delete', 'Delete'),
      cancelLabel: tCommon('cancel', 'Cancel'),
    })
    if (!ok) return

    try {
      const res = await fetch(`/api/users/${id}`, { method: 'DELETE' })
      if (res.ok) {
        await fetchTeachers()
        showToast(tAdmin('teacherDeleted', 'Teacher deleted successfully!'), 'success')
      }
    } catch (error) {
      console.error('Failed to delete teacher:', error)
      showToast(tAdmin('failedDeleteTeacher', 'Failed to delete teacher'), 'error')
    }
  }

  const handleResetPassword = async (teacher: Teacher) => {
    const newPassword = await prompt({
      title: tAdmin('resetPassword', 'Reset Password'),
      description: `${teacher.firstName} ${teacher.lastName}`,
      label: tAdmin('temporaryPassword', 'Temporary password'),
      placeholder: tAdmin('passwordMin6', 'Password must be at least 6 characters'),
      inputType: 'password',
      minLength: 6,
      confirmLabel: tAdmin('resetPassword', 'Reset Password'),
    })
    if (!newPassword) return

    try {
      const res = await fetch(`/api/users/${teacher.id}/reset-password`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newPassword }),
      })

      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        showToast(data.error || tAdmin('failedResetPassword', 'Failed to reset password'), 'error')
        return
      }

      showToast(tAdmin('passwordResetTeacher', 'Password reset. Teacher must change it on first login.'), 'success')
    } catch (error) {
      console.error('Failed to reset teacher password:', error)
      showToast(tAdmin('failedResetPassword', 'Failed to reset password'), 'error')
    }
  }

  const resetForm = () => {
    setFormData({
      title: '',
      firstName: '',
      lastName: '',
      email: '',
      phone: '',
      password: '',
    })
  }

  const downloadTemplate = async () => {
    try {
      const res = await fetch('/api/teachers/bulk-upload/template')
      if (res.ok) {
        const blob = await res.blob()
        const url = window.URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = 'teachers-bulk-upload-template.xlsx'
        document.body.appendChild(a)
        a.click()
        window.URL.revokeObjectURL(url)
        document.body.removeChild(a)
      }
    } catch (error) {
      console.error('Failed to download template:', error)
      showToast(tAdmin('failedDownloadTemplate', 'Failed to download template'), 'error')
    }
  }

  if (status === 'loading' || !session) {
    return <div>{tCommon('loading', 'Loading...')}</div>
  }

  const navItems = ADMIN_NAV_ITEMS

  const statusFilteredTeachers =
    statusFilter === 'ALL'
      ? teachers
      : teachers.filter((teacher) => teacher.availability === statusFilter)

  const normalizedSearch = searchQuery.trim().toLowerCase()
  const filteredTeachers =
    normalizedSearch.length === 0
      ? statusFilteredTeachers
      : statusFilteredTeachers.filter((teacher) => {
          const fullName = `${teacher.title ? `${teacher.title} ` : ''}${teacher.firstName} ${teacher.lastName}`.toLowerCase()
          const email = teacher.email.toLowerCase()
          const username = (teacher.username || '').toLowerCase()
          const phone = (teacher.phone || '').toLowerCase()
          return (
            fullName.includes(normalizedSearch) ||
            email.includes(normalizedSearch) ||
            username.includes(normalizedSearch) ||
            phone.includes(normalizedSearch)
          )
        })

  const teacherTotals = {
    total: teachers.length,
    available: teachers.filter((teacher) => teacher.availability === 'Available').length,
    away: teachers.filter((teacher) => teacher.availability === 'Away').length,
  }

  const availabilityLabel = (availability: Teacher['availability']) =>
    availability === 'Away' ? tAdmin('away', 'Away') : tAdmin('available', 'Available')

  return (
    <DashboardLayout
      user={{
        name: `${session.user.firstName || ''} ${session.user.lastName || ''}`.trim() || 'Admin',
        role: session?.user?.role === 'DEPUTY_ADMIN' ? 'Deputy Admin' : 'School Admin',
        email: session.user.email,
      }}
      navItems={navItems}
    >
      <div className="space-y-6">
        <div className="rounded-2xl border border-slate-700/60 bg-slate-900 p-5 shadow-lg shadow-black/20 md:p-6">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="mb-2 text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-slate-500">{tAdmin('schoolPulse', 'School Pulse')}</p>
              <h1 className="text-3xl font-bold ui-text-primary">{tAdmin('teachersManagement', 'Teachers Management')}</h1>
              <p className="mt-2 text-sm text-slate-400">{tAdmin('manageTeachers', 'Manage all teachers in your school')}</p>
            </div>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                className="inline-flex items-center gap-1.5"
                onClick={() => {
                  setShowBulkModal(true)
                  setBulkUploadErrors([])
                }}
              >
                <Upload className="h-4 w-4" />
                {tAdmin('bulkUpload', 'Bulk Upload')}
              </Button>
              <Button
                className="inline-flex items-center gap-1.5"
                onClick={() => {
                  resetForm()
                  setShowModal(true)
                }}
              >
                <UserPlus className="h-4 w-4" />
                {tAdmin('addTeacher', 'Add Teacher')}
              </Button>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-full border border-slate-700 bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-200">
              {tAdmin('total', 'Total:')} {teacherTotals.total}
            </span>
            <span className="inline-flex items-center rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
              {tAdmin('availableColon', 'Available:')} {teacherTotals.available}
            </span>
            <span className="inline-flex items-center rounded-full border border-rose-400/30 bg-rose-500/10 px-3 py-1 text-xs font-semibold text-rose-300">
              {tAdmin('awayColon', 'Away:')} {teacherTotals.away}
            </span>
          </div>
        </div>

        {!loading ? (
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm ui-text-secondary">
              {tAdmin('teachersCount', '{n} teacher(s)').replace('{n}', String(filteredTeachers.length))}
            </p>
            <div className="flex items-center gap-2">
              <label htmlFor="teachers-status-filter" className="text-sm ui-text-secondary">{tAdmin('filter', 'Filter')}</label>
              <select
                id="teachers-status-filter"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'Available' | 'Away')}
                className="ui-select h-8 min-w-36"
              >
                <option value="ALL">{tAdmin('all', 'All')}</option>
                <option value="Available">{tAdmin('available', 'Available')}</option>
                <option value="Away">{tAdmin('away', 'Away')}</option>
              </select>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={tAdmin('searchTeacher', 'Search teacher...')}
                className="ui-input h-8 w-56"
              />
            </div>
          </div>
        ) : null}

        {loading ? (
          <div className="min-h-[52vh] flex items-center justify-center">
            <div className="w-full space-y-3">
              <div className="flex items-center justify-center gap-2">
                <div className="h-2 w-2 rounded-full bg-(--accent) animate-pulse" />
                <p className="text-sm ui-text-secondary">{tAdmin('loadingTeachers', 'Loading teachers...')}</p>
              </div>
              <div className="overflow-x-auto rounded-xl border border-(--border-subtle) bg-(--surface)">
                <table className="ui-table min-w-full">
                  <thead>
                    <tr>
                      <th>{tAdmin('teacher', 'Teacher:').replace(/:$/, '')}</th>
                      <th>{tAdmin('login', 'Login')}</th>
                      <th>{tAdmin('email', 'Email')}</th>
                      <th>{tAdmin('phone', 'Phone')}</th>
                      <th>{tAdmin('status', 'Status')}</th>
                      <th>{tAdmin('joined', '📅 Joined:').replace(/^📅\s*/, '').replace(/:$/, '')}</th>
                      <th>{tAdmin('actions', 'Actions')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Array.from({ length: 6 }).map((_, index) => (
                      <tr key={`teacher-loading-${index}`}>
                        <td><div className="h-3.5 w-40 rounded bg-(--surface-soft) animate-pulse" /></td>
                        <td><div className="h-3.5 w-28 rounded bg-(--surface-soft) animate-pulse" /></td>
                        <td><div className="h-3.5 w-52 rounded bg-(--surface-soft) animate-pulse" /></td>
                        <td><div className="h-3.5 w-28 rounded bg-(--surface-soft) animate-pulse" /></td>
                        <td><div className="h-5 w-16 rounded-full bg-(--surface-soft) animate-pulse" /></td>
                        <td><div className="h-3.5 w-24 rounded bg-(--surface-soft) animate-pulse" /></td>
                        <td><div className="h-8 w-8 rounded-lg bg-(--surface-soft) animate-pulse" /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : filteredTeachers.length > 0 ? (
          <div className="rounded-xl border border-(--border-subtle) bg-(--surface) teachers-no-hover" onClick={closeActionMenu}>
            <div className="overflow-x-auto">
            <table className="ui-table min-w-full">
              <thead>
                <tr>
                  <th>{tAdmin('teacher', 'Teacher:').replace(/:$/, '')}</th>
                  <th>{tAdmin('login', 'Login')}</th>
                  <th>{tAdmin('email', 'Email')}</th>
                  <th>{tAdmin('phone', 'Phone')}</th>
                  <th>{tAdmin('status', 'Status')}</th>
                  <th>{tAdmin('joined', '📅 Joined:').replace(/^📅\s*/, '').replace(/:$/, '')}</th>
                  <th>{tAdmin('actions', 'Actions')}</th>
                </tr>
              </thead>
              <tbody>
                {filteredTeachers.map((teacher) => (
                  <tr key={teacher.id}>
                    <td>
                      <a href={`/admin/teachers/${teacher.id}`} className="font-medium ui-text-primary no-hover-link">
                        {teacher.title ? `${teacher.title} ` : ''}{teacher.firstName} {teacher.lastName}
                      </a>
                    </td>
                    <td className="font-semibold">
                      {teacher.username || (isSystemEmail(teacher.email) ? tAdmin('na', 'N/A') : teacher.email)}
                    </td>
                    <td>{isSystemEmail(teacher.email) ? tAdmin('na', 'N/A') : teacher.email}</td>
                    <td>{teacher.phone || tAdmin('na', 'N/A')}</td>
                    <td>
                      <span
                        className={`inline-flex rounded-full px-2 py-1 text-[0.6875rem] font-semibold ${
                          teacher.availability === 'Away'
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-emerald-100 text-emerald-700'
                        }`}
                      >
                        {availabilityLabel(teacher.availability)}
                      </span>
                    </td>
                    <td>{new Date(teacher.createdAt).toLocaleDateString()}</td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        ref={openActionMenuId === teacher.id ? menuTriggerRef : undefined}
                        aria-label={tAdmin('teacherActions', 'Teacher actions')}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-(--border-subtle) bg-(--surface-soft) text-base leading-none ui-text-secondary hover:ui-text-primary"
                        onClick={(e) => {
                          e.stopPropagation()
                          if (openActionMenuId === teacher.id) {
                            closeActionMenu()
                          } else {
                            const rect = e.currentTarget.getBoundingClientRect()
                            const provisional = placeFixedMenu(rect, 176, 96)
                            setMenuPosition({
                              top: provisional.top,
                              left: provisional.left,
                              ready: false,
                              buttonRect: {
                                top: rect.top,
                                bottom: rect.bottom,
                                left: rect.left,
                                right: rect.right,
                              },
                            })
                            setOpenActionMenuId(teacher.id)
                          }
                        }}
                      >
                        ⋯
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        ) : (
          <Card className="p-6">
            <p className="text-center text-gray-500">{tAdmin('noTeachersMatchFilter', 'No teachers match this filter.')}</p>
          </Card>
        )}

        <style jsx global>{`
          .teachers-no-hover .ui-table tbody tr:hover {
            background: inherit !important;
          }

          .teachers-no-hover .ui-table tbody tr:hover td {
            color: inherit !important;
          }

          .teachers-no-hover .no-hover-link:hover {
            text-decoration: none !important;
            color: inherit !important;
          }
        `}</style>

        {(() => {
          const activeTeacher =
            openActionMenuId && menuPosition && menuPortalReady
              ? teachers.find((t) => t.id === openActionMenuId)
              : null
          if (!activeTeacher || !menuPosition) return null
          return createPortal(
            <div
              ref={menuContainerRef}
              className="fixed z-200 min-w-44 rounded-[10px] border border-(--border-subtle) bg-(--surface) p-1.5 shadow-(--shadow-soft)"
              style={{
                top: menuPosition.top,
                left: menuPosition.left,
                visibility: menuPosition.ready ? 'visible' : 'hidden',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                className="flex w-full items-center rounded-md px-3 py-2 text-left text-sm ui-text-secondary hover:bg-(--surface-soft) hover:ui-text-primary"
                onClick={() => {
                  closeActionMenu()
                  handleResetPassword(activeTeacher)
                }}
              >
                {tAdmin('resetPassword', 'Reset Password')}
              </button>
              <button
                type="button"
                className="flex w-full items-center rounded-md px-3 py-2 text-left text-sm text-rose-600 hover:bg-rose-50"
                onClick={() => {
                  closeActionMenu()
                  handleDelete(activeTeacher.id)
                }}
              >
                {tAdmin('delete', 'Delete')}
              </button>
            </div>,
            document.body
          )
        })()}

        {showModal && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <Card className="w-full max-w-md p-6">
              <h2 className="text-2xl font-bold mb-4">{tAdmin('addTeacher', 'Add Teacher')}</h2>
              <form onSubmit={handleSubmit} className="space-y-4">
                <Input
                  label={tAdmin('title', 'Title')}
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  placeholder={tAdmin('egTitle', 'e.g., Mr., Mrs., Dr.')}
                  required
                />
                <Input
                  label={tAdmin('firstName', 'First Name')}
                  value={formData.firstName}
                  onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
                  required
                />
                <Input
                  label={tAdmin('lastName', 'Last Name')}
                  value={formData.lastName}
                  onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
                  required
                />
                <Input
                  label={tAdmin('emailOptional', 'Email (optional)')}
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  placeholder={tAdmin('emailOptionalPlaceholder', 'Leave blank if they have no email')}
                />
                <Input
                  label={tAdmin('phone', 'Phone')}
                  type="tel"
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  placeholder={tAdmin('phonePlaceholder', '+1234567890')}
                />
                <p className="text-xs ui-text-secondary -mt-1">
                  {tAdmin(
                    'teacherLoginHint',
                    'If email is blank, they log in with phone (or first.last). Default password: default12345'
                  )}
                </p>
                <Input
                  label={tAdmin('password', 'Password')}
                  type="password"
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  placeholder={tAdmin('passwordDefaultHint', 'Leave blank to use default: default12345')}
                />
                <div className="flex gap-2 justify-end">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      setShowModal(false)
                      resetForm()
                    }}
                  >
                    {tAdmin('cancel', 'Cancel')}
                  </Button>
                  <Button type="submit">{tAdmin('create', 'Create')}</Button>
                </div>
              </form>
            </Card>
          </div>
        )}

        {showBulkModal && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
            <Card className="w-full max-w-2xl p-6 max-h-[90vh] overflow-y-auto">
              <h2 className="text-2xl font-bold mb-4">{tAdmin('bulkUploadTeachers', 'Bulk Upload Teachers')}</h2>
              
              <div className="space-y-4">
                <div>
                  <Button
                    variant="secondary"
                    onClick={downloadTemplate}
                    className="mb-4 inline-flex items-center gap-1.5"
                  >
                    <Download className="h-4 w-4" />
                    {tAdmin('downloadTemplate', 'Download Template')}
                  </Button>
                  <p className="text-sm text-gray-600 mb-4">
                    {tAdmin('teachersTemplateHelp', 'Download the Excel template, fill it with teacher details, then upload it here.')}
                  </p>
                </div>

                <div className="border-2 border-dashed border-gray-300 rounded-lg p-8 text-center">
                  <input
                    type="file"
                    accept=".xlsx,.xls"
                    onChange={handleBulkUpload}
                    disabled={bulkUploadLoading}
                    className="hidden"
                    id="bulk-file-input"
                  />
                  <label htmlFor="bulk-file-input" className="cursor-pointer">
                    <div className="text-4xl mb-2">📁</div>
                    <p className="text-gray-700 font-medium">
                      {bulkUploadLoading
                        ? tAdmin('uploading', 'Uploading...')
                        : tAdmin('clickUploadOrDrag', 'Click to upload or drag and drop')}
                    </p>
                    <p className="text-sm text-gray-500">{tAdmin('excelMax5mb', 'Excel files (.xlsx, .xls) - Max 5MB')}</p>
                  </label>
                </div>

                {bulkUploadErrors.length > 0 && (
                  <div className="bg-red-50 border border-red-200 rounded-lg p-4">
                    <h3 className="font-semibold text-red-900 mb-2">{tAdmin('uploadErrors', 'Upload Errors')}</h3>
                    <div className="max-h-64 overflow-y-auto space-y-1">
                      {bulkUploadErrors.map((err, idx) => (
                        <p key={idx} className="text-sm text-red-700">
                          <strong>{tAdmin('row', 'Row')} {err.row}:</strong> {err.error}
                        </p>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex gap-2 justify-end">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      setShowBulkModal(false)
                      setBulkUploadErrors([])
                    }}
                  >
                    {tAdmin('close', 'Close')}
                  </Button>
                </div>
              </div>
            </Card>
          </div>
        )}
      </div>
    </DashboardLayout>
  )
}
