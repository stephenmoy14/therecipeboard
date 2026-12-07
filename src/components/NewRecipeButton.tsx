import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Icon, type IconName } from './Icon'
import { Modal } from './Modal'

const OPTIONS: { icon: IconName; title: string; hint: string; to: string }[] = [
  { icon: 'edit', title: 'Write it yourself', hint: 'Type in the ingredients and steps', to: '/recipes/new' },
  { icon: 'camera', title: 'Photo or screenshot', hint: 'A recipe card, cookbook page or screenshot', to: '/recipes/import?tab=scan' },
  { icon: 'link', title: 'From a website', hint: 'Paste a link to a recipe', to: '/recipes/import?tab=link' },
  { icon: 'file', title: 'Paste text or a Google Doc', hint: 'From an email, a note or a doc', to: '/recipes/import?tab=paste' },
]

// "+ New recipe" asks how you want to start.
export function NewRecipeButton({ className = 'btn btn-primary', label = 'New recipe' }: { className?: string; label?: string }) {
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()

  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        <Icon name="plus" />
        <span className="btn-label">{label}</span>
      </button>
      {open && (
        <Modal title="New recipe" onClose={() => setOpen(false)}>
          <div className="choice-list">
            {OPTIONS.map((o) => (
              <button key={o.to} type="button" className="choice" onClick={() => { setOpen(false); navigate(o.to) }}>
                <span className="choice-icon"><Icon name={o.icon} size={22} /></span>
                <span>
                  <strong>{o.title}</strong>
                  <span className="muted block">{o.hint}</span>
                </span>
              </button>
            ))}
          </div>
        </Modal>
      )}
    </>
  )
}
