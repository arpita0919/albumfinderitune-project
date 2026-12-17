import { useEffect, useRef, useState } from 'react'
import { css, inkOn, labelCanvas, pageTint, useArt } from '../lib/art'
import { formatDuration, lookupTracks, spotifySearchUrl } from '../lib/itunes'

function DiscFace({ album, color }) {
  const ref = useRef(null)
  useEffect(() => {
    const c = ref.current
    if (!c || !color) return
    const ctx = c.getContext('2d')
    ctx.clearRect(0, 0, c.width, c.height)
    // vinyl
    const C = c.width / 2
    ctx.fillStyle = '#131313'
    ctx.beginPath()
    ctx.arc(C, C, C - 1, 0, Math.PI * 2)
    ctx.fill()
    for (let r = C * 0.38; r < C * 0.97; r += 2) {
      ctx.strokeStyle = `rgba(255,255,255,${0.025 + ((r * 7919) % 13) / 300})`
      ctx.beginPath()
      ctx.arc(C, C, r, 0, Math.PI * 2)
      ctx.stroke()
    }
    const label = C * (0.33 / 0.92)
    ctx.drawImage(labelCanvas(album, color), C - label, C - label, label * 2, label * 2)
  }, [album, color])
  return <canvas ref={ref} width={900} height={900} className="vinyl-face" />
}

function usePreviewPlayer() {
  const audio = useRef(null)
  const raf = useRef(0)
  const bar = useRef(null) // progress bar of the current track, driven outside React
  const [playing, setPlaying] = useState(null)
  const [paused, setPaused] = useState(true)

  useEffect(() => {
    const a = new Audio()
    a.preload = 'none'
    audio.current = a
    // writes the bar directly: a setState here would re-render the whole page every frame
    const tick = () => {
      if (bar.current) bar.current.style.transform = `scaleX(${a.duration ? a.currentTime / a.duration : 0})`
      raf.current = requestAnimationFrame(tick)
    }
    const onPlay = () => {
      setPaused(false)
      cancelAnimationFrame(raf.current)
      raf.current = requestAnimationFrame(tick)
    }
    const onPause = () => {
      setPaused(true)
      cancelAnimationFrame(raf.current)
    }
    const onEnded = () => setPlaying(null)
    a.addEventListener('play', onPlay)
    a.addEventListener('pause', onPause)
    a.addEventListener('ended', onEnded)
    return () => {
      cancelAnimationFrame(raf.current)
      a.pause()
      a.removeAttribute('src')
      a.removeEventListener('play', onPlay)
      a.removeEventListener('pause', onPause)
      a.removeEventListener('ended', onEnded)
    }
  }, [])

  const toggle = (track) => {
    const a = audio.current
    if (!a || !track.preview) return
    if (playing === track.id) {
      if (a.paused) a.play().catch(() => {})
      else a.pause()
      return
    }
    a.src = track.preview
    setPlaying(track.id)
    a.play().catch(() => setPaused(true))
  }
  const stop = () => audio.current?.pause()

  return { playing, paused, bar, toggle, stop }
}

