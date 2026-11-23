import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { hasRole } from '@/lib/auth-utils'
import { Prisma } from '@prisma/client'

type PlacementAction = 'PROMOTE' | 'REMAIN' | 'GRADUATE'

type PlacementInput = {
  studentId: string
  action: PlacementAction
  toClassId?: string | null
}

/**
 * Year-start student placement without recreating classes.
 * Classes stay; students promote / remain / graduate.
 */
export async function POST(request: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user || !hasRole(session.user.role, ['SCHOOL_ADMIN', 'DEPUTY_ADMIN', 'SUPER_ADMIN'])) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const schoolId = session.user.schoolId
    if (!schoolId) {
      return NextResponse.json({ error: 'School context required' }, { status: 400 })
    }

    const body = await request.json().catch(() => ({}))
    const academicYearId = typeof body?.academicYearId === 'string' ? body.academicYearId : ''
    const placements = Array.isArray(body?.placements) ? (body.placements as PlacementInput[]) : []

    if (!academicYearId) {
      return NextResponse.json({ error: 'academicYearId is required' }, { status: 400 })
    }
    if (placements.length === 0) {
      return NextResponse.json({ error: 'placements are required' }, { status: 400 })
    }
    if (placements.length > 500) {
      return NextResponse.json({ error: 'Maximum 500 placements per request' }, { status: 400 })
    }

    const targetYear = await prisma.academic_years.findFirst({
      where: { id: academicYearId, school_id: schoolId },
      select: { id: true, year: true, name: true },
    })
    if (!targetYear) {
      return NextResponse.json({ error: 'Academic year not found' }, { status: 404 })
    }

    const studentIds = [
      ...new Set(
        placements
          .map((p) => (typeof p?.studentId === 'string' ? p.studentId : ''))
          .filter(Boolean)
      ),
    ]

    const students = await prisma.student.findMany({
      where: { id: { in: studentIds }, schoolId },
      select: {
        id: true,
        classId: true,
        academicYear: true,
        status: true,
        admissionNumber: true,
      },
    })
    const studentById = new Map(students.map((s) => [s.id, s]))

    if (students.length !== studentIds.length) {
      return NextResponse.json({ error: 'One or more students were not found in this school' }, { status: 400 })
    }

    type Resolved = {
      studentId: string
      action: PlacementAction
      fromClassId: string
      toClassId: string
      classChanged: boolean
      yearChanged: boolean
    }

    const resolved: Resolved[] = []
    const errors: string[] = []

    for (const raw of placements) {
      const studentId = typeof raw?.studentId === 'string' ? raw.studentId : ''
      const action = String(raw?.action || '').toUpperCase() as PlacementAction
      const student = studentById.get(studentId)
      if (!student) {
        errors.push(`Student ${studentId} not found`)
        continue
      }

      if (action === 'GRADUATE') {
        resolved.push({
          studentId,
          action,
          fromClassId: student.classId,
          toClassId: student.classId,
          classChanged: false,
          yearChanged: false,
        })
        continue
      }

      if (action !== 'PROMOTE' && action !== 'REMAIN') {
        errors.push(`Invalid action for ${studentId}`)
        continue
      }

      const toClassId =
        action === 'PROMOTE'
          ? typeof raw.toClassId === 'string'
            ? raw.toClassId
            : ''
          : typeof raw.toClassId === 'string' && raw.toClassId
            ? raw.toClassId
            : student.classId

      if (action === 'PROMOTE' && !toClassId) {
        errors.push(`Missing target class for promote (${studentId})`)
        continue
      }
      if (action === 'PROMOTE' && toClassId === student.classId) {
        errors.push(`Promote target must differ from current class (${studentId})`)
        continue
      }

      const targetClassId = toClassId || student.classId
      resolved.push({
        studentId,
        action,
        fromClassId: student.classId,
        toClassId: targetClassId,
        classChanged: targetClassId !== student.classId,
        yearChanged: student.academicYear !== targetYear.year,
      })
    }

    if (errors.length > 0) {
      return NextResponse.json({ error: errors[0], details: errors.slice(0, 10) }, { status: 400 })
    }

    const classIdsNeeded = [...new Set(resolved.filter((r) => r.action !== 'GRADUATE').map((r) => r.toClassId))]
    if (classIdsNeeded.length > 0) {
      const classes = await prisma.class.findMany({
        where: { id: { in: classIdsNeeded }, schoolId },
        select: { id: true },
      })
      if (classes.length !== classIdsNeeded.length) {
        return NextResponse.json({ error: 'One or more target classes were not found' }, { status: 400 })
      }
    }

    const graduates = resolved.filter((r) => r.action === 'GRADUATE')
    const movers = resolved.filter((r) => r.action !== 'GRADUATE')
    const classMoves = movers.filter((r) => r.classChanged)
    const sameClassYearBump = movers.filter((r) => !r.classChanged && r.yearChanged)
    const sameClassSameYear = movers.filter((r) => !r.classChanged && !r.yearChanged)

    // Assessments once per destination class (outside the heavy loop)
    const moveTargetIds = [...new Set(classMoves.map((r) => r.toClassId))]
    const assessmentsByClass = new Map<string, string[]>()
    if (moveTargetIds.length > 0) {
      const assessments = await prisma.assessment.findMany({
        where: { schoolId, classId: { in: moveTargetIds } },
        select: { id: true, classId: true },
      })
      for (const row of assessments) {
        if (!assessmentsByClass.has(row.classId)) assessmentsByClass.set(row.classId, [])
        assessmentsByClass.get(row.classId)!.push(row.id)
      }
    }

    await prisma.$transaction(
      async (tx) => {
        // Graduations (batched status updates)
        if (graduates.length > 0) {
          const graduateIds = graduates.map((g) => g.studentId)
          const effectiveAt = new Date()
          const notes = `Graduated for academic year ${targetYear.year}`

          await tx.student.updateMany({
            where: { id: { in: graduateIds }, schoolId },
            data: {
              status: 'LEFT',
              statusReason: 'GRADUATION',
              statusDate: effectiveAt,
              statusNotes: notes,
            },
          })

          await tx.studentStatusHistory.createMany({
            data: graduateIds.map((studentId) => ({
              studentId,
              status: 'LEFT',
              reason: 'GRADUATION',
              effectiveAt,
              notes: `Year placement graduation · ${targetYear.name}`,
              changedById: session.user.id,
            })),
          })
        }

        // Group movers by destination class for fewer updates
        const byTarget = new Map<string, string[]>()
        for (const move of movers) {
          if (!byTarget.has(move.toClassId)) byTarget.set(move.toClassId, [])
          byTarget.get(move.toClassId)!.push(move.studentId)
        }

        for (const [toClassId, ids] of byTarget) {
          await tx.student.updateMany({
            where: { id: { in: ids }, schoolId },
            data: {
              classId: toClassId,
              academicYear: targetYear.year,
              status: 'ACTIVE',
              statusReason: null,
              statusDate: new Date(),
              statusNotes: null,
            },
          })
        }

        const historyRows = [
          ...classMoves.map((move) => ({
            studentId: move.studentId,
            fromClassId: move.fromClassId,
            toClassId: move.toClassId,
            academicYear: targetYear.year,
            changedById: session.user.id,
            reason:
              move.action === 'PROMOTE'
                ? `Promoted for academic year ${targetYear.year}`
                : `Remained / reassigned for academic year ${targetYear.year}`,
          })),
          ...sameClassYearBump.map((move) => ({
            studentId: move.studentId,
            fromClassId: move.fromClassId,
            toClassId: move.toClassId,
            academicYear: targetYear.year,
            changedById: session.user.id,
            reason: `Remained in class for academic year ${targetYear.year}`,
          })),
        ]

        if (historyRows.length > 0) {
          await tx.studentClassHistory.createMany({ data: historyRows })
        }

        const assessmentLinks: { assessmentId: string; studentId: string }[] = []
        for (const move of classMoves) {
          const assessmentIds = assessmentsByClass.get(move.toClassId) || []
          for (const assessmentId of assessmentIds) {
            assessmentLinks.push({ assessmentId, studentId: move.studentId })
          }
        }
        if (assessmentLinks.length > 0) {
          await tx.studentAssessment.createMany({
            data: assessmentLinks,
            skipDuplicates: true,
          })
        }

        // sameClassSameYear: nothing to write beyond optional no-op already skipped
        void sameClassSameYear
      },
      {
        maxWait: 15_000,
        timeout: 60_000,
      }
    )

    const promoted = movers.filter((r) => r.action === 'PROMOTE').length
    const remained = movers.filter((r) => r.action === 'REMAIN').length
    const graduated = graduates.length

    return NextResponse.json({
      success: true,
      academicYear: targetYear,
      summary: { promoted, remained, graduated, failed: 0 },
    })
  } catch (error) {
    console.error('Year placement failed:', error)
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return NextResponse.json(
        {
          error:
            'A unique constraint failed (often admission number for the target year). Resolve duplicates and retry.',
        },
        { status: 409 }
      )
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2028') {
      return NextResponse.json(
        { error: 'Placement took too long. Try fewer students at once, or filter by one class.' },
        { status: 504 }
      )
    }
    return NextResponse.json({ error: 'Failed to apply year placement' }, { status: 500 })
  }
}
