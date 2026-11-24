'use client'

import { useState } from 'react'
import { signIn } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import Image from 'next/image'
import Link from 'next/link'

const fieldClassName =
  'ui-input w-full rounded-[6px] px-3.5 py-3 text-sm outline-none transition-colors duration-150 placeholder:text-(--placeholder)'

export default function LoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [schoolCode, setSchoolCode] = useState('')
  const [error, setError] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [rememberMe, setRememberMe] = useState(false)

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
      } else {
        router.push('/')
        router.refresh()
      }
    } catch (err) {
      console.error('Login error:', err)
      setError('An unexpected error occurred. Please try again.')
    } finally {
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
            <Image
              src="/azelio-logo.png"
              alt="Azelio"
              width={56}
              height={56}
              className="rounded-[10px]"
              priority
            />
          </div>

          <div className="relative z-10 max-w-xl space-y-6">
            <p className="text-sm font-semibold uppercase tracking-[0.1em] text-white/75">
              Azelio
            </p>
            <h1 className="text-[3.5rem] font-semibold leading-[1.1] tracking-[-0.03em] text-white">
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
              <Image
                src="/azelio-logo.png"
                alt="Azelio"
                width={40}
                height={40}
                className="rounded-[6px]"
                priority
              />
              <div>
                <p className="text-sm font-semibold text-(--text-primary)">Azelio</p>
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
                    School code
                  </label>
                  <input
                    id="schoolCode"
                    type="text"
                    value={schoolCode}
                    onChange={(e) => setSchoolCode(e.target.value.toUpperCase())}
                    autoComplete="organization"
                    placeholder="e.g. AZELIO01"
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
                  <input
                    id="password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    className={fieldClassName}
                  />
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
    </div>
  )
}
