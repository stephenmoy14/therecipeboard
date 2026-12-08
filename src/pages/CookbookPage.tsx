import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { AddRecipesModal } from '../components/AddRecipesModal'
import { Avatar } from '../components/Avatar'
import { MembersModal } from '../components/MembersModal'
import { Modal } from '../components/Modal'
import { PublicToggleModal } from '../components/PublicToggleModal'
import { Icon } from '../components/Icon'
import { IconButton, Menu, MenuItem, MenuLink } from '../components/Menu'
import { ReportButton } from '../components/ReportButton'
import { adminUnpublish, useIsAdmin } from '../lib/moderation'
import { RecipeCard, coverThumbPath } from '../components/RecipeCard'
import { toast } from '../components/Toast'
import {
  ROLE_LABEL, canContribute, canManage, canMoveLink, canRemoveLink, createSection, deleteCookbook, deleteSection,
  getCookbook, moveLinkToSection, removeLink, renameSection, reorderSections, updateCookbook,
  type CookbookDetail, type CookbookLink, type Section,
} from '../lib/cookbooks'
import { useCookbooks } from '../lib/CookbooksProvider'
import { getProfileCards } from '../lib/recipes'
import type { ProfileCard } from '../lib/types'
import { useSignedUrls } from '../lib/useSignedUrls'

