import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { corsHeaders } from '@/lib/mobile-auth'
import { prisma } from '@/lib/prisma'

export async function OPTIONS(request: NextRequest) {
  return new NextResponse(null, {
    status: 204,
    headers: corsHeaders(request.headers.get('origin')),
  })
}

export async function GET(request: NextRequest) {
  const origin = request.headers.get('origin')
  try {
    const session = await auth()
    if (!session?.user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401, headers: corsHeaders(origin) },
      )
    }

    const user = session.user
    let schoolName: string | null = null
    if (user.schoolId) {
      const school = await prisma.school.findUnique({
        where: { id: user.schoolId },
        select: { name: true },
      })
      schoolName = school?.name ?? null
    }

    return NextResponse.json(
      {
        user: {
          id: user.id,
          email: user.email,
          role: user.role,
          schoolId: user.schoolId,
          schoolName,
          preferredLanguage: user.preferredLanguage,
          mustResetPassword: user.mustResetPassword,
          firstName: user.firstName,
          lastName: user.lastName,
          studentId: user.studentId,
          paymentAccessBlocked: user.paymentAccessBlocked,
          paymentAccessReason: user.paymentAccessReason,
        },
      },
      { headers: corsHeaders(origin) },
    )
  } catch (error) {
    console.error('Mobile me error:', error)
    return NextResponse.json(
      { error: 'Failed to load profile' },
      { status: 500, headers: corsHeaders(origin) },
    )
  }
}
