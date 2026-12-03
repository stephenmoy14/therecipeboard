import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import {
  addComment, cookbookNames, deleteComment, editComment, listComments, timeAgo, type Comment, type Thread,
} from '../lib/comments'
import { cookbookIdsForRecipe } from '../lib/cookbooks'
import { useCookbooks } from '../lib/CookbooksProvider'
import type { ProfileCard, Recipe } from '../lib/types'
import { Avatar } from './Avatar'
import { SignInPrompt } from './PublicLayout'
import { ReportButton } from './ReportButton'
import { toast } from './Toast'

// Which discussions you can see for this recipe: each cookbook of yours that
// holds it, any public cookbook you came from, and the public thread.
function useThreads(recipe: Recipe): Thread[] | null {
  const { cookbooks } = useCookbooks()
  const [params] = useSearchParams()
  const fromCookbook = params.get('cookbook')
  const [threads, setThreads] = useState<Thread[] | null>(null)

  useEffect(() => {
    if (!cookbooks) return
    let cancelled = false
    ;(async () => {
      const containing = await cookbookIdsForRecipe(recipe.id)
      const mine = cookbooks.filter((c) => containing.has(c.id))
      const mineIds = new Set(mine.map((c) => c.id))
      const extraIds = fromCookbook && containing.has(fromCookbook) && !mineIds.has(fromCookbook) ? [fromCookbook] : []
      const extra = await cookbookNames(extraIds)

      const list: Thread[] = mine.map((c) => ({ cookbookId: c.id, label: c.name, isPublic: c.is_public }))
      for (const id of extraIds) if (extra[id]?.is_public) list.push({ cookbookId: id, label: extra[id].name, isPublic: true })
      if (recipe.visibility === 'public') list.push({ cookbookId: null, label: 'Public', isPublic: true })

      // Open the cookbook you came from first.
      list.sort((a, b) => Number(b.cookbookId === fromCookbook) - Number(a.cookbookId === fromCookbook))
      if (!cancelled) setThreads(list)
    })().catch((e: Error) => toast(e.message, 'error'))
    return () => {
      cancelled = true
    }
  }, [cookbooks, recipe.id, recipe.visibility, fromCookbook])

  return threads
}

export function Comments({ recipe }: { recipe: Recipe }) {
  const threads = useThreads(recipe)
  const [active, setActive] = useState(0)

  useEffect(() => setActive(0), [threads])

  if (!threads) return null

  return (
    <section className="comments">
      <h2>Comments</h2>
      {threads.length === 0 ? (
        <p className="muted">
          Comments happen inside cookbooks. Add this recipe to a shared cookbook to talk about it with family
          {recipe.visibility === 'private' ? ', or make it public for a public discussion' : ''}.
        </p>
      ) : (
        <>
          {threads.length > 1 && (
            <div className="tabs" role="tablist">
              {threads.map((t, i) => (
                <button key={t.cookbookId ?? 'public'} role="tab" aria-selected={i === active}
                  className={i === active ? 'active' : ''} onClick={() => setActive(i)}>
                  {t.label}
                </button>
              ))}
            </div>
          )}
          <ThreadView key={threads[active].cookbookId ?? 'public'} recipe={recipe} thread={threads[active]} />
        </>
      )}
    </section>
  )
}

function ThreadView({ recipe, thread }: { recipe: Recipe; thread: Thread }) {
  const { user } = useAuth()
  const [comments, setComments] = useState<Comment[] | null>(null)
  const [authors, setAuthors] = useState<Record<string, ProfileCard>>({})
  const [body, setBody] = useState('')
  const [posting, setPosting] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editBody, setEditBody] = useState('')

  const load = useCallback(async () => {
    try {
      const res = await listComments(recipe.id, thread.cookbookId)
      setComments(res.comments)
      setAuthors(res.authors)
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error')
    }
  }, [recipe.id, thread.cookbookId])

  useEffect(() => {
    load()
  }, [load])

  const userId = user?.id ?? null

  async function post(e: FormEvent) {
    e.preventDefault()
    if (!userId) return
    const text = body.trim()
    if (!text) return
    setPosting(true)
    try {
      await addComment(recipe.id, thread.cookbookId, userId, text)
      setBody('')
      await load()
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error')
    } finally {
      setPosting(false)
    }
  }

  async function saveEdit(id: string) {
    const text = editBody.trim()
    if (!text) return
    try {
      await editComment(id, text)
      setEditingId(null)
      await load()
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  async function remove(c: Comment) {
    if (!confirm('Delete this comment?')) return
    try {
      await deleteComment(c.id)
      await load()
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  return (
    <div className="thread">
      <p className="muted hint thread-scope">
        {thread.cookbookId === null
          ? 'Public — anyone can read these comments.'
          : thread.isPublic
            ? `In ${thread.label}, a public cookbook — anyone can read these comments.`
            : `Only members of ${thread.label} can see these comments.`}
      </p>

      {comments === null && <p className="muted">Loading…</p>}
      {comments?.length === 0 && <p className="muted">No comments yet. Share a tip, a memory, or how it turned out.</p>}

      <ul className="comment-list">
        {comments?.map((c) => {
          const author = authors[c.author_id]
          const mine = c.author_id === userId
          const edited = new Date(c.updated_at).getTime() - new Date(c.created_at).getTime() > 5000
          return (
            <li key={c.id} className="comment">
              <Avatar name={author?.display_name ?? ''} url={author?.avatar_url} size={32} />
              <div className="comment-main">
                <div className="comment-head">
                  <strong>{author?.display_name ?? 'Someone'}</strong>
                  <span className="muted">{timeAgo(c.created_at)}{edited && ' · edited'}</span>
                </div>
                {editingId === c.id ? (
                  <div className="stack comment-edit">
                    <textarea rows={3} value={editBody} onChange={(e) => setEditBody(e.target.value)} maxLength={2000} autoFocus />
                    <div className="row">
                      <button className="btn btn-small btn-primary" onClick={() => saveEdit(c.id)}>Save</button>
                      <button className="btn btn-small" onClick={() => setEditingId(null)}>Cancel</button>
                    </div>
                  </div>
                ) : (
                  <p className="comment-body">{c.body}</p>
                )}
                {editingId !== c.id && userId && (
                  <div className="comment-actions">
                    {mine && <button className="link-btn" onClick={() => { setEditingId(c.id); setEditBody(c.body) }}>Edit</button>}
                    {(mine || recipe.owner_id === userId) && <button className="link-btn" onClick={() => remove(c)}>Delete</button>}
                    {!mine && <ReportButton type="comment" id={c.id} />}
                  </div>
                )}
              </div>
            </li>
          )
        })}
      </ul>

      {!userId ? (
        <div className="row"><SignInPrompt>Sign in to comment</SignInPrompt></div>
      ) : (
      <form onSubmit={post} className="comment-form">
        <textarea rows={2} value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000}
          placeholder={thread.isPublic ? 'Add a public comment…' : `Comment in ${thread.label}…`} aria-label="Write a comment" />
        <button className="btn btn-primary" disabled={posting || !body.trim()}>{posting ? 'Posting…' : 'Post'}</button>
      </form>
      )}
    </div>
  )
}
