import NextAuth, { DefaultSession, type Session } from "next-auth"
import Credentials from "next-auth/providers/credentials"
import { headers } from "next/headers"
import { UserRole } from "@prisma/client"
import { getSessionFromBearerHeader } from "@/lib/mobile-auth"

declare module "next-auth" {
  interface Session {
    user: {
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
    } & DefaultSession["user"]
  }

  interface User {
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
}

const NEXTAUTH_SECRET =
  process.env.AUTH_SECRET ||
  process.env.NEXTAUTH_SECRET ||
  '43eb2c8b82455b61983b548370adab249bbf5aae126fc53b1d479355a392e7b2'

const nextAuth = NextAuth({
  // Auth.js v5: trust request Host / X-Forwarded-* (required on Vercel/proxies).
  trustHost: true,
  providers: [
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        schoolCode: { label: "School code", type: "text" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) {
          return null
        }

        // Dynamic import keeps bcrypt/prisma out of the Edge middleware bundle.
        const {
          authenticateCredentials,
          toCredentialsSignin,
          AuthCredentialsError,
        } = await import('@/lib/authenticate-credentials')

        try {
          return await authenticateCredentials({
            email: String(credentials.email),
            password: String(credentials.password),
            schoolCode: credentials.schoolCode ? String(credentials.schoolCode) : null,
          })
        } catch (error) {
          if (error instanceof AuthCredentialsError) {
            toCredentialsSignin(error)
          }
          // AuthCredentialsError can fail instanceof across bundles — map known codes only.
          if (
            typeof error === 'object' &&
            error !== null &&
            'code' in error &&
            typeof (error as { code: unknown }).code === 'string' &&
            ['school_required', 'account_suspended', 'school_inactive'].includes(
              (error as { code: string }).code,
            )
          ) {
            toCredentialsSignin(error)
          }
          console.error('Auth error:', error)
          throw error
        }
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user, trigger, session: updateData }) {
      if (user) {
        token.id = user.id
        token.email = user.email
        token.role = user.role
        token.schoolId = user.schoolId
        token.preferredLanguage = user.preferredLanguage
        token.mustResetPassword = user.mustResetPassword
        token.firstName = user.firstName
        token.lastName = user.lastName
        token.studentId = user.studentId
        token.paymentAccessBlocked = false
        token.paymentAccessReason = null
      }

      token.paymentAccessBlocked = false
      token.paymentAccessReason = null

      if (trigger === 'update') {
        if (updateData?.preferredLanguage) {
          token.preferredLanguage = updateData.preferredLanguage
        }
        if (updateData?.mustResetPassword !== undefined) {
          token.mustResetPassword = updateData.mustResetPassword
        }
      }

      if (token.paymentAccessBlocked === undefined || token.paymentAccessBlocked === null) {
        token.paymentAccessBlocked = false
      }
      if (token.paymentAccessReason === undefined) {
        token.paymentAccessReason = null
      }
      if (token.preferredLanguage === undefined) {
        token.preferredLanguage = 'en'
      }
      if (token.mustResetPassword === undefined) {
        token.mustResetPassword = false
      }

      return token
    },
    async session({ session, token }) {
      if (session.user && token) {
        session.user.id = token.id as string
        session.user.email = token.email as string
        session.user.role = token.role as UserRole
        session.user.schoolId = token.schoolId as string | null
        session.user.preferredLanguage = (token.preferredLanguage as string) || 'en'
        session.user.mustResetPassword = Boolean(token.mustResetPassword)
        session.user.firstName = token.firstName as string | null
        session.user.lastName = token.lastName as string | null
        session.user.studentId = token.studentId as string | null
        session.user.paymentAccessBlocked = Boolean(token.paymentAccessBlocked)
        session.user.paymentAccessReason = (token.paymentAccessReason as string | null) ?? null
      }
      return session
    },
  },
  pages: {
    signIn: "/login",
  },
  session: {
    strategy: "jwt",
    maxAge: 24 * 60 * 60,
  },
  secret: NEXTAUTH_SECRET,
})

export const { handlers, signIn, signOut } = nextAuth

/**
 * Cookie session (web) or Authorization Bearer mobile JWT.
 * Existing API routes keep calling `auth()` unchanged.
 */
export async function auth(): Promise<Session | null> {
  try {
    const h = await headers()
    const authorization = h.get('authorization')
    if (authorization?.startsWith('Bearer ')) {
      const mobile = await getSessionFromBearerHeader(authorization)
      if (mobile) return mobile
    }
  } catch {
    // headers() can fail outside a request context
  }
  return (await nextAuth.auth()) as Session | null
}

/** Alias used by mobile helpers / docs */
export { auth as requireApiUser }
