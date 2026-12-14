'use client'

import { Suspense, useCallback, useEffect, useMemo, useRef, useState, startTransition } from 'react'
import { DashboardLayout } from '@/components/layout/DashboardLayout'
import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Input, Select } from '@/components/ui/Form'
import { ActionMenu } from '@/components/admin/detail/ActionMenu'
import { useSession } from 'next-auth/react'
import { redirect, useRouter, useSearchParams } from 'next/navigation'
import { useToast } from '@/components/ui/Toast'
import { useConfirmDialog } from '@/lib/useConfirmDialog'
import enMessages from '@/messages/en.json'
import frMessages from '@/messages/fr.json'
import swMessages from '@/messages/sw.json'
import { useLocale } from '@/lib/locale-context'

const DEFAULT_USER_PASSWORD = 'default12345'

interface School {
  id: string
  name: string
}

interface UserItem {
  id: string
  email: string
  firstName: string
  lastName: string
  role: 'SCHOOL_ADMIN' | 'FINANCE' | 'FINANCE_MANAGER' | 'TEACHER' | 'PARENT' | 'SUPER_ADMIN' | 'DEPUTY_ADMIN'
  schoolId: string | null
  suspended: boolean
  suspensionReason: string | null
  createdAt: string
  school?: {
    id: string
    name: string
  } | null
}