export function CookbookPage() {
  const { id } = useParams()
  const { user } = useAuth()
  const { refresh: refreshSidebar } = useCookbooks()
  const navigate = useNavigate()

  const [detail, setDetail] = useState<CookbookDetail | null | undefined>(undefined)
  const [owners, setOwners] = useState<Record<string, ProfileCard>>({})
  const [error, setError] = useState<string | null>(null)
  // false = closed; otherwise the section new recipes go into (null = Other)
  const [adding, setAdding] = useState<false | { sectionId: string | null }>(false)
  const [naming, setNaming] = useState<null | { section: Section | null }>(null)
  const [editing, setEditing] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [togglingPublic, setTogglingPublic] = useState(false)
  const isAdmin = useIsAdmin()

  const load = useCallback(async () => {
    if (!id) return
    try {
      const d = await getCookbook(id, user?.id ?? null)
      setDetail(d)
      if (d) {
        const ownerIds = d.links.map((l) => l.recipes?.owner_id).filter((x): x is string => !!x && x !== user?.id)
        if (ownerIds.length) setOwners(await getProfileCards(ownerIds))
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [id, user])

  useEffect(() => {
    setDetail(undefined)
    load()
  }, [load])

  const available = useMemo(() => (detail?.links ?? []).filter((l) => l.recipes), [detail])
  const urls = useSignedUrls(available.map((l) => coverThumbPath(l.recipes!)))
  const existing = useMemo(
    () => new Set((detail?.links ?? []).map((l) => l.recipe_id).filter((x): x is string => !!x)),
    [detail],
  )

  if (error) return <section className="page"><p className="error">{error}</p></section>
  if (detail === undefined) return <p className="muted page">Loading…</p>
  if (detail === null) {
    return (
      <section className="page">
        <h1>Cookbook not available</h1>
        <p className="muted">It may have been deleted or made private, or you're not a member.</p>
        <Link to={user ? '/cookbooks' : '/explore'} className="btn">{user ? 'Back to cookbooks' : 'Browse Explore'}</Link>
      </section>
    )
  }

  const { cookbook, role, members, links, memberCount, owner, sections } = detail
  const userId = user?.id ?? ''

  // Recipes grouped by section, in section order; the rest under "Other".
  const sectionIds = new Set(sections.map((sec) => sec.id))
  const groups: { section: Section | null; links: CookbookLink[] }[] = [
    ...sections.map((sec) => ({ section: sec, links: links.filter((l) => l.section_id === sec.id) })),
    { section: null, links: links.filter((l) => !l.section_id || !sectionIds.has(l.section_id)) },
  ]

  async function moveSection(index: number, delta: number) {
    const next = [...sections]
    const target = index + delta
    if (target < 0 || target >= next.length) return
    ;[next[index], next[target]] = [next[target], next[index]]
    try {
      await reorderSections(next)
      await load()
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error')
    }
  }

  async function removeSection(section: Section) {
    if (!confirm(`Delete the section "${section.name}"? Its recipes stay in the cookbook, under Other.`)) return
    try {
      await deleteSection(section.id)
      await load()
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error')
    }
  }

  async function moveTo(link: CookbookLink, sectionId: string | null) {
    try {
      await moveLinkToSection(link.id, sectionId)
      await load()
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error')
    }
  }

  function renderLink(link: CookbookLink) {
    const r = link.recipes
    const removable = canRemoveLink(link, role, userId)
    const movable = sections.length > 0 && canMoveLink(link, role, userId)
    if (!r) {
      return (
        <div key={link.id} className="card card-gone">
          <div className="card-photo"><span className="card-photo-empty" aria-hidden="true"><Icon name="ban" size={34} /></span></div>
          <div className="card-body">
            <h3>No longer available</h3>
            <p className="muted card-byline">The owner deleted it or made it private.</p>
            {removable && <button className="link-btn" onClick={() => remove(link)}>Remove from cookbook</button>}
          </div>
        </div>
      )
    }
    const path = coverThumbPath(r)
    return (
      <div key={link.id} className="card-wrap">
        <RecipeCard recipe={r} photoUrl={path ? urls[path] : undefined} fromCookbook={cookbook.id}
          byline={r.owner_id !== userId ? owners[r.owner_id]?.display_name : undefined} />
        {removable && (
          <button className="card-remove" onClick={() => remove(link)} aria-label={`Remove ${r.title} from this cookbook`}
            title="Remove from cookbook"><Icon name="x" size={16} /></button>
        )}
        {movable && (
          <select className="card-section" value={link.section_id && sectionIds.has(link.section_id) ? link.section_id : ''}
            onChange={(e) => moveTo(link, e.target.value || null)} aria-label={`Section for ${r.title}`}>
            {sections.map((sec) => <option key={sec.id} value={sec.id}>{sec.name}</option>)}
            <option value="">Other</option>
          </select>
        )}
      </div>
    )
  }

  async function remove(link: CookbookLink) {
    try {
      await removeLink(link.id)
      toast(link.recipes ? `Removed "${link.recipes.title}"` : 'Removed')
      await Promise.all([load(), refreshSidebar()])
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error')
    }
  }

  async function onDelete() {
    if (!confirm(`Delete the cookbook "${cookbook.name}"? The recipes in it are not deleted.`)) return
    try {
      await deleteCookbook(cookbook.id)
      await refreshSidebar()
      navigate('/cookbooks')
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error')
    }
  }

  return (
    <section className="page">
      <header className="cookbook-header">
        <div>
          <h1>{cookbook.name}</h1>
          {cookbook.description && <p className="cookbook-description">{cookbook.description}</p>}
          <div className="cookbook-meta">
            {role ? (
              <>
                <span className="avatars" role="button" tabIndex={0} onClick={() => setSharing(true)}
                  title={members.map((m) => m.card?.display_name).filter(Boolean).join(', ')}>
                  {members.slice(0, 5).map((m) => (
                    <Avatar key={m.user_id} name={m.card?.display_name ?? ''} url={m.card?.avatar_url} size={28} />
                  ))}
                </span>
                <span className="muted">
                  {members.length === 1 ? 'Only you' : `${members.length} members`}
                  {' · '}{available.length} {available.length === 1 ? 'recipe' : 'recipes'}
                  {role !== 'owner' && <> · You're a {ROLE_LABEL[role].toLowerCase()}</>}
                </span>
              </>
            ) : (
              <>
                {owner && (
                  <span className="row">
                    <Avatar name={owner.display_name} url={owner.avatar_url} size={28} />
                    {owner.has_profile_page
                      ? <Link to={`/people/${cookbook.owner_id}`} className="link">by {owner.display_name}</Link>
                      : <span>by {owner.display_name}</span>}
                  </span>
                )}
                <span className="muted">
                  {memberCount} {memberCount === 1 ? 'member' : 'members'}
                  {' · '}{available.length} {available.length === 1 ? 'recipe' : 'recipes'}
                </span>
              </>
            )}
            <span className="badge">{cookbook.is_public ? 'Public' : 'Private'}</span>
          </div>
        </div>
        <div className="header-actions">
          {canContribute(role) && (
            <button className="btn btn-primary" onClick={() => setAdding({ sectionId: null })}>
              <Icon name="plus" />
              <span>Add recipes</span>
            </button>
          )}
          {role && (
            <IconButton icon={canManage(role) ? 'share' : 'users'} compact onClick={() => setSharing(true)}>
              {canManage(role) ? 'Share' : 'Members'}
            </IconButton>
          )}
          <Menu>
            {canManage(role) && <MenuItem icon="plus" onClick={() => setNaming({ section: null })}>Add section</MenuItem>}
            {canManage(role) && <MenuItem icon="edit" onClick={() => setEditing(true)}>Edit name and description</MenuItem>}
            {canManage(role) && (
              <MenuItem icon={cookbook.is_public ? 'lock' : 'globe'} onClick={() => setTogglingPublic(true)}>
                {cookbook.is_public ? 'Make private' : 'Make public'}
              </MenuItem>
            )}
            {available.length > 0 && <MenuLink icon="print" to={`/cookbooks/${cookbook.id}/print`}>Print or save as PDF</MenuLink>}
            {user && !role && cookbook.is_public && <ReportButton type="cookbook" id={cookbook.id} variant="menu" />}
            {isAdmin && role !== 'owner' && cookbook.is_public && (
              <MenuItem icon="shield" danger onClick={async () => {
                if (!confirm('Make this cookbook private? Its members keep it.')) return
                try {
                  await adminUnpublish('cookbook', cookbook.id)
                  toast('Made private')
                  await load()
                } catch (e) {
                  toast(e instanceof Error ? e.message : String(e), 'error')
                }
              }}>Make private (admin)</MenuItem>
            )}
            {role === 'owner' && <MenuItem icon="trash" danger onClick={onDelete}>Delete cookbook</MenuItem>}
          </Menu>
        </div>
      </header>

      {links.length === 0 ? (
        <div className="empty">
          <h2>This cookbook is empty</h2>
          <p className="muted">{canContribute(role) ? 'Add your own recipes, or public ones from Explore.' : 'Nothing has been added yet.'}</p>
          {canContribute(role) && (
            <button className="btn btn-primary" onClick={() => setAdding({ sectionId: null })}>
              <Icon name="plus" /><span>Add recipes</span>
            </button>
          )}
        </div>
      ) : null}

      {(links.length > 0 || sections.length > 0) && (
        <>
          {(sections.length > 0 || canManage(role)) && (
            <nav className="section-jump" aria-label="Sections">
              {sections.length > 0 && groups.map(({ section, links: inSection }) =>
                section || inSection.length ? (
                  <a key={section?.id ?? 'other'} href={`#section-${section?.id ?? 'other'}`} className="chip">
                    {section?.name ?? 'Other'}<span className="chip-count">{inSection.filter((l) => l.recipes).length}</span>
                  </a>
                ) : null,
              )}
              {canManage(role) && (
                <button className="chip chip-add" onClick={() => setNaming({ section: null })}>
                  <Icon name="plus" size={14} /> Section
                </button>
              )}
            </nav>
          )}

          {groups.map(({ section, links: inSection }, gi) => {
            if (!section && !inSection.length) return null
            const showHeader = sections.length > 0
            return (
              <div key={section?.id ?? 'other'} id={`section-${section?.id ?? 'other'}`} className="cookbook-section">
                {showHeader && (
                  <div className="section-head">
                    <h2>{section?.name ?? 'Other'}</h2>
                    <span className="muted">{inSection.filter((l) => l.recipes).length}</span>
                    <div className="section-tools">
                      {canContribute(role) && (
                        <button className="btn btn-small" onClick={() => setAdding({ sectionId: section?.id ?? null })}
                          title={`Add recipes to ${section?.name ?? 'Other'}`}>
                          <Icon name="plus" size={16} /><span>Add</span>
                        </button>
                      )}
                      {section && canManage(role) && (
                        <>
                          <button className="btn btn-icon btn-small" onClick={() => setNaming({ section })} title="Rename section" aria-label={`Rename ${section.name}`}>
                            <Icon name="edit" size={16} />
                          </button>
                          <button className="btn btn-icon btn-small" disabled={gi === 0} onClick={() => moveSection(gi, -1)} title="Move up" aria-label={`Move ${section.name} up`}>
                            <Icon name="up" size={16} />
                          </button>
                          <button className="btn btn-icon btn-small" disabled={gi === sections.length - 1} onClick={() => moveSection(gi, 1)} title="Move down" aria-label={`Move ${section.name} down`}>
                            <Icon name="down" size={16} />
                          </button>
                          <button className="btn btn-icon btn-small btn-danger" onClick={() => removeSection(section)} title="Delete section" aria-label={`Delete ${section.name}`}>
                            <Icon name="trash" size={16} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}
                {inSection.length === 0 ? (
                  <p className="muted">No recipes here yet.</p>
                ) : (
                  <div className="grid">{inSection.map(renderLink)}</div>
                )}
              </div>
            )
          })}
        </>
      )}

      {naming && (
        <SectionNameModal section={naming.section} onClose={() => setNaming(null)}
          onSave={async (name) => {
            if (naming.section) await renameSection(naming.section.id, name)
            else await createSection(cookbook.id, name, sections.length)
            await load()
          }} />
      )}
      {adding && (
        <AddRecipesModal cookbook={cookbook} existing={existing} onClose={() => setAdding(false)}
          sections={sections} initialSectionId={adding.sectionId}
          onAdded={() => { load(); refreshSidebar(); toast('Added to cookbook') }} />
      )}
      {togglingPublic && user && (
        <PublicToggleModal detail={detail} userId={user.id} onClose={() => setTogglingPublic(false)}
          onDone={async () => { await Promise.all([load(), refreshSidebar()]) }} />
      )}
      {sharing && (
        <MembersModal detail={detail} onClose={() => setSharing(false)}
          onChanged={async () => { await Promise.all([load(), refreshSidebar()]) }} />
      )}
      {editing && (
        <EditCookbookModal name={cookbook.name} description={cookbook.description ?? ''} onClose={() => setEditing(false)}
          onSave={async (name, description) => {
            await updateCookbook(cookbook.id, { name, description: description || null })
            await Promise.all([load(), refreshSidebar()])
          }} />
      )}
    </section>
  )
}

function EditCookbookModal({ name: initialName, description: initialDescription, onClose, onSave }: {
  name: string
  description: string
  onClose: () => void
  onSave: (name: string, description: string) => Promise<void>
}) {
  const [name, setName] = useState(initialName)
  const [description, setDescription] = useState(initialDescription)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    setSaving(true)
    try {
      await onSave(name.trim(), description.trim())
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setSaving(false)
    }
  }

  return (
    <Modal title="Edit cookbook" onClose={onClose}>
      <form onSubmit={submit} className="stack">
        <label className="field">
          <span>Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required autoFocus />
        </label>
        <label className="field">
          <span>Description</span>
          <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        {error && <p className="error">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </Modal>
  )
}

function SectionNameModal({ section, onClose, onSave }: {
  section: Section | null
  onClose: () => void
  onSave: (name: string) => Promise<void>
}) {
  const [name, setName] = useState(section?.name ?? '')
  const [saving, setSaving] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    setSaving(true)
    try {
      await onSave(name.trim())
      onClose()
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error')
      setSaving(false)
    }
  }

  return (
    <Modal title={section ? 'Rename section' : 'New section'} onClose={onClose}>
      <form onSubmit={submit} className="stack">
        <label className="field">
          <span>Name</span>
          <input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} autoFocus required
            placeholder="Thanksgiving, Appetizers, Grandma's desserts…" />
        </label>
        {!section && <p className="muted hint">Everyone in the cookbook sees its sections. Recipes can be moved between them any time.</p>}
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={saving || !name.trim()}>{saving ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </Modal>
  )
}
