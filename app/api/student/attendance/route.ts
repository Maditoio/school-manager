import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { calculateAttendancePercentage } from '@/lib/utils'

const MAX_RANGE_DAYS = 93

function parseDay(value: string | null): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const [y, m, d] = value.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  return Number.isNaN(date.getTime()) ? null : date
}

function toDayString(date: Date): string {
  return date.toISOString().slice(0, 10)
}

/**
 * GET /api/student/attendance?from=YYYY-MM-DD&to=YYYY-MM-DD
 * Attendance records for the signed-in student within a date range (max ~3 months).
 */
export async function GET(request: NextRequest) {
  const session = await auth()
  if (!session?.user || session.user.role !== 'STUDENT' || !session.user.studentId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { searchParams } = new URL(request.url)
  const from = parseDay(searchParams.get('from'))
  const to = parseDay(searchParams.get('to'))

  if (!from || !to || from.getTime() > to.getTime()) {
    return NextResponse.json({ error: 'Valid from and to dates (YYYY-MM-DD) are required' }, { status: 400 })
  }

  const rangeDays = Math.round((to.getTime() - from.getTime()) / 86_400_000) + 1
  if (rangeDays > MAX_RANGE_DAYS) {
    return NextResponse.json({ error: `Range cannot exceed ${MAX_RANGE_DAYS} days` }, { status: 400 })
  }

  // Same rule as /api/student/me: restricted portals do not expose attendance.
  if (session.user.paymentAccessBlocked) {
    return NextResponse.json({
      blocked: true,
      reason: session.user.paymentAccessReason ?? null,
      from: toDayString(from),
      to: toDayString(to),
      records: [],
      summary: { total: 0, present: 0, absent: 0, late: 0, rate: 0 },
    })
  }

  const rows = await prisma.attendance.findMany({
    where: {
      studentId: session.user.studentId,
      date: { gte: from, lte: to },
    },
    orderBy: { date: 'asc' },
    select: { date: true, status: true, notes: true },
  })

  const present = rows.filter((r) => r.status === 'PRESENT').length
  const absent = rows.filter((r) => r.status === 'ABSENT').length
  const late = rows.filter((r) => r.status === 'LATE').length

  return NextResponse.json({
    blocked: false,
    from: toDayString(from),
    to: toDayString(to),
    records: rows.map((r) => ({
      date: toDayString(r.date),
      status: r.status,
      notes: r.notes,
    })),
    summary: {
      total: rows.length,
      present,
      absent,
      late,
      rate: calculateAttendancePercentage(present, rows.length),
    },
  })
}
