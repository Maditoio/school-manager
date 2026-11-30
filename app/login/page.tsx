'use client'

import { useState } from 'react'
import { signIn } from 'next-auth/react'
import { Button } from '@/components/ui/Button'
import Image from 'next/image'
import Link from 'next/link'
import { Eye, EyeOff } from 'lucide-react'

const fieldClassName =
  'ui-input w-full rounded-[6px] px-3.5 py-3 text-sm outline-none transition-colors duration-150 placeholder:text-(--placeholder)'

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [schoolCode, setSchoolCode] = useState('')
  const [error, setError] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [rememberMe, setRememberMe] = useState(false)
  const [showPassword, setShowPassword] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setIsLoading(true)

    try {
      const result = await signIn('credentials', {
        email,
        password,
        schoolCode: schoolCode.trim() || undefined,
        redirect: false,
      })

      if (!result || result.error || result.ok === false) {
        const url = result?.url || ''
        let errorCode = (result as { code?: string } | undefined)?.code || ''

        if (!errorCode && url) {
          try {
            const parsed = new URL(url, window.location.origin)
            errorCode = parsed.searchParams.get('code') || ''
          } catch {
            errorCode = ''
          }
        }

        if (!errorCode && typeof result?.error === 'string') {
          if (result.error.includes('school_required')) errorCode = 'school_required'
          else if (result.error.includes('account_suspended')) errorCode = 'account_suspended'
          else if (result.error.includes('school_inactive')) errorCode = 'school_inactive'
        }

        if (errorCode === 'account_suspended') {
          setError('Your account has been suspended. Please contact the administrator.')
        } else if (errorCode === 'school_inactive') {
          setError('Your school account is currently inactive. Please contact the administrator.')
        } else if (errorCode === 'school_required') {
          setError('Please enter your school code to continue.')
        } else if (result?.error && result.error !== 'CredentialsSignin') {
          setError(result.error)
        } else {
          setError('Invalid email or password. Please check your credentials and try again.')
        }
        setIsLoading(false)
        return
      }

      // Full navigation so the session cookie is included on the next request
      // (client router.push can race the cookie and bounce back to /login).
      window.location.assign('/')
    } catch (err) {
      console.error('Login error:', err)
      setError('An unexpected error occurred. Please try again.')
      setIsLoading(false)
    }
  }

  return (
    <div className="login-page min-h-screen bg-(--background) text-(--text-primary)">
      <div className="grid min-h-screen lg:grid-cols-2">
        {/* Brand panel */}
        <aside className="relative hidden overflow-hidden lg:flex lg:flex-col lg:justify-between lg:p-10">
          <Image
            src="/images/azelio-hero.jpg"
            alt=""
            fill
            priority
            className="object-cover"
            sizes="50vw"
          />
          <div className="absolute inset-0 bg-[#0a2540]/72" />

          <div className="relative z-10">
            <img
              src="/Mumba%20logo%20white.svg"
              alt="Mumba"
              width={120}
              height={108}
              className="h-14 w-auto"
            />
          </div>

          <div className="relative z-10 max-w-2xl space-y-6">
            <p className="text-sm font-semibold uppercase tracking-[0.1em] text-white/75">
              Mumba
            </p>
            <h1 className="text-[4.5rem] font-semibold leading-[1.08] tracking-[-0.03em] text-white">
              AI School Management, Simplified.
            </h1>
            <p className="text-lg leading-relaxed text-white/85">
              Sign in to manage classes, students, attendance, fees, and results in one place.
            </p>
          </div>

          <p className="relative z-10 text-xs text-white/55">
            Secure access for admins, teachers, parents, and students.
          </p>
        </aside>

        {/* Form panel */}
        <main className="flex items-center justify-center px-4 py-10 sm:px-8">
          <div className="w-full max-w-[26rem]">
            <div className="mb-8 flex items-center gap-3 lg:hidden">
              <img
                src="/Mumba%20logo.svg"
                alt="Mumba"
                width={40}
                height={36}
                className="h-10 w-auto dark-theme-hide"
              />
              <img
                src="/Mumba%20logo%20white.svg"
                alt="Mumba"
                width={40}
                height={36}
                className="hidden h-10 w-auto dark-theme-show"
              />
              <div>
                <p className="text-sm font-semibold text-(--text-primary)">Mumba</p>
                <p className="text-xs text-(--text-secondary)">School management</p>
              </div>
            </div>

            <div className="rounded-[10px] border border-(--border-subtle) bg-(--surface) p-6 sm:p-8">
              <div className="mb-6">
                <h2 className="text-[1.25rem] font-semibold text-(--text-primary)">Sign in</h2>
              </div>

              {error ? (
                <div
                  role="alert"
                  className="mb-4 rounded-[6px] border border-(--border-subtle) bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] px-3 py-2.5 text-sm text-[var(--danger)]"
                >
                  {error}
                </div>
              ) : null}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-(--text-primary)">
                    Email, phone, or admission number
                  </label>
                  <input
                    id="email"
                    type="text"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    autoComplete="username"
                    placeholder="e.g. you@school.com or ADM-2026-0001"
                    className={fieldClassName}
                  />
                </div>

                <div>
                  <label htmlFor="schoolCode" className="mb-1.5 block text-sm font-medium text-(--text-primary)">
                    School code <span className="font-normal text-(--text-secondary)">(optional)</span>
                  </label>
                  <input
                    id="schoolCode"
                    type="text"
                    value={schoolCode}
                    onChange={(e) => setSchoolCode(e.target.value.toUpperCase())}
                    autoComplete="organization"
                    placeholder="Only if your school asks for it"
                    className={fieldClassName}
                  />
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-3">
                    <label htmlFor="password" className="block text-sm font-medium text-(--text-primary)">
                      Password
                    </label>
                    <Link
                      href="/forgot-password"
                      className="text-sm font-medium text-[#635bff] hover:text-[#5146e8]"
                    >
                      Forgot? →
                    </Link>
                  </div>
                  <div className="relative">
                    <input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      autoComplete="current-password"
                      placeholder="Enter your password"
                      className={`${fieldClassName} pr-11`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      aria-pressed={showPassword}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-[6px] p-1.5 text-(--text-secondary) transition-colors duration-150 hover:text-(--text-primary)"
                    >
                      {showPassword ? <EyeOff size={18} strokeWidth={1.75} /> : <Eye size={18} strokeWidth={1.75} />}
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <input
                    id="remember"
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="h-4 w-4 rounded border-(--border-subtle) accent-[#635bff]"
                  />
                  <label htmlFor="remember" className="text-sm text-(--text-primary)">
                    Remember me
                  </label>
                </div>

                <Button type="submit" isLoading={isLoading} className="w-full">
                  Sign in
                </Button>
              </form>
            </div>

            <p className="mt-4 text-center text-xs text-(--text-secondary)">
              Protected access for your school community.
            </p>
          </div>
        </main>
      </div>

      <style jsx global>{`
        html[data-theme='dark'] .dark-theme-hide {
          display: none !important;
        }
        html:not([data-theme='dark']) .dark-theme-show {
          display: none !important;
        }
        html[data-theme='dark'] .dark-theme-show {
          display: block !important;
        }
      `}</style>
    </div>
  )
}
