import { NextRequest, NextResponse } from 'next/server'
import {
  authenticateCredentials,
  AuthCredentialsError,
} from '@/lib/authenticate-credentials'
import {
  corsHeaders,
  MOBILE_ALLOWED_ROLES,
  signMobileAccessToken,
} from '@/lib/mobile-auth'

export async function OPTIONS(request: NextRequest) {
  return new NextResponse(null, {
    status: 204,
    headers: corsHeaders(request.headers.get('origin')),
  })
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin')
  try {
    const body = await request.json().catch(() => ({}))
    const email = typeof body.email === 'string' ? body.email : typeof body.identifier === 'string' ? body.identifier : ''
    const password = typeof body.password === 'string' ? body.password : ''
    const schoolCode = typeof body.schoolCode === 'string' ? body.schoolCode : null

    if (!email || !password) {
      return NextResponse.json(
        { error: 'Email/username and password are required' },
        { status: 400, headers: corsHeaders(origin) },
      )
    }

    let user
    try {
      user = await authenticateCredentials({ email, password, schoolCode })
    } catch (error) {
      if (error instanceof AuthCredentialsError) {
        return NextResponse.json(
          { error: error.code, code: error.code },
          { status: 403, headers: corsHeaders(origin) },
        )
      }
      throw error
    }

    if (!user) {
      return NextResponse.json(
        { error: 'Invalid credentials' },
        { status: 401, headers: corsHeaders(origin) },
      )
    }

    if (!MOBILE_ALLOWED_ROLES.includes(user.role)) {
      return NextResponse.json(
        {
          error: 'Mobile app is only available for teachers and students',
          code: 'role_not_supported',
        },
        { status: 403, headers: corsHeaders(origin) },
      )
    }

    const accessToken = await signMobileAccessToken(user)

    return NextResponse.json(
      {
        accessToken,
        tokenType: 'Bearer',
        expiresIn: 30 * 24 * 60 * 60,
        user: {
          id: user.id,
          email: user.email,
          role: user.role,
          schoolId: user.schoolId,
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
    console.error('Mobile login error:', error)
    return NextResponse.json(
      { error: 'Login failed' },
      { status: 500, headers: corsHeaders(origin) },
    )
  }
}
