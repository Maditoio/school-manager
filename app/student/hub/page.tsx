'use client'

import { useState, useEffect, useCallback } from 'react'
import { useSession } from 'next-auth/react'
import { redirect, useRouter } from 'next/navigation'
import { DashboardLayout } from '@/components/layout/DashboardLayout'
import { Button } from '@/components/ui/Button'
import { MaterialIcon } from '@/components/ui/MaterialIcon'
import { STUDENT_NAV_ITEMS } from '@/lib/admin-nav'
import { useStudentUi } from '@/lib/use-student-ui'
import { useAlert } from '@/lib/useAlertDialog'

interface BrowseCourse {
  id: string
  title: string
  description: string | null
  thumbnailUrl: string | null
  price: number
  totalDuration: number
  allSchools: boolean
  school: { id: string; name: string }
  teacher: { firstName: string | null; lastName: string | null }
  lessons: Array<{ id: string; isFreePreview: boolean; duration: number }>
  _count: { enrollments: number; ratings: number }
  ratings: Array<{ rating: number }>
}

function avgRating(ratings: Array<{ rating: number }>) {
  if (!ratings.length) return null
  return (ratings.reduce((s, r) => s + r.rating, 0) / ratings.length).toFixed(1)
}

function formatDuration(seconds: number) {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  if (h > 0) return `${h}h ${m}m`
  return `${m}m`
}

