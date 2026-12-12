import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { personName, requireResourceAdmin } from '@/lib/resources-api'

/** Search potential borrowers (students or teachers) of the current school. */
export async function GET(request: NextRequest) {
  try {
    const guard = await requireResourceAdmin()
    if (!guard.ok) return guard.response
    const { schoolId } = guard.ctx

    const { searchParams } = new URL(request.url)
    const type = searchParams.get('type') === 'TEACHER' ? 'TEACHER' : 'STUDENT'
    const q = searchParams.get('q')?.trim() || ''
    if (!q) return NextResponse.json({ borrowers: [] })

    const tokens = q.split(/\s+/).filter(Boolean)

    if (type === 'TEACHER') {
      const teachers = await prisma.user.findMany({
        where: {
          schoolId,
          role: 'TEACHER',
          suspended: false,
          AND: tokens.map((token) => ({
            OR: [
              { firstName: { contains: token, mode: 'insensitive' } },
              { lastName: { contains: token, mode: 'insensitive' } },
              { email: { contains: token, mode: 'insensitive' } },
              { id: token },
            ],
          })),
        },
        select: { id: true, firstName: true, lastName: true, email: true },
        orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
        take: 25,
      })
      return NextResponse.json({
        borrowers: teachers.map((t) => ({ id: t.id, name: personName(t) || 'Teacher', detail: null as string | null })),
      })
    }

    const students = await prisma.student.findMany({
      where: {
        schoolId,
        status: 'ACTIVE',
        AND: tokens.map((token) => ({
          OR: [
            { firstName: { contains: token, mode: 'insensitive' } },
            { lastName: { contains: token, mode: 'insensitive' } },
            { admissionNumber: { contains: token, mode: 'insensitive' } },
            { id: token },
            { userId: token },
          ],
        })),
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        admissionNumber: true,
        class: { select: { name: true } },
      },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
      take: 25,
    })

    return NextResponse.json({
      borrowers: students.map((s) => ({
        id: s.id,
        name: `${s.firstName} ${s.lastName}`.trim(),
        detail: [s.class?.name, s.admissionNumber].filter(Boolean).join(' · ') || null,
      })),
    })
  } catch (error) {
    console.error('Error searching borrowers:', error)
    return NextResponse.json({ error: 'Failed to search borrowers' }, { status: 500 })
  }
}
