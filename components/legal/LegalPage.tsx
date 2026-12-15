import Link from 'next/link'
import type { ReactNode } from 'react'

type LegalPageProps = {
  title: string
  updated: string
  children: ReactNode
}

export function LegalPage({ title, updated, children }: LegalPageProps) {
  return (
    <div className="min-h-screen bg-[#0b1020] text-[#e8edf7]">
      <header className="border-b border-white/10">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-5 py-4">
          <Link href="/" className="flex items-center gap-2 text-sm font-semibold tracking-wide text-white">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/azelio-logo.png" alt="" width={28} height={28} className="rounded" />
            Azelio
          </Link>
          <nav className="flex gap-4 text-sm text-[#9aa8c7]">
            <Link href="/privacy" className="hover:text-white">
              Privacy
            </Link>
            <Link href="/terms" className="hover:text-white">
              Terms
            </Link>
            <Link href="/login" className="hover:text-white">
              Sign in
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-5 py-10 sm:py-14">
        <p className="text-xs uppercase tracking-[0.12em] text-[#7f90b3]">Legal</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white sm:text-4xl">{title}</h1>
        <p className="mt-2 text-sm text-[#9aa8c7]">Last updated: {updated}</p>
        <div className="legal-prose mt-8 space-y-6 text-[0.975rem] leading-7 text-[#c9d3e7]">
          {children}
        </div>
      </main>

      <footer className="border-t border-white/10">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-sm text-[#9aa8c7]">
          <span>© {new Date().getFullYear()} Azelio</span>
          <div className="flex gap-4">
            <Link href="/privacy" className="hover:text-white">
              Privacy Policy
            </Link>
            <Link href="/terms" className="hover:text-white">
              Terms of Service
            </Link>
            <a href="mailto:hello@azelio.app" className="hover:text-white">
              hello@azelio.app
            </a>
          </div>
        </div>
      </footer>

      <style>{`
        .legal-prose h2 {
          margin-top: 1.75rem;
          color: #fff;
          font-size: 1.125rem;
          font-weight: 600;
          letter-spacing: -0.01em;
        }
        .legal-prose ul {
          list-style: disc;
          padding-left: 1.25rem;
        }
        .legal-prose li + li {
          margin-top: 0.35rem;
        }
        .legal-prose a {
          color: #a5b4fc;
          text-decoration: underline;
          text-underline-offset: 3px;
        }
        .legal-prose strong {
          color: #f1f5f9;
          font-weight: 600;
        }
      `}</style>
    </div>
  )
}
