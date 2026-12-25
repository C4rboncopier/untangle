import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from 'react'

export interface SearchItem {
  key: string
  label: string
  /** Quieter text after the label. Also searched. */
  detail?: string
  icon?: ReactNode
  end?: ReactNode
  /** Heading this item sits under. */
  section?: string
  onPick: () => void
}

/** A search box with a list below it, worked entirely from the keyboard or with the pointer. */
export function SearchList({
  items,
  label,
  placeholder,
  empty,
}: {
  items: readonly SearchItem[]
  label: string
  placeholder: string
  empty: string
}) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const listId = useId()
  const list = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLInputElement>(null)
  const found = useMemo(() => filterItems(items, query), [items, query])
  const current = Math.min(active, found.length - 1)

  // A dialog focuses its first field only once, and one list can follow another inside it.
  useEffect(() => box.current?.focus(), [])

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  })

  const keys = (e: React.KeyboardEvent) => {
    const go = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (go && found.length > 0) {
      e.preventDefault()
      setActive((current + go + found.length) % found.length)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      found[current]?.onPick()
    }
  }

  let section: string | undefined
  return (
    <div className="search">
      <input
        ref={box}
        type="text"
        role="combobox"
        aria-label={label}
        aria-expanded="true"
        aria-controls={listId}
        aria-activedescendant={found[current] ? `${listId}-${current}` : undefined}
        aria-autocomplete="list"
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setActive(0)
        }}
        onKeyDown={keys}
      />
      <div className="search-results" role="listbox" id={listId} aria-label={label} ref={list}>
        {found.length === 0 && <p className="quiet">{empty}</p>}
        {found.map((item, i) => {
          const heading = item.section !== section ? item.section : undefined
          section = item.section
          return (
            <div key={item.key} role="presentation">
              {heading && (
                <div className="list-heading" role="presentation">
                  {heading}
                </div>
              )}
              {/* biome-ignore lint/a11y/useKeyWithClickEvents: keys are handled on the search box */}
              <div
                id={`${listId}-${i}`}
                role="option"
                tabIndex={-1}
                aria-selected={i === current}
                className="menu-item"
                onPointerMove={() => setActive(i)}
                onClick={item.onPick}
              >
                {item.icon}
                <span>{item.label}</span>
                {item.detail && <span className="quiet">{item.detail}</span>}
                {item.end && <span className="menu-end">{item.end}</span>}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** Keeps items containing every word typed. Labels that start with the query come first. */
export function filterItems<T extends { label: string; detail?: string }>(
  items: readonly T[],
  query: string,
): T[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return [...items]
  const hits = items.filter((i) => {
    const text = `${i.label} ${i.detail ?? ''}`.toLowerCase()
    return words.every((w) => text.includes(w))
  })
  const first = (i: T) => (i.label.toLowerCase().startsWith(words[0]) ? 0 : 1)
  return hits.sort((a, b) => first(a) - first(b))
}
