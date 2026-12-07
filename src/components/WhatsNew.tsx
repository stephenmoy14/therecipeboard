import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { lastSeen, loadActivity, markSeen, type Activity } from '../lib/activity'
import { timeAgo } from '../lib/comments'
import { useCookbooks } from '../lib/CookbooksProvider'
import type { ProfileCard } from '../lib/types'
import { Avatar } from './Avatar'

const COLLAPSED = 4

// Home-page feed of what family did lately in your shared cookbooks.
export function WhatsNew() {
  const { user } = useAuth()
  const { cookbooks } = useCookbooks()
  const [items, setItems] = useState<Activity[] | null>(null)
  const [people, setPeople] = useState<Record<string, ProfileCard>>({})
  const [expanded, setExpanded] = useState(false)
  const [seenAt] = useState(lastSeen)

  const cookbookKey = (cookbooks ?? []).map((c) => c.id).join('|')
  useEffect(() => {
    if (!user || !cookbooks) return
    loadActivity(user.id, cookbookKey ? cookbookKey.split('|') : [])
      .then((res) => {
        setItems(res.items)
        setPeople(res.people)
        if (res.items[0]) markSeen(res.items[0].at) // next visit only highlights newer things
      })
      .catch(() => setItems([]))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, cookbookKey])

  if (!items?.length) return null
  const names = Object.fromEntries((cookbooks ?? []).map((c) => [c.id, c.name]))
  const shown = expanded ? items : items.slice(0, COLLAPSED)

  function line(a: Activity) {
    const who = <strong>{people[a.actor]?.display_name ?? 'Someone'}</strong>
    switch (a.kind) {
      case 'recipe':
        return <>{who} added <Link to={`/recipes/${a.recipeId}?cookbook=${a.cookbookId}`}>{a.title}</Link> to {names[a.cookbookId] ?? 'a cookbook'}</>
      case 'comment':
        return <>{who} commented on <Link to={`/recipes/${a.recipeId}?cookbook=${a.cookbookId}`}>{a.title}</Link>: “{a.body.length > 80 ? `${a.body.slice(0, 80)}…` : a.body}”</>
      case 'member':
        return <>{who} joined <Link to={`/cookbooks/${a.cookbookId}`}>{names[a.cookbookId] ?? 'a cookbook'}</Link></>
      case 'made':
        return <>{who} made your <Link to={`/recipes/${a.recipeId}`}>{a.title}</Link> and shared a photo</>
    }
  }

  return (
    <section className="whats-new" aria-label="What's new">
      <h2>What's new</h2>
      <ul>
        {shown.map((a, i) => (
          <li key={i} className={seenAt && a.at > seenAt ? 'unseen' : ''}>
            <Avatar name={people[a.actor]?.display_name ?? ''} url={people[a.actor]?.avatar_url} size={28} />
            <span className="whats-new-text">{line(a)}</span>
            <span className="muted whats-new-time">{timeAgo(a.at)}</span>
          </li>
        ))}
      </ul>
      {items.length > COLLAPSED && (
        <button className="link-btn" onClick={() => setExpanded((v) => !v)}>
          {expanded ? 'Show less' : `Show ${items.length - COLLAPSED} more`}
        </button>
      )}
    </section>
  )
}
