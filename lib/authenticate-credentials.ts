import { CredentialsSignin } from 'next-auth'
import { prisma } from '@/lib/prisma'
import { getPortalAccessState } from '@/lib/access-control'
import { normalizeSchoolCode } from '@/lib/school-login'
import { compare, hash } from 'bcryptjs'
import { UserRole, Prisma } from '@prisma/client'

export type AuthUserRecord = Prisma.UserGetPayload<{ include: { school: true } }>

export type AuthenticatedUser = {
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

export class AuthCredentialsError extends Error {
  code: string
  constructor(code: string) {
    super(code)
    this.code = code
  }
}

async function getUserAuthFlags(userId: string) {
  const rows = await prisma.$queryRaw<Array<{
    preferred_language: string | null
    must_reset_password: boolean | null
  }>>`
    SELECT
      COALESCE(us.preferred_language, u.preferred_language, 'en') AS preferred_language,
      u.must_reset_password
    FROM users u
    LEFT JOIN user_settings us ON us.user_id = u.id
    WHERE u.id = ${userId}
    LIMIT 1
  `

  return rows[0] ?? { preferred_language: 'en', must_reset_password: false }
}

function throwAuthCode(code: string): never {
  throw new AuthCredentialsError(code)
}

/**
 * Resolve login by username or admission number with school scoping.
 * Never picks an arbitrary first match when admission numbers collide across schools.
 */
async function resolveUsernameOrAdmissionLogin(
  identifier: string,
  schoolIdFilter: string | null,
): Promise<AuthUserRecord | null> {
  const studentsWithAdmission = await prisma.student.findMany({
    where: {
      admissionNumber: { equals: identifier, mode: 'insensitive' },
      ...(schoolIdFilter ? { schoolId: schoolIdFilter } : {}),
    },
    select: {
      id: true,
      schoolId: true,
      userId: true,
      academicYear: true,
      user: { include: { school: true } },
    },
    orderBy: { academicYear: 'desc' },
  })

  const schoolIds = [...new Set(studentsWithAdmission.map((s) => s.schoolId))]

  if (!schoolIdFilter && schoolIds.length > 1) {
    throwAuthCode('school_required')
  }

  const usernameUsers = await prisma.user.findMany({
    where: {
      username: { equals: identifier, mode: 'insensitive' },
      ...(schoolIdFilter ? { schoolId: schoolIdFilter } : {}),
    },
    include: { school: true },
  })

  const byId = new Map<string, AuthUserRecord>()
  for (const student of studentsWithAdmission) {
    if (student.user) byId.set(student.user.id, student.user)
  }
  for (const user of usernameUsers) {
    byId.set(user.id, user)
  }

  let candidates = [...byId.values()]
  if (schoolIdFilter) {
    candidates = candidates.filter((u) => u.schoolId === schoolIdFilter)
  }

  if (candidates.length === 0) return null

  if (candidates.length === 1) return candidates[0]

  const exactUsername = candidates.filter(
    (u) => u.username?.toLowerCase() === identifier.toLowerCase(),
  )
  if (exactUsername.length === 1) return exactUsername[0]

  throwAuthCode('school_required')
}

export type AuthenticateCredentialsInput = {
  email: string
  password: string
  schoolCode?: string | null
}

/**
 * Shared credential authentication for web NextAuth and mobile Bearer login.
 * Returns null for invalid credentials; throws AuthCredentialsError for coded failures.
 */
export async function authenticateCredentials(
  input: AuthenticateCredentialsInput,
): Promise<AuthenticatedUser | null> {
  const rawIdentifier = String(input.email).trim()
  const normalizedEmail = rawIdentifier.toLowerCase()
  const plainPassword = String(input.password)
  const schoolCodeInput = input.schoolCode
    ? normalizeSchoolCode(String(input.schoolCode))
    : ''

  if (!rawIdentifier || !plainPassword) return null

  const phoneUsername = (() => {
    if (!/^\+?[\d\s()-]{7,}$/.test(rawIdentifier)) return null
    const hasPlus = rawIdentifier.startsWith('+')
    const digits = rawIdentifier.replace(/\D/g, '')
    if (digits.length < 7) return null
    return hasPlus ? `+${digits}` : digits
  })()

  let schoolIdFilter: string | null = null
  // Invalid/unknown school codes are ignored for email login (same as before).
  // school_required is only for ambiguous username/admission matches across schools.
  if (schoolCodeInput) {
    const school = await prisma.school.findUnique({
      where: { code: schoolCodeInput },
      select: { id: true },
    })
    if (school) {
      schoolIdFilter = school.id
    }
  }

  let user: AuthUserRecord | null = null

  const findSuperAdminByEmail = async () =>
    prisma.user.findFirst({
      where: {
        email: { equals: normalizedEmail, mode: 'insensitive' },
        role: 'SUPER_ADMIN',
      },
      include: { school: true },
    })

  if (normalizedEmail.includes('@')) {
    // Prefer school-scoped match when a valid code was provided, then fall back
    // to global email match so admins can still sign in without a school code.
    if (schoolIdFilter) {
      user = await prisma.user.findFirst({
        where: {
          email: { equals: normalizedEmail, mode: 'insensitive' },
          schoolId: schoolIdFilter,
        },
        include: { school: true },
      })
    }

    if (!user) {
      user = await prisma.user.findFirst({
        where: {
          email: { equals: normalizedEmail, mode: 'insensitive' },
        },
        include: { school: true },
      })
    }

    if (!user) {
      user = await findSuperAdminByEmail()
    }
  } else if (phoneUsername) {
    user = await prisma.user.findFirst({
      where: {
        OR: [
          { username: { equals: normalizedEmail, mode: 'insensitive' } },
          { username: { equals: phoneUsername, mode: 'insensitive' } },
        ],
        ...(schoolIdFilter ? { schoolId: schoolIdFilter } : {}),
      },
      include: { school: true },
    })
  } else {
    user = await resolveUsernameOrAdmissionLogin(rawIdentifier, schoolIdFilter)
  }

  if (!user) return null

  if (user.suspended) throwAuthCode('account_suspended')

  if (user.role !== 'SUPER_ADMIN' && user.school && !user.school.active) {
    throwAuthCode('school_inactive')
  }

  let isPasswordValid = false

  if (user.password.startsWith('$2a$') || user.password.startsWith('$2b$') || user.password.startsWith('$2y$')) {
    isPasswordValid = await compare(plainPassword, user.password)
  } else {
    isPasswordValid = user.password === plainPassword
    if (isPasswordValid) {
      await prisma.user.update({
        where: { id: user.id },
        data: { password: await hash(plainPassword, 12) },
      })
    }
  }

  if (!isPasswordValid) return null

  const flags = await getUserAuthFlags(user.id)
  const portalAccess = await getPortalAccessState()

  return {
    id: user.id,
    email: user.email,
    role: user.role,
    schoolId: user.schoolId,
    preferredLanguage: flags.preferred_language || 'en',
    mustResetPassword: Boolean(flags.must_reset_password),
    firstName: user.firstName,
    lastName: user.lastName,
    studentId: user.studentId ?? null,
    paymentAccessBlocked: portalAccess.blocked,
    paymentAccessReason: portalAccess.reason,
  }
}

/** Map AuthCredentialsError → CredentialsSignin for NextAuth authorize(). */
export function toCredentialsSignin(error: unknown): never {
  if (error instanceof AuthCredentialsError) {
    const err = new CredentialsSignin(error.code)
    err.code = error.code
    throw err
  }
  throw error
}
