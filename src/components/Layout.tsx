import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

export function Layout({ children, back }: { children: ReactNode; back?: string }) {
  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col px-4 pb-10">
      <header className="flex items-center justify-between py-4">
        {back ? (
          <Link to={back} className="rounded-full bg-white px-3 py-1 text-sm font-semibold shadow-sm">
            ← Volver
          </Link>
        ) : (
          <span />
        )}
        <Link to="/" className="flex items-center gap-2">
          <img src="/icon.svg" alt="" className="h-8 w-8" />
          <span className="font-display text-xl font-extrabold">Misión Diaria</span>
        </Link>
        <span className="w-16" />
      </header>
      <main className="flex-1">{children}</main>
    </div>
  )
}
