import { CookbookCard } from '../components/CookbookCard'
import { useCookbooks } from '../lib/CookbooksProvider'
import { useSignedUrls } from '../lib/useSignedUrls'

export function SharedPage() {
  const { cookbooks, error } = useCookbooks()
  const shared = (cookbooks ?? []).filter((c) => c.role !== 'owner')
  const urls = useSignedUrls(shared.map((c) => c.cover_thumb))

  return (
    <section className="page">
      <div className="page-header">
        <h1>Shared With Me</h1>
      </div>

      {error && <p className="error">{error}</p>}
      {!cookbooks && !error && <p className="muted">Loading…</p>}

      {cookbooks && shared.length === 0 && (
        <div className="empty">
          <h2>Nothing shared yet</h2>
          <p className="muted">
            When someone sends you an invite link to their cookbook, it shows up here.
            Their recipes also appear in All Recipes.
          </p>
        </div>
      )}

      {shared.length > 0 && (
        <div className="grid">
          {shared.map((c) => (
            <CookbookCard key={c.id} cookbook={c} coverUrl={c.cover_thumb ? urls[c.cover_thumb] : undefined} />
          ))}
        </div>
      )}
    </section>
  )
}
