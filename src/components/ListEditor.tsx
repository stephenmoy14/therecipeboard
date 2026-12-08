import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react'
import { linesToRows, newRow, type Row } from '../lib/ingredients'
import { Icon } from './Icon'

type Props = {
  rows: Row[]
  onChange: (rows: Row[]) => void
  itemLabel: string // "ingredient" | "step"
  placeholder: string
  allowSections?: boolean
  numbered?: boolean
  multiline?: boolean
}

// One row per ingredient or step. Enter adds the next row, Backspace on an
// empty row removes it, and pasting a whole list splits it into rows.
export function ListEditor({ rows, onChange, itemLabel, placeholder, allowSections = false, numbered = false, multiline = false }: Props) {
  const refs = useRef(new Map<string, HTMLInputElement | HTMLTextAreaElement>())
  const [focusId, setFocusId] = useState<string | null>(null)

  useEffect(() => {
    if (!focusId) return
    const el = refs.current.get(focusId)
    if (el) {
      el.focus()
      const end = el.value.length
      el.setSelectionRange(end, end)
    }
    setFocusId(null)
  }, [focusId, rows])

  const update = (id: string, text: string) => onChange(rows.map((r) => (r.id === id ? { ...r, text } : r)))

  function insertAfter(index: number, newRows: Row[]) {
    const next = [...rows]
    next.splice(index + 1, 0, ...newRows)
    onChange(next)
    setFocusId(newRows[newRows.length - 1].id)
  }

  function remove(index: number, focusPrevious = false) {
    const next = rows.filter((_, i) => i !== index)
    onChange(next)
    if (focusPrevious && index > 0) setFocusId(rows[index - 1].id)
  }

  function move(index: number, delta: number) {
    const target = index + delta
    if (target < 0 || target >= rows.length) return
    const next = [...rows]
    ;[next[index], next[target]] = [next[target], next[index]]
    onChange(next)
    setFocusId(next[target].id)
  }

  function onKeyDown(e: KeyboardEvent, index: number) {
    const row = rows[index]
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      insertAfter(index, [newRow()])
    } else if (e.key === 'Backspace' && row.text === '' && rows.length > 1) {
      e.preventDefault()
      remove(index, true)
    }
  }

  function onPaste(e: ClipboardEvent, index: number) {
    const text = e.clipboardData.getData('text')
    if (!text.includes('\n')) return // a single line pastes normally
    e.preventDefault()
    const pasted = linesToRows(text.split(/\r?\n/), allowSections)
    if (!pasted.length) return
    const next = [...rows]
    // Replace the row if it's empty, otherwise add below it.
    const replace = rows[index].text.trim() === ''
    next.splice(replace ? index : index + 1, replace ? 1 : 0, ...pasted)
    onChange(next)
    setFocusId(pasted[pasted.length - 1].id)
  }

  let n = 0
  return (
    <div className="list-editor">
      {rows.map((row, i) => {
        const isSection = row.kind === 'section'
        if (!isSection) n++
        const common = {
          ref: (el: HTMLInputElement | HTMLTextAreaElement | null) => {
            if (el) refs.current.set(row.id, el)
            else refs.current.delete(row.id)
          },
          value: row.text,
          onKeyDown: (e: KeyboardEvent) => onKeyDown(e, i),
          onPaste: (e: ClipboardEvent) => onPaste(e, i),
          'aria-label': isSection ? 'Section name' : `${itemLabel} ${n}`,
        }
        return (
          <div key={row.id} className={`list-row ${isSection ? 'list-section' : ''}`}>
            {isSection ? (
              <span className="list-marker" aria-hidden="true">§</span>
            ) : numbered ? (
              <span className="list-marker list-number" aria-hidden="true">{n}</span>
            ) : (
              <span className="list-marker" aria-hidden="true">•</span>
            )}
            {multiline && !isSection ? (
              <textarea {...common} rows={2} placeholder={n === 1 ? placeholder : ''}
                onChange={(e) => update(row.id, e.target.value)} />
            ) : (
              <input {...common} placeholder={isSection ? 'Section name, e.g. Crust' : n === 1 ? placeholder : ''}
                onChange={(e) => update(row.id, e.target.value)} />
            )}
            <div className="list-actions">
              <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up"><Icon name="up" size={16} /></button>
              <button type="button" onClick={() => move(i, 1)} disabled={i === rows.length - 1} aria-label="Move down"><Icon name="down" size={16} /></button>
              <button type="button" onClick={() => remove(i)} aria-label={isSection ? 'Remove section' : `Remove ${itemLabel}`}><Icon name="x" size={16} /></button>
            </div>
          </div>
        )
      })}
      <div className="row wrap list-add">
        <button type="button" className="btn btn-small" onClick={() => insertAfter(rows.length - 1, [newRow()])}>
          + Add {itemLabel}
        </button>
        {allowSections && (
          <button type="button" className="btn btn-small" onClick={() => {
            const section = newRow('section')
            insertAfter(rows.length - 1, [section, newRow()])
            setFocusId(section.id)
          }}>
            + Add section
          </button>
        )}
      </div>
    </div>
  )
}
