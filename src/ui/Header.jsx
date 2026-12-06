import { useState } from 'react'

export default function Header({ albums, active, status, onSearch, hidden, theme, onToggleTheme }) {
  const [value, setValue] = useState('Daft Punk')
  const current = albums[active]

  return (
    <header className={`topbar ${hidden ? 'is-hidden' : ''}`}>
      <div className="brand mono">
        <span>Album Finder</span>
        <span className="muted">/ {String(albums.length).padStart(2, '0')} releases</span>
      </div>

      <div className="now mono" aria-live="polite">
        {current && (
          <>
            <span className="dot" />
            <span className="muted">On the platter</span>
            <span className="rule" />
            <span key={current.id} className="now-title">
              AF-{current.catalog} {current.title}
            </span>
          </>
        )}
      </div>

      <div className="tools">
        <form
          className="search"
          role="search"
          onSubmit={(e) => {
            e.preventDefault()
            const term = value.trim()
            if (term) onSearch(term)
          }}
        >
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <circle cx="8.5" cy="8.5" r="5.5" />
            <path d="m13 13 4 4" />
          </svg>
          <input
            aria-label="Search for an artist"
            placeholder="Search any artist"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            spellCheck={false}
            autoComplete="off"
          />
          <span className="mono kbd" aria-hidden="true">
            {status === 'loading' ? <span className="spinner" /> : '↵'}
          </span>
        </form>
        <button
          type="button"
          className="theme-toggle mono"
          onClick={onToggleTheme}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
        >
          <span className={theme === 'light' ? 'is-on' : ''}>Light</span>
          <span className="sep" aria-hidden="true">/</span>
          <span className={theme === 'dark' ? 'is-on' : ''}>Dark</span>
        </button>
      </div>
    </header>
  )
}