function formatUSD(amount: number): string {
  return `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export default function StudentHubPage() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const { tStudent } = useStudentUi()
  const { showAlert } = useAlert()

  const [courses, setCourses] = useState<BrowseCourse[]>([])
  const [loading, setLoading] = useState(true)
  const [enrolling, setEnrolling] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [featureEnabled, setFeatureEnabled] = useState(true)
  const [featureMessage, setFeatureMessage] = useState(
    'Video courses are currently unavailable for your school.'
  )

  useEffect(() => {
    if (status === 'unauthenticated') redirect('/login')
    if (status === 'authenticated' && session?.user?.role !== 'STUDENT') redirect('/login')
  }, [session, status])

  const fetchCourses = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/courses')
      const data = await res.json()
      setCourses(data.courses ?? [])
      setFeatureEnabled(data.featureEnabled !== false)
      if (typeof data.message === 'string' && data.message.trim()) {
        setFeatureMessage(data.message)
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (status === 'authenticated') fetchCourses()
  }, [status, fetchCourses])

  async function handleEnroll(courseId: string, price: number) {
    setEnrolling(courseId)
    try {
      if (price > 0) {
        const res = await fetch(`/api/courses/${courseId}/checkout`, { method: 'POST' })
        const data = await res.json()
        if (!res.ok) {
          const errorMsg = data?.error || 'Failed to create payment session'
          await showAlert({ title: 'Payment Error', message: errorMsg, variant: 'error' })
          console.error(errorMsg)
          return
        }
        if (data.url) {
          window.location.href = data.url
          return
        }

        await showAlert({
          title: 'Payment Error',
          message: 'Unable to start Stripe checkout. Please try again.',
          variant: 'error',
        })
        return
      }

      const res = await fetch(`/api/courses/${courseId}/enroll`, { method: 'POST' })
      if (res.ok) router.push(`/student/hub/course/${courseId}`)
      else await showAlert({ title: 'Error', message: 'Failed to enroll in course', variant: 'error' })
    } finally {
      setEnrolling(null)
    }
  }

  const filtered = courses.filter(c =>
    !search ||
    c.title.toLowerCase().includes(search.toLowerCase()) ||
    c.description?.toLowerCase().includes(search.toLowerCase())
  )

  if (status === 'loading' || !session) return null

  return (
    <DashboardLayout
      user={{
        name: `${session.user.firstName || ''} ${session.user.lastName || ''}`.trim() || 'Student',
        role: 'Student',
        email: session.user.email,
      }}
      navItems={STUDENT_NAV_ITEMS}
    >
      <div className="p-4 sm:p-6 space-y-6 max-w-5xl mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold ui-text-primary">{tStudent('hubTitle', 'Student Hub')}</h1>
            <p className="text-sm ui-text-secondary mt-0.5">
              {tStudent('hubSubtitle', 'Browse and learn from courses created by your teachers')}
            </p>
          </div>
          <Button variant="secondary" size="sm" onClick={() => router.push('/student/hub/my-courses')}>
            <span className="inline-flex items-center gap-1.5">
              <MaterialIcon name="library_books" className="text-[1.125rem]" />
              {tStudent('myCourses', 'My Courses')}
            </span>
          </Button>
        </div>

        {featureEnabled && (
          <input
            type="text"
            className="ui-input"
            placeholder={tStudent('searchCourses', 'Search courses…')}
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        )}

        {loading ? (
          <div className="text-center py-12 ui-text-secondary text-sm">
            {tStudent('loadingCourses', 'Loading courses…')}
          </div>
        ) : !featureEnabled ? (
          <div className="text-center py-16 ui-text-secondary">
            <div className="mb-3"><MaterialIcon name="block" className="text-6xl" /></div>
            <p className="font-medium ui-text-primary">
              {tStudent('courseFeatureUnavailable', 'Course feature unavailable')}
            </p>
            <p className="text-sm mt-1">{featureMessage}</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16 ui-text-secondary">
            <div className="mb-3"><MaterialIcon name="play_circle" className="text-6xl" /></div>
            <p className="font-medium ui-text-primary">{tStudent('noNewCourses', 'No new courses available')}</p>
            <p className="text-sm mt-1">
              {tStudent('enrolledMoveNote', 'Enrolled courses move to My Courses automatically')}
            </p>
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map(course => {
              const avg = avgRating(course.ratings)
              const teacherName =
                [course.teacher.firstName, course.teacher.lastName].filter(Boolean).join(' ') ||
                tStudent('instructor', 'Instructor')
              const freeLessons = course.lessons.filter(l => l.isFreePreview).length

              return (
                <div key={course.id} className="ui-surface flex flex-col overflow-hidden rounded-xl border ui-border">
                  <div className="h-40 bg-linear-to-br from-(--accent-soft) to-(--surface-soft) relative shrink-0">
                    {course.thumbnailUrl ? (
                      <img src={course.thumbnailUrl} alt={course.title} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <MaterialIcon name="play_circle" className="text-5xl" />
                      </div>
                    )}
                    {course.price === 0 && (
                      <span className="absolute top-2 right-2 text-xs font-bold bg-emerald-500 text-white px-2 py-0.5 rounded-full">
                        {tStudent('free', 'Free')}
                      </span>
                    )}
                    {course.allSchools && (
                      <span className="absolute top-2 left-2 text-xs font-bold bg-blue-600 text-white px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                        <MaterialIcon name="public" className="text-[0.875rem]" />
                        {tStudent('allSchools', 'All Schools')}
                      </span>
                    )}
                  </div>

                  <div className="p-4 flex flex-col flex-1 gap-2">
                    <div>
                      <h3 className="font-semibold ui-text-primary leading-tight line-clamp-2">{course.title}</h3>
                      <p className="text-xs ui-text-secondary mt-0.5">
                        {teacherName}
                        {course.allSchools && <span className="ml-1 opacity-60">· {course.school.name}</span>}
                      </p>
                    </div>
                    {course.description && (
                      <p className="text-xs ui-text-secondary line-clamp-2 flex-1">{course.description}</p>
                    )}
                    <div className="flex flex-wrap gap-2 text-xs ui-text-secondary">
                      <span className="inline-flex items-center gap-1">
                        <MaterialIcon name="video_library" className="text-[0.875rem]" />{' '}
                        {tStudent('lessonsCount', '{count} lessons', { count: course.lessons.length })}
                      </span>
                      {course.totalDuration > 0 && (
                        <span className="inline-flex items-center gap-1">
                          <MaterialIcon name="schedule" className="text-[0.875rem]" /> {formatDuration(course.totalDuration)}
                        </span>
                      )}
                      {freeLessons > 0 && (
                        <span className="inline-flex items-center gap-1">
                          <MaterialIcon name="lock_open" className="text-[0.875rem]" />{' '}
                          {tStudent('freeCount', '{count} free', { count: freeLessons })}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <MaterialIcon name="group" className="text-[0.875rem]" /> {course._count.enrollments}
                      </span>
                    </div>
                    {avg && (
                      <span className="text-xs inline-flex items-center gap-1">
                        <span className="inline-flex items-center text-amber-400 gap-0.5">
                          {Array.from({ length: 5 }).map((_, i) => (
                            <MaterialIcon
                              key={i}
                              name="star"
                              filled={i < Math.round(parseFloat(avg))}
                              className="text-[0.875rem]"
                            />
                          ))}
                        </span>
                        <span className="ui-text-secondary">{avg}</span>
                      </span>
                    )}
                    <div className="flex items-center justify-between pt-1 mt-auto">
                      <span className="font-bold ui-text-primary">
                        {course.price === 0 ? tStudent('free', 'Free') : formatUSD(course.price)}
                      </span>
                      <div className="flex gap-2">
                        <Button size="sm" variant="ghost" onClick={() => router.push(`/student/hub/course/${course.id}`)}>
                          {tStudent('preview', 'Preview')}
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => handleEnroll(course.id, course.price)}
                          isLoading={enrolling === course.id}
                        >
                          {course.price === 0
                            ? tStudent('enrollFree', 'Enroll Free')
                            : tStudent('subscribe', 'Subscribe')}
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </DashboardLayout>
  )
}
