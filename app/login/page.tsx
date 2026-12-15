'use client'

import { useState } from 'react'
import { signIn } from 'next-auth/react'
import Link from 'next/link'
import { Eye, EyeOff } from 'lucide-react'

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
    <div className="login-rain">
      {/* Brand panel — hero-level Azelio signal */}
      <aside className="login-rain__brand" aria-hidden={false}>
        <div className="login-rain__brand-center">
          <p className="login-rain__welcome">
            welcome to <span>azelio</span>
          </p>
        </div>
        <div className="login-rain__brand-mark">
          <img
            src="/Mumba%20logo%20white.svg"
            alt=""
            width={40}
            height={36}
            className="login-rain__brand-logo"
          />
        </div>
      </aside>

      {/* Form panel — always light */}
      <main className="login-rain__form-panel">
        <header className="login-rain__form-top">
          <span className="login-rain__spacer" aria-hidden="true" />
          <img
            src="/Mumba%20logo.svg"
            alt="Azelio"
            width={72}
            height={28}
            className="login-rain__wordmark"
          />
        </header>

        <div className="login-rain__form-body">
          <div className="login-rain__heading">
            <h1>welcome back</h1>
            <p>sign in to continue</p>
          </div>

          {error ? (
            <div role="alert" className="login-rain__error">
              {error}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="login-rain__form">
            <div className="login-rain__field">
              <label htmlFor="email">email, phone, or admission number</label>
              <input
                id="email"
                type="text"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="username"
                placeholder="you@school.com"
              />
            </div>

            <div className="login-rain__field">
              <label htmlFor="schoolCode">school code</label>
              <input
                id="schoolCode"
                type="text"
                value={schoolCode}
                onChange={(e) => setSchoolCode(e.target.value.toUpperCase())}
                autoComplete="organization"
                placeholder="AZELIO01"
              />
            </div>

            <div className="login-rain__field login-rain__field--password">
              <label htmlFor="password">password</label>
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="current-password"
                placeholder="••••••••"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                className="login-rain__eye"
              >
                {showPassword ? (
                  <EyeOff size={18} strokeWidth={1.75} />
                ) : (
                  <Eye size={18} strokeWidth={1.75} />
                )}
              </button>
            </div>

            <div className="login-rain__row">
              <label className="login-rain__remember">
                <input
                  id="remember"
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                />
                <span>remember me</span>
              </label>

              <button
                type="submit"
                disabled={isLoading}
                className="login-rain__submit"
              >
                {isLoading ? (
                  <svg
                    className="login-rain__spinner"
                    xmlns="http://www.w3.org/2000/svg"
                    fill="none"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                    />
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                    />
                  </svg>
                ) : null}
                sign in
              </button>
            </div>
          </form>

          <Link href="/forgot-password" className="login-rain__forgot">
            forgot password?
          </Link>
          <p className="login-rain__legal">
            <Link href="/privacy">Privacy</Link>
            <span aria-hidden="true"> · </span>
            <Link href="/terms">Terms</Link>
          </p>
        </div>
      </main>

      <style jsx>{`
        .login-rain {
          display: grid;
          grid-template-columns: 1.5fr 1fr;
          min-height: 100vh;
          min-height: 100dvh;
          font-family: system-ui, -apple-system, 'Segoe UI', sans-serif;
          color-scheme: light;
        }

        /* —— Brand panel —— */
        .login-rain__brand {
          position: relative;
          display: flex;
          flex-direction: column;
          background: #0b1424;
          background-image: radial-gradient(
              circle at 20% 80%,
              rgba(255, 255, 255, 0.03) 0%,
              transparent 45%
            ),
            radial-gradient(
              circle at 80% 20%,
              rgba(255, 255, 255, 0.025) 0%,
              transparent 40%
            );
          color: #fff;
          overflow: hidden;
        }

        .login-rain__brand-center {
          flex: 1;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 3rem;
        }

        .login-rain__welcome {
          margin: 0;
          font-size: clamp(2.5rem, 4.6vw, 3.75rem);
          font-weight: 500;
          letter-spacing: -0.035em;
          line-height: 1.12;
          text-align: center;
          color: rgba(255, 255, 255, 0.9);
          text-transform: lowercase;
        }

        .login-rain__welcome span {
          font-size: inherit;
          font-weight: 700;
          color: #ffffff;
        }

        .login-rain__brand-mark {
          position: absolute;
          left: 1.75rem;
          bottom: 1.75rem;
        }

        .login-rain__brand-logo {
          display: block;
          height: 2rem;
          width: auto;
          opacity: 0.9;
        }

        /* —— Form panel (always light) —— */
        .login-rain__form-panel {
          display: flex;
          flex-direction: column;
          background: #ffffff;
          color: #0a2540;
          padding: 1.5rem 1.75rem 2rem;
        }

        .login-rain__form-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 2.5rem;
        }

        .login-rain__spacer {
          width: 2.25rem;
          height: 2.25rem;
        }

        .login-rain__wordmark {
          display: block;
          height: 1.75rem;
          width: auto;
          opacity: 0.55;
        }

        .login-rain__form-body {
          flex: 1;
          display: flex;
          flex-direction: column;
          justify-content: center;
          width: 100%;
          max-width: 22rem;
          margin: 0 auto;
          padding-bottom: 3rem;
        }

        .login-rain__heading {
          margin-bottom: 2rem;
        }

        .login-rain__heading h1 {
          margin: 0;
          font-size: 1.75rem;
          font-weight: 700;
          letter-spacing: -0.03em;
          color: #0a0a0a;
          text-transform: lowercase;
        }

        .login-rain__heading p {
          margin: 0.4rem 0 0;
          font-size: 0.9375rem;
          font-weight: 400;
          color: #9aa3af;
          text-transform: lowercase;
        }

        .login-rain__error {
          margin-bottom: 1rem;
          padding: 0.7rem 0.85rem;
          border-radius: 8px;
          background: #fff0ee;
          color: #c0392b;
          font-size: 0.8125rem;
          line-height: 1.4;
        }

        .login-rain__form {
          display: flex;
          flex-direction: column;
          gap: 0.85rem;
        }

        .login-rain__field {
          position: relative;
          display: flex;
          flex-direction: column;
          background: #eef2f6;
          border-radius: 8px;
          padding: 0.55rem 0.9rem 0.65rem;
          transition: background 0.15s ease;
        }

        .login-rain__field:focus-within {
          background: #e6ebf1;
        }

        .login-rain__field label {
          font-size: 0.6875rem;
          font-weight: 500;
          letter-spacing: 0.02em;
          color: #9aa3af;
          text-transform: lowercase;
          margin-bottom: 0.15rem;
          pointer-events: none;
        }

        .login-rain__field input {
          width: 100%;
          border: none !important;
          outline: none;
          background: transparent !important;
          box-shadow: none !important;
          font-size: 0.9375rem !important;
          font-weight: 500;
          color: #0a0a0a !important;
          -webkit-text-fill-color: #0a0a0a;
          padding: 0 !important;
          min-height: 0 !important;
          line-height: 1.4;
          border-radius: 0;
        }

        .login-rain__field input::placeholder {
          color: #b8c0cc;
          font-weight: 400;
        }

        .login-rain__field--password input {
          padding-right: 2.25rem;
        }

        .login-rain__eye {
          position: absolute;
          right: 0.55rem;
          bottom: 0.55rem;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          padding: 0.3rem;
          border: none;
          background: transparent;
          color: #8898aa;
          cursor: pointer;
          border-radius: 6px;
          transition: color 0.15s ease;
        }

        .login-rain__eye:hover {
          color: #0a2540;
        }

        .login-rain__row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 1rem;
          margin-top: 0.35rem;
        }

        .login-rain__remember {
          display: inline-flex;
          align-items: center;
          gap: 0.45rem;
          font-size: 0.75rem;
          color: #8898aa;
          text-transform: lowercase;
          cursor: pointer;
          user-select: none;
        }

        .login-rain__remember input {
          width: 0.9rem;
          height: 0.9rem;
          accent-color: #3b82f6;
          cursor: pointer;
        }

        .login-rain__submit {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 0.4rem;
          margin-left: auto;
          padding: 0.55rem 1.35rem;
          border: none;
          border-radius: 999px;
          background: #3b82f6;
          color: #fff !important;
          font-size: 0.875rem !important;
          font-weight: 600;
          letter-spacing: 0.01em;
          text-transform: lowercase;
          cursor: pointer;
          transition: background 0.15s ease, transform 0.15s ease;
          min-height: 0;
        }

        .login-rain__submit:hover:not(:disabled) {
          background: #2563eb;
        }

        .login-rain__submit:active:not(:disabled) {
          transform: scale(0.97);
        }

        .login-rain__submit:disabled {
          opacity: 0.55;
          cursor: not-allowed;
        }

        .login-rain__spinner {
          width: 0.95rem;
          height: 0.95rem;
          animation: login-spin 0.7s linear infinite;
        }

        @keyframes login-spin {
          to {
            transform: rotate(360deg);
          }
        }

        /* :global — Next.js Link does not receive the styled-jsx hash class */
        :global(a.login-rain__forgot) {
          display: block;
          margin-top: 2.25rem;
          text-align: center;
          font-size: 0.875rem;
          font-weight: 500;
          color: #5b9cf5 !important;
          text-decoration: none;
          text-transform: lowercase;
          transition: color 0.15s ease;
        }

        :global(a.login-rain__forgot:hover) {
          color: #3b82f6 !important;
        }

        .login-rain__legal {
          margin-top: 0.85rem;
          text-align: center;
          font-size: 0.75rem;
          color: #94a3b8;
        }

        :global(.login-rain__legal a) {
          color: #64748b !important;
          text-decoration: none;
        }

        :global(.login-rain__legal a:hover) {
          color: #475569 !important;
        }

        /* —— Mobile: brand strip above form —— */
        @media (max-width: 900px) {
          .login-rain {
            grid-template-columns: 1fr;
            grid-template-rows: auto 1fr;
          }

          .login-rain__brand {
            min-height: 9.5rem;
            padding: 1.5rem 1.25rem 1.25rem;
          }

          .login-rain__brand-center {
            padding: 0.5rem 1rem 1.5rem;
          }

          .login-rain__welcome {
            font-size: 1.65rem;
          }

          .login-rain__brand-mark {
            left: 1.15rem;
            bottom: 1rem;
          }

          .login-rain__brand-logo {
            height: 1.5rem;
          }

          .login-rain__form-panel {
            padding: 1.25rem 1.25rem 2rem;
          }

          .login-rain__form-top {
            margin-bottom: 1.5rem;
          }

          .login-rain__form-body {
            padding-bottom: 1.5rem;
            justify-content: flex-start;
            max-width: 24rem;
          }

          .login-rain__heading {
            margin-bottom: 1.5rem;
          }

          .login-rain__heading h1 {
            font-size: 1.5rem;
          }
        }
      `}</style>

      {/* Force light form regardless of app theme */}
      <style jsx global>{`
        html[data-theme='dark'] .login-rain__form-panel,
        html[data-theme='dark'] .login-rain__form-panel * {
          color-scheme: light;
        }
        html[data-theme='dark'] .login-rain__form-panel {
          background: #ffffff !important;
        }
        html[data-theme='dark'] .login-rain__heading h1 {
          color: #0a0a0a !important;
        }
        html[data-theme='dark'] .login-rain__heading p,
        html[data-theme='dark'] .login-rain__field label,
        html[data-theme='dark'] .login-rain__remember {
          color: #9aa3af !important;
        }
        html[data-theme='dark'] .login-rain__field {
          background: #eef2f6 !important;
        }
        html[data-theme='dark'] .login-rain__field input {
          color: #0a0a0a !important;
          -webkit-text-fill-color: #0a0a0a;
        }
        html[data-theme='dark'] .login-rain__eye {
          color: #8898aa !important;
        }
      `}</style>
    </div>
  )
}
