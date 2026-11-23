import { SignJWT, jwtVerify } from 'jose'
import type { Session } from 'next-auth'
import type { UserRole } from '@prisma/client'
import type { AuthenticatedUser } from '@/lib/authenticate-credentials'

const MOBILE_TOKEN_TYP = 'mobile'
const MOBILE_TOKEN_MAX_AGE_SEC = 30 * 24 * 60 * 60 // 30 days

function getMobileSecret(): Uint8Array {
  const secret =
    process.env.MOBILE_JWT_SECRET ||
    process.env.AUTH_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    '43eb2c8b82455b61983b548370adab249bbf5aae126fc53b1d479355a392e7b2'
  return new TextEncoder().encode(secret)
}

export type MobileTokenClaims = {
  id: string
  email: string
  role: UserRole
  schoolId: string | null
  preferredLanguage: string
  mustResetPassword: boolean
  firstName: string | null
  lastName: string | null
  studentId: string | null
  paymentAccessBlocked: boolean
  paymentAccessReason: string | null
}

export async function signMobileAccessToken(user: AuthenticatedUser): Promise<string> {
  return new SignJWT({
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
  })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(`${MOBILE_TOKEN_MAX_AGE_SEC}s`)
    .setAudience(MOBILE_TOKEN_TYP)
    .sign(getMobileSecret())
}

export async function verifyMobileAccessToken(token: string): Promise<MobileTokenClaims | null> {
  try {
    const { payload } = await jwtVerify(token, getMobileSecret(), {
      audience: MOBILE_TOKEN_TYP,
    })
    const id = typeof payload.sub === 'string' ? payload.sub : null
    if (!id || typeof payload.email !== 'string' || typeof payload.role !== 'string') {
      return null
    }
    return {
      id,
      email: payload.email,
      role: payload.role as UserRole,
      schoolId: (payload.schoolId as string | null) ?? null,
      preferredLanguage: (payload.preferredLanguage as string) || 'en',
      mustResetPassword: Boolean(payload.mustResetPassword),
      firstName: (payload.firstName as string | null) ?? null,
      lastName: (payload.lastName as string | null) ?? null,
      studentId: (payload.studentId as string | null) ?? null,
      paymentAccessBlocked: Boolean(payload.paymentAccessBlocked),
      paymentAccessReason: (payload.paymentAccessReason as string | null) ?? null,
    }
  } catch {
    return null
  }
}

export function mobileClaimsToSession(claims: MobileTokenClaims): Session {
  return {
    expires: new Date(Date.now() + MOBILE_TOKEN_MAX_AGE_SEC * 1000).toISOString(),
    user: {
      id: claims.id,
      email: claims.email,
      name: [claims.firstName, claims.lastName].filter(Boolean).join(' ') || claims.email,
      role: claims.role,
      schoolId: claims.schoolId,
      preferredLanguage: claims.preferredLanguage,
      mustResetPassword: claims.mustResetPassword,
      firstName: claims.firstName,
      lastName: claims.lastName,
      studentId: claims.studentId,
      paymentAccessBlocked: claims.paymentAccessBlocked,
      paymentAccessReason: claims.paymentAccessReason,
    },
  }
}

export async function getSessionFromBearerHeader(
  authorization: string | null,
): Promise<Session | null> {
  if (!authorization?.startsWith('Bearer ')) return null
  const token = authorization.slice(7).trim()
  if (!token) return null
  const claims = await verifyMobileAccessToken(token)
  if (!claims) return null
  return mobileClaimsToSession(claims)
}

export const MOBILE_ALLOWED_ROLES: UserRole[] = ['TEACHER', 'STUDENT']

export function corsHeaders(origin?: string | null): HeadersInit {
  const allowOrigin = process.env.MOBILE_CORS_ORIGIN || origin || '*'
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
  }
}

export function withCors(response: Response, origin?: string | null): Response {
  const headers = corsHeaders(origin)
  Object.entries(headers).forEach(([key, value]) => {
    response.headers.set(key, value)
  })
  return response
}
