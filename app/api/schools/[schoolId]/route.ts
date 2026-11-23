import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { allocateUniqueSchoolCode, normalizeSchoolCode } from "@/lib/school-login"
import { isMissingVideoCoursesEnabledColumn } from '@/lib/video-courses-feature'

// GET /api/schools/[id] - Get school details
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ schoolId: string }> }
) {
  try {
    const session = await auth()

    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { schoolId } = await params

    // Check access
    if (session.user.role !== 'SUPER_ADMIN' && session.user.schoolId !== schoolId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    let school
    try {
      school = await prisma.school.findUnique({
        where: { id: schoolId },
        include: {
          schoolBilling: true,
          schoolSettings: {
            select: {
              slogan: true,
              allowCrossSchoolCourses: true,
              videoCoursesEnabled: true,
            },
          },
          _count: {
            select: {
              users: true,
              students: true,
              classes: true,
              subjects: true,
            },
          },
        },
      })
    } catch (error) {
      if (!isMissingVideoCoursesEnabledColumn(error)) throw error

      school = await prisma.school.findUnique({
        where: { id: schoolId },
        include: {
          schoolBilling: true,
          schoolSettings: {
            select: {
              slogan: true,
              allowCrossSchoolCourses: true,
            },
          },
          _count: {
            select: {
              users: true,
              students: true,
              classes: true,
              subjects: true,
            },
          },
        },
      })

      school = school
        ? {
            ...school,
            schoolSettings: school.schoolSettings
              ? { ...school.schoolSettings, videoCoursesEnabled: true }
              : school.schoolSettings,
          }
        : school
    }

    if (!school) {
      return NextResponse.json({ error: 'School not found' }, { status: 404 })
    }

    const [activeStudentCount, adminUsers] = await Promise.all([
      prisma.student.count({
        where: { schoolId, status: 'ACTIVE' },
      }),
      prisma.user.findMany({
        where: {
          schoolId,
          role: { in: ['SCHOOL_ADMIN', 'DEPUTY_ADMIN'] },
        },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          title: true,
          role: true,
          suspended: true,
          suspensionReason: true,
          createdAt: true,
        },
        orderBy: [
          { role: 'asc' },
          { firstName: 'asc' },
          { lastName: 'asc' },
        ],
      }),
    ])

    return NextResponse.json({ school: { ...school, activeStudentCount, adminUsers } })
  } catch (error) {
    console.error('Error fetching school:', error)
    return NextResponse.json(
      { error: 'Failed to fetch school' },
      { status: 500 }
    )
  }
}

// PATCH /api/schools/[id] - Update school (Super Admin only)
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ schoolId: string }> }
) {
  try {
    const session = await auth()

    if (!session?.user || session.user.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const { schoolId } = await params
    const enabledModules = Array.isArray(body.enabledModules)
      ? body.enabledModules.map((item: unknown) => String(item).trim()).filter(Boolean)
      : undefined

    const settingsCreate: Record<string, unknown> = {
      slogan: typeof body.slogan === 'string' ? body.slogan.trim() || null : null,
    }
    const settingsUpdate: Record<string, unknown> = {
      slogan: typeof body.slogan === 'string' ? body.slogan.trim() || null : null,
    }

    if (body.allowCrossSchoolCourses !== undefined) {
      settingsCreate.allowCrossSchoolCourses = Boolean(body.allowCrossSchoolCourses)
      settingsUpdate.allowCrossSchoolCourses = Boolean(body.allowCrossSchoolCourses)
    }
    if (body.videoCoursesEnabled !== undefined) {
      settingsCreate.videoCoursesEnabled = Boolean(body.videoCoursesEnabled)
      settingsUpdate.videoCoursesEnabled = Boolean(body.videoCoursesEnabled)
    }

    let nextCode: string | undefined
    if (typeof body.code === 'string' && body.code.trim()) {
      nextCode = await allocateUniqueSchoolCode({
        name: typeof body.name === 'string' ? body.name : 'SCHOOL',
        preferredCode: normalizeSchoolCode(body.code),
        excludeSchoolId: schoolId,
      })
    }

    const updateData = {
      name: body.name,
      ...(nextCode ? { code: nextCode } : {}),
      plan: body.plan,
      active: body.active,
      schoolBilling: {
        upsert: {
          create: {
            onboardingFee: Number(body.onboardingFee ?? 0),
            onboardingStatus: body.onboardingStatus ?? 'PENDING',
            annualPricePerStudent: Number(body.annualPricePerStudent ?? 0),
            billingYear: Number(body.billingYear ?? new Date().getFullYear()),
            licenseStartDate: body.licenseStartDate ? new Date(body.licenseStartDate) : null,
            licenseEndDate: body.licenseEndDate ? new Date(body.licenseEndDate) : null,
            enabledModules: enabledModules ?? [],
            notes: typeof body.billingNotes === 'string' ? body.billingNotes.trim() || null : null,
          },
          update: {
            onboardingFee: Number(body.onboardingFee ?? 0),
            onboardingStatus: body.onboardingStatus ?? 'PENDING',
            annualPricePerStudent: Number(body.annualPricePerStudent ?? 0),
            billingYear: Number(body.billingYear ?? new Date().getFullYear()),
            licenseStartDate: body.licenseStartDate ? new Date(body.licenseStartDate) : null,
            licenseEndDate: body.licenseEndDate ? new Date(body.licenseEndDate) : null,
            enabledModules: enabledModules ?? [],
            notes: typeof body.billingNotes === 'string' ? body.billingNotes.trim() || null : null,
          },
        },
      },
      schoolSettings: {
        upsert: {
          create: settingsCreate,
          update: settingsUpdate,
        },
      },
    }

    let school
    try {
      school = await prisma.school.update({
        where: { id: schoolId },
        data: updateData as any,
        include: {
          schoolBilling: true,
        },
      })
    } catch (error) {
      if (!isMissingVideoCoursesEnabledColumn(error)) throw error

      delete settingsCreate.videoCoursesEnabled
      delete settingsUpdate.videoCoursesEnabled

      school = await prisma.school.update({
        where: { id: schoolId },
        data: updateData as any,
        include: {
          schoolBilling: true,
        },
      })
    }

    return NextResponse.json({ school })
  } catch (error) {
    console.error('Error updating school:', error)
    return NextResponse.json(
      { error: 'Failed to update school' },
      { status: 500 }
    )
  }
}

// DELETE /api/schools/[id] - Delete school (Super Admin only)
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ schoolId: string }> }
) {
  try {
    const session = await auth()

    if (!session?.user || session.user.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { schoolId } = await params

    await prisma.school.delete({
      where: { id: schoolId },
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error deleting school:', error)
    return NextResponse.json(
      { error: 'Failed to delete school' },
      { status: 500 }
    )
  }
}
