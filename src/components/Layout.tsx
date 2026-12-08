import { useState } from 'react'
import type { DragEvent } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { addRecipeToCookbook, canAddRecipe, canContribute, type CookbookSummary } from '../lib/cookbooks'
import { useCookbooks } from '../lib/CookbooksProvider'
import { Avatar } from './Avatar'
import { RECIPE_DRAG_TYPE, type DraggedRecipe } from './RecipeCard'
import { toast } from './Toast'
import { Icon } from './Icon'
import { NewRecipeButton } from './NewRecipeButton'
import { OfflineBanner } from './OfflineBanner'
import { useIsAdmin } from '../lib/moderation'
import { errorMessage } from '../lib/errors'

const nav = [
  { to: '/', label: 'All Recipes', end: true },
  { to: '/cookbooks', label: 'My Cookbooks' },
  { to: '/shared', label: 'Shared With Me' },
  { to: '/saved', label: 'Saved' },
  { to: '/plan', label: 'Meal Plan' },
  { to: '/groceries', label: 'Grocery List' },
  { to: '/explore', label: 'Explore' },
]

export function Layout() {
  const { user, profile, signOut } = useAuth()
  const { cookbooks, refresh } = useCookbooks()
  const isAdmin = useIsAdmin()
  const [dropTarget, setDropTarget] = useState<string | null>(null)

  async function dropOn(cookbook: CookbookSummary, e: DragEvent) {
    e.preventDefault()
    setDropTarget(null)
    const raw = e.dataTransfer.getData(RECIPE_DRAG_TYPE)
    if (!raw || !user) return
    const recipe = JSON.parse(raw) as DraggedRecipe
    if (!canAddRecipe(recipe, user.id, cookbook)) {
      toast(cookbook.is_public && recipe.owner_id === user.id
        ? `"${recipe.title}" is private, and ${cookbook.name} is public.`
        : `"${recipe.title}" is someone else's private recipe. Make a copy to add it.`, 'error')
      return
    }
    try {
      await addRecipeToCookbook(cookbook.id, recipe.id, user.id)
      toast(`Added "${recipe.title}" to ${cookbook.name}`)
      refresh()
    } catch (err) {
      toast(errorMessage(err), 'error')
    }
  }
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
          <Icon name="menu" size={22} />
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
        {!!cookbooks?.length && (
          <div className="sidebar-section">
            <h4>Cookbooks</h4>
            <nav>
              {cookbooks.map((c) => {
                const droppable = canContribute(c.role)
                return (
                  <NavLink
                    key={c.id}
                    to={`/cookbooks/${c.id}`}
                    className={`nav-link nav-cookbook ${dropTarget === c.id ? 'drop-over' : ''}`}
                    onDragOver={(e: DragEvent) => {
                      if (!droppable || !e.dataTransfer.types.includes(RECIPE_DRAG_TYPE)) return
                      e.preventDefault()
                      e.dataTransfer.dropEffect = 'copy'
                      setDropTarget(c.id)
                    }}
                    onDragLeave={() => setDropTarget((t) => (t === c.id ? null : t))}
                    onDrop={(e: DragEvent) => droppable && dropOn(c, e)}
                  >
                    <span className="nav-cookbook-name">{c.name}</span>
                    <span className="nav-count">{c.recipe_count}</span>
                  </NavLink>
                )
              })}
            </nav>
          </div>
        )}
        <div className="sidebar-actions">
          <NewRecipeButton />
          <Link to="/cookbooks/new" className="btn">
            <Icon name="bookPlus" />
            <span>New cookbook</span>
          </Link>
        </div>
        <div className="sidebar-footer">
          <NavLink to="/settings" className="nav-link me">
            <Avatar name={profile?.display_name ?? ''} url={profile?.avatar_url} size={28} />
            <span>{profile?.display_name || 'Settings'}</span>
          </NavLink>
          {isAdmin && <NavLink to="/admin" className="nav-link">Reports</NavLink>}
          <button className="link-btn" onClick={signOut}>Sign out</button>
        </div>
      </aside>

      <main className="content">
        <OfflineBanner />
        <Outlet />
      </main>
    </div>
  )
}
