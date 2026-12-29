import { useMemo } from 'react'

function Timeline({ albums, active, onPick }) {
  const { min, span, years } = useMemo(() => {
    const times = albums.map((a) => a.time)
    const lo = new Date(Math.min(...times)).getFullYear()
    const hi = new Date(Math.max(...times)).getFullYear() + 1
    const ys = []
    for (let y = lo; y <= hi; y++) ys.push(y)
    return { min: Date.UTC(lo, 0, 1), span: Date.UTC(hi, 0, 1) - Date.UTC(lo, 0, 1), years: ys }
  }, [albums])

  const at = (t) => `${((t - min) / span) * 100}%`
  const step = years.length > 40 ? 5 : years.length > 20 ? 2 : 1
  const current = albums[active]

  return (
    <div className="timeline" role="group" aria-label="Release timeline">
      <div className="ticks">
        {Array.from({ length: (years.length - 1) * 4 + 1 }, (_, i) => (
          <span key={i} className={`tick ${i % 4 === 0 ? 'major' : ''}`} style={{ left: `${(i / ((years.length - 1) * 4)) * 100}%` }} />
        ))}
        {albums.map((a) => (
          <button
            key={a.id}
            type="button"
            className={`release-tick ${a.index === active ? 'is-active' : ''}`}
            style={{ left: at(a.time) }}
            onClick={() => onPick(a.index)}
            aria-label={`${a.title}, ${a.year}`}
          />
        ))}
        {current && <span className="marker" style={{ left: at(current.time) }} />}
      </div>
      <div className="years mono">
        {years.slice(0, -1).map((y, i) =>
          i % step === 0 ? (
            <span key={y} style={{ left: at(Date.UTC(y, 0, 1)) }}>
              {y % 5 === 0 || i === 0 ? y : `’${String(y).slice(2)}`}
            </span>
          ) : null,
        )}
      </div>
    </div>
  )
}

export default function Hud({ albums, active, status, query, onStep, onPick, hidden }) {
  const a = albums[active]
  return (
    <section className={`hud ${hidden ? 'is-hidden' : ''}`}>
      {status === 'empty' && <p className="hud-note" role="status">Nothing on the shelf for “{query}”. Try another artist.</p>}
      {status === 'error' && <p className="hud-note" role="status">The archive didn’t answer. Check your connection and search again.</p>}
      {a && (
        <>
          <div className="hud-row">
            <button type="button" className="arrow" onClick={() => onStep(-1)} disabled={active === 0} aria-label="Previous album">
              ←
            </button>
            <div className="caption" key={a.id}>
              <p className="mono eyebrow">
                <span className="dot" /> AF-{a.catalog} — {a.genre}
              </p>
              <h1>{a.title}</h1>
              <p className="byline">
                {a.artist}, {a.year}
              </p>
            </div>
            <button type="button" className="arrow" onClick={() => onStep(1)} disabled={active === albums.length - 1} aria-label="Next album">
              →
            </button>
          </div>
          <Timeline albums={albums} active={active} onPick={onPick} />
        </>
      )}
    </section>
  )
}
