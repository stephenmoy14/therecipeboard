import { useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { Avatar } from './Avatar'

const nav = [
  { to: '/', label: 'All Recipes', end: true },
  { to: '/cookbooks', label: 'My Cookbooks' },
  { to: '/shared', label: 'Shared With Me' },
  { to: '/saved', label: 'Saved' },
  { to: '/explore', label: 'Explore' },
]

export function Layout() {
  const { profile, signOut } = useAuth()
  const [open, setOpen] = useState(false)
  const location = useLocation()

  // Close the mobile drawer whenever the page changes.
  const [lastPath, setLastPath] = useState(location.pathname)
  if (lastPath !== location.pathname) {
    setLastPath(location.pathname)
    setOpen(false)
  }

  return (
    <div className="app">
      <header className="topbar">
        <button className="icon-btn menu-btn" aria-label="Open menu" onClick={() => setOpen(true)}>
          ☰
        </button>
        <Link to="/" className="brand">The Recipe Board</Link>
      </header>

      {open && <div className="scrim" onClick={() => setOpen(false)} />}

      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <Link to="/" className="brand brand-sidebar">The Recipe Board</Link>
        <nav>
          {nav.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className="nav-link">
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-actions">
          <Link to="/recipes/new" className="btn btn-primary">+ New recipe</Link>
          <Link to="/cookbooks/new" className="btn">+ New cookbook</Link>
        </div>
        <div className="sidebar-footer">
          <NavLink to="/settings" className="nav-link me">
            <Avatar name={profile?.display_name ?? ''} url={profile?.avatar_url} size={28} />
            <span>{profile?.display_name || 'Settings'}</span>
          </NavLink>
          <button className="link-btn" onClick={signOut}>Sign out</button>
        </div>
      </aside>

      <main className="content">
        <Outlet />
      </main>
    </div>
  )
}
