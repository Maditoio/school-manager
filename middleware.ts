import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import { auth } from "@/lib/auth"
import { corsHeaders } from "@/lib/mobile-auth"

function applyCors(response: NextResponse, request: NextRequest) {
  const headers = corsHeaders(request.headers.get('origin'))
  Object.entries(headers).forEach(([key, value]) => {
    response.headers.set(key, value)
  })
  return response
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl
  const isApi = pathname.startsWith('/api/')

  // CORS preflight for API (Expo / mobile clients)
  if (isApi && request.method === 'OPTIONS') {
    return applyCors(new NextResponse(null, { status: 204 }), request)
  }

  // Public routes that don't require authentication.
  // Exact '/' only — startsWith('/') would match every path and skip auth/reset checks.
  const publicRoutes = [
    '/login',
    '/privacy',
    '/terms',
    '/forgot-password',
    '/reset-password',
    '/manifest.json',
    '/sw.js',
    '/workbox-',
    '/azelio-logo.png',
    '/icon-192x192.png',
    '/icon-512x512.png',
    '/apple-touch-icon.png',
    '/favicon.png',
    '/favicon.ico',
    '/api/auth',
    '/api/mobile/login',
    '/_next',
    '/public'
  ]
  const isPublicRoute =
    pathname === '/' || publicRoutes.some((route) => pathname.startsWith(route))

  if (isPublicRoute) {
    if (pathname === '/') {
      const session = await auth()
      if (session?.user?.mustResetPassword) {
        return NextResponse.redirect(new URL('/reset-password', request.url))
      }
    }
    const res = NextResponse.next()
    return isApi ? applyCors(res, request) : res
  }

  // Cookie session or mobile Bearer JWT
  const session = await auth()

  if (!session?.user) {
    if (isApi) {
      return applyCors(
        NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
        request,
      )
    }
    return NextResponse.redirect(new URL('/login', request.url))
  }

  // Handle password reset flow (web pages; APIs still allowed for mobile except forced reset UX)
  if (session.user.mustResetPassword && !isApi) {
    const allowedDuringReset =
      pathname.startsWith('/reset-password') ||
      pathname.startsWith('/api/auth') ||
      pathname.startsWith('/api/users/password')

    if (!allowedDuringReset) {
      return NextResponse.redirect(new URL('/reset-password', request.url))
    }
  } else if (pathname.startsWith('/reset-password')) {
    return NextResponse.redirect(new URL('/', request.url))
  }

  const role = session.user.role

  // API routes: auth only — role checks stay in route handlers
  if (isApi) {
    return applyCors(NextResponse.next(), request)
  }

  if (role === 'SUPER_ADMIN') {
    return NextResponse.next()
  }

  if (pathname === '/') {
    switch (role) {
      case 'SCHOOL_ADMIN':
      case 'DEPUTY_ADMIN':
        return NextResponse.redirect(new URL('/admin/dashboard', request.url))
      case 'FINANCE':
        return NextResponse.redirect(new URL('/finance/fees', request.url))
      case 'FINANCE_MANAGER':
        return NextResponse.redirect(new URL('/finance/expenses', request.url))
      case 'TEACHER':
        return NextResponse.redirect(new URL('/teacher/dashboard', request.url))
      case 'PARENT':
        return NextResponse.redirect(new URL('/parent/dashboard', request.url))
      case 'STUDENT':
        return NextResponse.redirect(new URL('/student/dashboard', request.url))
      default:
        return NextResponse.redirect(new URL('/login', request.url))
    }
  }

  if (pathname.startsWith('/super-admin')) {
    return NextResponse.redirect(new URL('/unauthorized', request.url))
  }

  if (pathname === '/admin/meeting-agenda') {
    if (role === 'TEACHER') {
      return NextResponse.redirect(new URL('/teacher/meeting-agenda', request.url))
    }
    if (role === 'FINANCE' || role === 'FINANCE_MANAGER') {
      return NextResponse.redirect(new URL('/finance/fees', request.url))
    }
    return NextResponse.redirect(new URL('/admin/dashboard', request.url))
  }

  if (
    pathname.startsWith('/admin') &&
    role !== 'SCHOOL_ADMIN' &&
    role !== 'DEPUTY_ADMIN'
  ) {
    return NextResponse.redirect(new URL('/unauthorized', request.url))
  }

  if (role === 'DEPUTY_ADMIN' && (
    pathname.startsWith('/admin/settings') ||
    pathname.startsWith('/admin/attendance')
  )) {
    return NextResponse.redirect(new URL('/admin/dashboard', request.url))
  }

  if (pathname.startsWith('/finance') && role !== 'FINANCE' && role !== 'FINANCE_MANAGER') {
    return NextResponse.redirect(new URL('/unauthorized', request.url))
  }

  if (pathname.startsWith('/teacher') && role !== 'TEACHER') {
    return NextResponse.redirect(new URL('/unauthorized', request.url))
  }

  if (pathname.startsWith('/parent') && role !== 'PARENT') {
    return NextResponse.redirect(new URL('/unauthorized', request.url))
  }

  if (pathname.startsWith('/student') && role !== 'STUDENT') {
    return NextResponse.redirect(new URL('/unauthorized', request.url))
  }

  return NextResponse.next()
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|manifest.json|sw.js|.*\\..*).*)',
  ],
}
