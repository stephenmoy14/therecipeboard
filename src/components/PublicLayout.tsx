import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'

// Frame for visitors who aren't signed in: Explore and public recipes,
// cookbooks and profiles. Signed-in people get the full app Layout instead.
export function PublicLayout() {
  const location = useLocation()
  const next = encodeURIComponent(location.pathname + location.search)

  return (
    <div className="public">
      <header className="public-header">
        <Link to="/explore" className="brand">The Recipe Board</Link>
        <nav className="row">
          <NavLink to="/explore" className="nav-link">Explore</NavLink>
          <Link to={`/signin?next=${next}`} className="btn btn-primary btn-small">Sign in</Link>
        </nav>
      </header>
      <main className="public-content">
        <Outlet />
      </main>
      <footer className="legal-footer public-footer">
        <Link to="/privacy">Privacy</Link>
        <span aria-hidden="true">·</span>
        <Link to="/terms">Terms</Link>
      </footer>
    </div>
  )
}

export function SignInPrompt({ children = 'Sign in' }: { children?: string }) {
  const location = useLocation()
  const next = encodeURIComponent(location.pathname + location.search)
  return <Link to={`/signin?next=${next}`} className="btn">{children}</Link>
}
