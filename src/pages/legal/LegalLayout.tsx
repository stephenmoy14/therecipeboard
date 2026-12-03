import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { POLICY_DATE } from '../../lib/site'

export function LegalLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="legal">
      <header className="legal-header">
        <Link to="/" className="brand">The Recipe Board</Link>
      </header>
      <article className="legal-body">
        <h1>{title}</h1>
        <p className="muted">Last updated {POLICY_DATE}</p>
        {children}
      </article>
      <footer className="legal-footer">
        <Link to="/privacy">Privacy</Link>
        <span aria-hidden="true">·</span>
        <Link to="/terms">Terms</Link>
        <span aria-hidden="true">·</span>
        <Link to="/">Home</Link>
      </footer>
    </div>
  )
}