export default function ReleasePage({ album, theme, phase, onBack, overlayRef }) {
  const art = useArt(album)
  const [tracks, setTracks] = useState({ id: null, list: [], status: 'loading' })
  const player = usePreviewPlayer()
  const rootRef = useRef(null)

  useEffect(() => {
    const ctrl = new AbortController()
    lookupTracks(album.id, ctrl.signal)
      .then((list) => setTracks({ id: album.id, list, status: list.length ? 'ready' : 'empty' }))
      .catch((e) => {
        if (e.name !== 'AbortError') setTracks({ id: album.id, list: [], status: 'error' })
      })
    return () => ctrl.abort()
  }, [album.id])

  useEffect(() => {
    if (phase === 'release') rootRef.current?.focus({ preventScroll: true })
    if (phase === 'closing') player.stop()
  }, [phase]) // eslint-disable-line react-hooks/exhaustive-deps

  const list = tracks.id === album.id ? tracks.list : []
  const status = tracks.id === album.id ? tracks.status : 'loading'
  const totalMs = list.reduce((s, t) => s + t.ms, 0)
  const multiDisc = list.some((t) => t.disc > 1)
  const color = art?.color ?? [128, 128, 128]
  const tint = pageTint(color, theme)
  const ink = inkOn(tint)
  const spinning = player.playing && !player.paused

  return (
    <div
      ref={(el) => {
        overlayRef.current = el
        rootRef.current = el
      }}
      tabIndex={-1}
      className={`release is-${phase}`}
      style={{ '--accent': css(color), '--ink': css(ink) }}
      role="dialog"
      aria-modal="true"
      aria-label={`${album.title} by ${album.artist}`}
      aria-hidden={phase !== 'release'}
      inert={phase !== 'release'}
    >
      <div className="release-inner">
        <header className="release-top">
          <button type="button" className="pill mono" onClick={onBack}>
            ← Back to Shelf
          </button>
          <span className="mono muted">
            Albify <span className="rule" /> AF-{album.catalog}
          </span>
        </header>

        <div className="release-grid">
          <section className="release-info">
            <p className="mono eyebrow">
              <span className="dot" /> {album.genre} · {album.year}
            </p>
            <p className="release-artist">{album.artist}</p>
            <h2 className="release-title">{album.title}</h2>
            <p className="mono facts">
              {status === 'ready'
                ? `${list.length} tracks / ${Math.round(totalMs / 60000)} min / 30s previews`
                : `${album.trackCount} tracks`}
            </p>

            <div className="actions">
              <a className="pill solid" href={spotifySearchUrl(album.artist, album.title)} target="_blank" rel="noreferrer">
                Open in Spotify <span aria-hidden="true">↗</span>
              </a>
              {album.appleUrl && (
                <a className="pill" href={album.appleUrl} target="_blank" rel="noreferrer">
                  Apple Music <span aria-hidden="true">↗</span>
                </a>
              )}
            </div>

            <ol className="tracks" aria-busy={status === 'loading'}>
              {status === 'loading' &&
                Array.from({ length: Math.min(album.trackCount || 6, 8) }, (_, i) => (
                  <li key={i} className="track skeleton">
                    <span className="mono num">{String(i + 1).padStart(2, '0')}</span>
                    <span className="bar" style={{ width: `${40 + ((i * 37) % 45)}%` }} />
                  </li>
                ))}
              {status === 'error' && <li className="track-note">Couldn’t load the tracklist. Try again in a moment.</li>}
              {status === 'empty' && <li className="track-note">No tracks listed for this release.</li>}
              {list.map((t, i) => {
                const isCurrent = player.playing === t.id
                const showDisc = multiDisc && (i === 0 || list[i - 1].disc !== t.disc)
                return (
                  <li key={t.id} className="track-wrap">
                    {showDisc && <p className="mono disc-label">Disc {t.disc}</p>}
                    <button
                      type="button"
                      className={`track ${isCurrent ? 'is-current' : ''} ${isCurrent && !player.paused ? 'is-playing' : ''}`}
                      onClick={() => player.toggle(t)}
                      disabled={!t.preview}
                      aria-label={`${isCurrent && !player.paused ? 'Pause' : 'Play'} preview of ${t.name}`}
                    >
                      <span className="mono num">
                        <span className="num-text">{String(t.number).padStart(2, '0')}</span>
                        <span className="num-icon" aria-hidden="true">
                          {isCurrent && !player.paused ? '❚❚' : '▶'}
                        </span>
                      </span>
                      <span className="name">
                        {t.name}
                        {t.artist !== album.artist && <span className="feat"> — {t.artist}</span>}
                      </span>
                      <span className="mono dur">{formatDuration(t.ms)}</span>
                      {isCurrent && <span ref={player.bar} className="progress" />}
                    </button>
                  </li>
                )
              })}
            </ol>
            {album.copyright && <p className="mono copyright">{album.copyright}</p>}
          </section>

          <figure className={`release-art ${spinning ? 'is-spinning' : ''}`}>
            <div className="vinyl">{art && <DiscFace album={album} color={art.color} />}</div>
            <div className="cover">{art?.img && <img src={album.artwork} alt={`${album.title} cover art`} />}</div>
          </figure>
        </div>
      </div>
    </div>
  )
}