function SuperAdminUsersPage() {
  const { data: session, status } = useSession()
  const { showToast } = useToast()
  const { confirm } = useConfirmDialog()
  const { locale } = useLocale()
  const router = useRouter()
  const searchParams = useSearchParams()
  const deepLinkUserId = useRef<string | null>(null)

  const [schools, setSchools] = useState<School[]>([])
  const [users, setUsers] = useState<UserItem[]>([])
  const [selectedSchool, setSelectedSchool] = useState('')
  const [selectedRole, setSelectedRole] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [loading, setLoading] = useState(true)

  const [showModal, setShowModal] = useState(false)
  const [editingUser, setEditingUser] = useState<UserItem | null>(null)
  const [saving, setSaving] = useState(false)

  const [suspendModalUser, setSuspendModalUser] = useState<UserItem | null>(null)
  const [suspendReason, setSuspendReason] = useState('')
  const [suspending, setSuspending] = useState(false)

  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    role: 'TEACHER',
    schoolId: '',
    password: '',
  })

  useEffect(() => {
    if (status === 'unauthenticated') {
      redirect('/login')
    }
    if (session?.user?.role !== 'SUPER_ADMIN') {
      redirect('/login')
    }
  }, [session, status])

  useEffect(() => {
    if (session?.user?.role === 'SUPER_ADMIN') {
      fetchSchools()
    }
  }, [session])

  const fetchSchools = async () => {
    try {
      const res = await fetch('/api/schools')
      if (res.ok) {
        const data = await res.json()
        setSchools(Array.isArray(data.schools) ? data.schools : [])
      }
    } catch (error) {
      console.error('Failed to fetch schools:', error)
    }
  }

  useEffect(() => {
    const handle = window.setTimeout(() => setDebouncedSearch(searchTerm.trim()), 300)
    return () => window.clearTimeout(handle)
  }, [searchTerm])

  const fetchUsers = useCallback(async () => {
    try {
      setLoading(true)
      const params = new URLSearchParams()
      if (selectedSchool) params.set('schoolId', selectedSchool)
      if (selectedRole) params.set('role', selectedRole)
      if (debouncedSearch) params.set('q', debouncedSearch)

      const res = await fetch(`/api/users?${params.toString()}`)
      if (!res.ok) {
        setUsers([])
        return
      }

      const data = await res.json()
      const list = Array.isArray(data.users) ? data.users : []
      // Searching looks across every user; the default list only shows staff accounts.
      const managed = list.filter((user: UserItem) =>
        debouncedSearch || selectedRole
          ? true
          : user.role === 'TEACHER' ||
            user.role === 'FINANCE' ||
            user.role === 'FINANCE_MANAGER' ||
            user.role === 'SCHOOL_ADMIN' ||
            user.role === 'DEPUTY_ADMIN'
      )
      setUsers(managed)
    } catch (error) {
      console.error('Failed to fetch users:', error)
      setUsers([])
    } finally {
      setLoading(false)
    }
  }, [selectedRole, selectedSchool, debouncedSearch])

  useEffect(() => {
    if (session?.user?.role === 'SUPER_ADMIN') {
      fetchUsers()
    }
  }, [fetchUsers, session?.user?.role])

  const resetForm = () => {
    setFormData({
      firstName: '',
      lastName: '',
      email: '',
      role: 'TEACHER',
      schoolId: selectedSchool || '',
      password: '',
    })
    setEditingUser(null)
  }

  const openCreateModal = () => {
    resetForm()
    setShowModal(true)
  }

  const openEditModal = (user: UserItem) => {
    setEditingUser(user)
    setFormData({
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      role: ['SCHOOL_ADMIN', 'DEPUTY_ADMIN', 'FINANCE', 'FINANCE_MANAGER', 'TEACHER'].includes(user.role)
        ? user.role
        : 'TEACHER',
      schoolId: user.schoolId || '',
      password: '',
    })
    setShowModal(true)
  }

  // Deep-link from school detail: /super-admin/users?userId=...
  useEffect(() => {
    if (session?.user?.role !== 'SUPER_ADMIN') return
    const userId = searchParams.get('userId')
    if (!userId) {
      deepLinkUserId.current = null
      return
    }
    if (deepLinkUserId.current === userId) return
    deepLinkUserId.current = userId

    let cancelled = false
    ;(async () => {
      try {
        const res = await fetch(`/api/users/${userId}`)
        if (!res.ok) {
          showToast('User not found', 'error')
          router.replace('/super-admin/users', { scroll: false })
          return
        }
        const data = await res.json()
        if (cancelled || !data.user) return

        const user = data.user as {
          id: string
          email: string
          firstName: string | null
          lastName: string | null
          role: UserItem['role']
          schoolId: string | null
          createdAt: string
        }

        if (user.schoolId) setSelectedSchool(user.schoolId)
        if (user.role === 'SCHOOL_ADMIN' || user.role === 'DEPUTY_ADMIN') {
          setSelectedRole(user.role)
        }

        openEditModal({
          id: user.id,
          email: user.email,
          firstName: user.firstName || '',
          lastName: user.lastName || '',
          role: user.role,
          schoolId: user.schoolId,
          suspended: false,
          suspensionReason: null,
          createdAt: user.createdAt,
        })
        router.replace('/super-admin/users', { scroll: false })
      } catch {
        showToast('Failed to load user', 'error')
        router.replace('/super-admin/users', { scroll: false })
      }
    })()

    return () => {
      cancelled = true
    }
  }, [session?.user?.role, searchParams, router, showToast])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!editingUser && !formData.schoolId) {
      showToast('Please select a school', 'warning')
      return
    }

    try {
      setSaving(true)

      if (editingUser) {
        const res = await fetch(`/api/users/${editingUser.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            firstName: formData.firstName,
            lastName: formData.lastName,
            email: formData.email,
            role: formData.role,
            ...(formData.password ? { password: formData.password } : {}),
          }),
        })

        if (!res.ok) {
          const data = await res.json()
          showToast(data.error || 'Failed to update user', 'error')
          return
        }

        showToast('User updated successfully', 'success')
      } else {
        const res = await fetch('/api/users', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            firstName: formData.firstName,
            lastName: formData.lastName,
            email: formData.email,
            role: formData.role,
            schoolId: formData.schoolId,
            // Server forces DEFAULT_USER_PASSWORD; password field is display-only on create
          }),
        })

        if (!res.ok) {
          const data = await res.json()
          showToast(data.error || 'Failed to create user', 'error')
          return
        }

        showToast('User created successfully', 'success')
      }

      setShowModal(false)
      resetForm()
      await fetchUsers()
    } catch (error) {
      console.error('Failed to save user:', error)
      showToast('Failed to save user', 'error')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (userId: string) => {
    const ok = await confirm({
      title: 'Delete user',
      description: 'Are you sure you want to permanently delete this user? This cannot be undone.',
      variant: 'danger',
      confirmLabel: 'Delete',
      cancelLabel: 'Cancel',
    })
    if (!ok) return

    try {
      const res = await fetch(`/api/users/${userId}`, { method: 'DELETE' })
      if (!res.ok) {
        const data = await res.json()
        showToast(data.error || 'Failed to delete user', 'error')
        return
      }

      showToast('User deleted successfully', 'success')
      startTransition(() => {
        setUsers((prev) => prev.filter((u) => u.id !== userId))
      })
    } catch (error) {
      console.error('Failed to delete user:', error)
      showToast('Failed to delete user', 'error')
    }
  }

  const handleResetPassword = async (user: UserItem) => {
    const ok = await confirm({
      title: 'Reset password',
      description: `Reset the password for ${user.firstName} ${user.lastName} (${user.email}) to the default password "${DEFAULT_USER_PASSWORD}"? They will be asked to change it at their next login.`,
      variant: 'danger',
      confirmLabel: 'Reset password',
      cancelLabel: 'Cancel',
    })
    if (!ok) return

    try {
      const res = await fetch(`/api/users/${user.id}/reset-password`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ useDefault: true }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        showToast(data.error || 'Failed to reset password', 'error')
        return
      }
      showToast(`Password reset to "${DEFAULT_USER_PASSWORD}". The user must change it at next login.`, 'success')
    } catch {
      showToast('Failed to reset password', 'error')
    }
  }

  const roleLabel = (role: UserItem['role']) => {
    switch (role) {
      case 'SCHOOL_ADMIN':
        return t('common.roles.school_admin')
      case 'DEPUTY_ADMIN':
        return 'Deputy Admin'
      case 'FINANCE':
        return t('common.roles.finance')
      case 'FINANCE_MANAGER':
        return 'Finance Manager'
      case 'PARENT':
        return 'Parent'
      case 'SUPER_ADMIN':
        return 'Platform Admin'
      default:
        return t('common.roles.teacher')
    }
  }

  const handleSuspend = async (user: UserItem) => {
    if (user.suspended) {
      // Unsuspend directly without modal
      setSuspending(true)
      try {
        const res = await fetch(`/api/users/${user.id}/suspend`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ suspended: false }),
        })
        if (!res.ok) {
          const data = await res.json()
          showToast(data.error || 'Failed to unsuspend user', 'error')
          return
        }
        showToast('User unsuspended successfully', 'success')
        await fetchUsers()
      } catch {
        showToast('Failed to unsuspend user', 'error')
      } finally {
        setSuspending(false)
      }
    } else {
      setSuspendReason('')
      setSuspendModalUser(user)
    }
  }

  const confirmSuspend = async () => {
    if (!suspendModalUser) return
    setSuspending(true)
    try {
      const res = await fetch(`/api/users/${suspendModalUser.id}/suspend`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ suspended: true, reason: suspendReason }),
      })
      if (!res.ok) {
        const data = await res.json()
        showToast(data.error || 'Failed to suspend user', 'error')
        return
      }
      showToast('User suspended successfully', 'success')
      setSuspendModalUser(null)
      await fetchUsers()
    } catch {
      showToast('Failed to suspend user', 'error')
    } finally {
      setSuspending(false)
    }
  }

  const schoolLookup = useMemo(() => {
    return new Map(schools.map((school) => [school.id, school.name]))
  }, [schools])

  const preferredLanguage = String(locale || session?.user?.preferredLanguage || 'en').toLowerCase()
  const t = useMemo(() => {
    const messages = preferredLanguage.startsWith('fr')
      ? frMessages
      : preferredLanguage.startsWith('sw')
        ? swMessages
        : enMessages
    return (key: string) => {
      const keys = key.split('.')
      let value: unknown = messages
      for (const k of keys) {
        value = typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[k] : undefined
      }
      return typeof value === 'string' ? value : key
    }
  }, [preferredLanguage])

  if (status === 'loading' || !session) {
    return <div>{t('common.loading')}</div>
  }

  const navItems = [
    { label: t('navigation.dashboard'), href: '/super-admin/dashboard', icon: '📊' },
    { label: t('navigation.schools'), href: '/super-admin/schools', icon: '🏢' },
    { label: t('navigation.users'), href: '/super-admin/users', icon: '👥' },
    { label: t('navigation.analytics'), href: '/super-admin/analytics', icon: '📈' },
    { label: 'Payments', href: '/super-admin/payments', icon: '💳' },
    { label: 'Settings', href: '/super-admin/settings', icon: '⚙️' },
  ]

  return (
    <DashboardLayout
      user={{
        name: `${session.user.firstName || ''} ${session.user.lastName || ''}`.trim() || t('roles.super_admin'),
        role: t('roles.super_admin'),
        email: session.user.email,
      }}
      navItems={navItems}
    >
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">{t('school.schools.title')}</h1>
            <p className="text-gray-600 mt-2">{t('school.schools.subtitle')}</p>
          </div>
          <Button onClick={openCreateModal}>{t('generic.add')}</Button>
        </div>

        <Card className="p-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-800 mb-2">Search</label>
              <Input
                type="search"
                autoComplete="off"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Name, email or school…"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-800 mb-2">{t('school.schools.title')}</label>
              <Select value={selectedSchool} onChange={(e) => setSelectedSchool(e.target.value)}>
                <option value="">{t('school.schools.title')}</option>
                {schools.map((school) => (
                  <option key={school.id} value={school.id}>
                    {school.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-800 mb-2">{t('common.rolesLabel')}</label>
              <Select value={selectedRole} onChange={(e) => setSelectedRole(e.target.value)}>
                <option value="">{t('teachers.management.title')}</option>
                <option value="SCHOOL_ADMIN">{t('common.roles.school_admin')}</option>
                <option value="DEPUTY_ADMIN">Deputy Admin</option>
                <option value="FINANCE">{t('common.roles.finance')}</option>
                <option value="FINANCE_MANAGER">Finance Manager</option>
                <option value="TEACHER">{t('common.roles.teacher')}</option>
                <option value="PARENT">Parent</option>
              </Select>
            </div>
          </div>
        </Card>

        <Card className="p-0 overflow-hidden">
          {loading ? (
            <div className="p-6">{t('common.loading')}</div>
          ) : users.length === 0 ? (
            <div className="p-6 text-center text-gray-600">{t('generic.noResults')}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase">{t('generic.view')}</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase">Email</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase">{t('common.rolesLabel')}</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase">{t('school.schools.title')}</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase">Status</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase">{t('classes.management.createdColumn')}</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {users.map((user) => (
                    <tr key={user.id} className={`bg-gray-100 hover:bg-gray-200 ${user.suspended ? 'bg-red-50' : ''}`}>
                      <td className="px-4 py-3 text-sm text-gray-900">
                        {user.firstName} {user.lastName}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-800">{user.email}</td>
                      <td className="px-4 py-3 text-sm text-gray-800">
                        {roleLabel(user.role)}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-800">
                        {user.school?.name || (user.schoolId ? schoolLookup.get(user.schoolId) : '—') || '—'}
                      </td>
                      <td className="px-4 py-3 text-sm">
                        {user.suspended ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-red-100 text-red-800">
                            Suspended
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-green-100 text-green-800">
                            Active
                          </span>
                        )}
                        {user.suspended && user.suspensionReason && (
                          <p className="text-xs text-gray-500 mt-1 max-w-35 truncate" title={user.suspensionReason}>
                            {user.suspensionReason}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700">
                        {new Date(user.createdAt).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 text-sm">
                        <ActionMenu
                          label="User actions"
                          items={[
                            { id: 'edit', label: t('generic.edit'), onClick: () => openEditModal(user) },
                            { id: 'reset', label: 'Reset password', onClick: () => void handleResetPassword(user) },
                            {
                              id: 'suspend',
                              label: user.suspended ? 'Unsuspend' : 'Suspend',
                              disabled: suspending,
                              onClick: () => void handleSuspend(user),
                            },
                            {
                              id: 'delete',
                              label: t('generic.delete'),
                              tone: 'danger',
                              separatorBefore: true,
                              onClick: () => void handleDelete(user.id),
                            },
                          ]}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {showModal && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <Card className="w-full max-w-2xl p-6 max-h-[90vh] overflow-y-auto">
              <h2 className="text-2xl font-bold mb-4">{editingUser ? t('generic.edit') : t('generic.add')} {t('teachers.management.title')}</h2>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <Input
                    label={t('teachers.management.firstName')}
                    value={formData.firstName}
                    onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
                    required
                  />
                  <Input
                    label={t('teachers.management.lastName')}
                    value={formData.lastName}
                    onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
                    required
                  />
                </div>

                <Input
                  label={t('teachers.management.email')}
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  required
                />

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <Select
                    label={t('common.rolesLabel')}
                    value={formData.role}
                    onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                    required
                  >
                    <option value="SCHOOL_ADMIN">{t('common.roles.school_admin')}</option>
                    <option value="DEPUTY_ADMIN">Deputy Admin</option>
                    <option value="FINANCE">{t('common.roles.finance')}</option>
                    <option value="FINANCE_MANAGER">Finance Manager</option>
                    <option value="TEACHER">{t('common.roles.teacher')}</option>
                  </Select>

                  <Select
                    label={t('school.schools.title')}
                    value={formData.schoolId}
                    onChange={(e) => setFormData({ ...formData, schoolId: e.target.value })}
                    required
                    disabled={!!editingUser}
                  >
                    <option value="">{t('school.schools.title')}</option>
                    {schools.map((school) => (
                      <option key={school.id} value={school.id}>
                        {school.name}
                      </option>
                    ))}
                  </Select>
                </div>

                {editingUser ? (
                  <Input
                    label={`${t('teachers.management.password')} (${t('generic.optional')})`}
                    type="password"
                    value={formData.password}
                    onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                    placeholder={t('teachers.management.placeholderPassword')}
                  />
                ) : (
                  <>
                    <Input
                      label={t('teachers.management.password')}
                      type="text"
                      value={DEFAULT_USER_PASSWORD}
                      readOnly
                      disabled
                      autoComplete="off"
                    />
                    <p className="text-xs ui-text-secondary">
                      Default password — the user must change it on first login.
                    </p>
                  </>
                )}

                <div className="flex gap-2 justify-end pt-2">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      setShowModal(false)
                      resetForm()
                    }}
                    disabled={saving}
                  >
                    {t('generic.cancel')}
                  </Button>
                  <Button type="submit" disabled={saving}>
                    {saving ? t('common.loading') : editingUser ? t('generic.update') : t('generic.create')}
                  </Button>
                </div>
              </form>
            </Card>
          </div>
        )}

        {suspendModalUser && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <Card className="w-full max-w-md p-6">
              <h2 className="text-xl font-bold text-gray-900 mb-2">Suspend User</h2>
              <p className="text-gray-600 mb-4">
                Suspend <strong>{suspendModalUser.firstName} {suspendModalUser.lastName}</strong>? They will not be able to log in until unsuspended.
              </p>
              <div className="mb-4">
                <label className="block text-sm font-medium text-gray-700 mb-1">Reason (optional)</label>
                <input
                  type="text"
                  className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="e.g. Policy violation, temporary leave..."
                  value={suspendReason}
                  onChange={(e) => setSuspendReason(e.target.value)}
                />
              </div>
              <div className="flex gap-2 justify-end">
                <Button
                  variant="secondary"
                  onClick={() => setSuspendModalUser(null)}
                  disabled={suspending}
                >
                  Cancel
                </Button>
                <Button
                  variant="danger"
                  onClick={confirmSuspend}
                  disabled={suspending}
                >
                  {suspending ? 'Suspending...' : 'Suspend User'}
                </Button>
              </div>
            </Card>
          </div>
        )}
      </div>
    </DashboardLayout>
  )
}

export default function SuperAdminUsersPageWrapper() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <SuperAdminUsersPage />
    </Suspense>
  )
}
