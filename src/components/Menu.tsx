import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Icon, type IconName } from './Icon'

// "⋯" menu for less common actions. Its items stay mounted while closed, so an
// item that opens a dialog keeps working (dialogs render outside, see Modal).
export function Menu({ label = 'More actions', children }: { label?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className="menu" ref={root}>
      <button className="btn btn-icon" aria-haspopup="menu" aria-expanded={open} aria-label={label} title={label}
        onClick={() => setOpen((o) => !o)}>
        <Icon name="more" />
      </button>
      <div className={`menu-pop ${open ? 'open' : ''}`} role="menu" onClick={() => setOpen(false)}>
        {children}
      </div>
    </div>
  )
}

type ItemProps = { icon: IconName; children: ReactNode; danger?: boolean }

export function MenuItem({ icon, children, danger, onClick }: ItemProps & { onClick: () => void }) {
  return (
    <button type="button" role="menuitem" className={`menu-item ${danger ? 'danger' : ''}`} onClick={onClick}>
      <Icon name={icon} />
      <span>{children}</span>
    </button>
  )
}

export function MenuLink({ icon, children, to, danger }: ItemProps & { to: string }) {
  return (
    <Link to={to} role="menuitem" className={`menu-item ${danger ? 'danger' : ''}`}>
      <Icon name={icon} />
      <span>{children}</span>
    </Link>
  )
}

// A button with an icon and a label; on small screens `compact` keeps only the icon.
export function IconButton({ icon, children, onClick, className = '', compact = false, title, pressed, disabled }: {
  icon: IconName
  children: ReactNode
  onClick?: () => void
  className?: string
  compact?: boolean
  title?: string
  pressed?: boolean
  disabled?: boolean
}) {
  return (
    <button type="button" className={`btn ${compact ? 'btn-compact' : ''} ${className}`} onClick={onClick}
      title={title ?? (typeof children === 'string' ? children : undefined)}
      // When the label is hidden on small screens, the button still needs a name.
      aria-label={compact ? (title ?? (typeof children === 'string' ? children : undefined)) : undefined}
      aria-pressed={pressed} disabled={disabled}>
      <Icon name={icon} />
      <span className="btn-label">{children}</span>
    </button>
  )
}
