import { useCallback, useEffect, useRef, useState } from 'react'
import { searchAlbums } from './lib/itunes'
import { loadArt } from './lib/art'
import Shelf from './scene/Shelf'
import Backdrop from './ui/Backdrop'
import { clamp, createMotion } from './scene/motion'
import Header from './ui/Header'
import Hud from './ui/Hud'
import ReleasePage from './ui/ReleasePage'

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
const THEME_BAR = { light: '#F2F2F2', dark: '#0C0C0E' }

function useTheme() {
  // index.html sets data-theme before first paint (saved choice, else system preference)
  const [theme, setTheme] = useState(() => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'))
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_BAR[theme])
    try {
      localStorage.setItem('af-theme', theme)
    } catch {
      /* storage unavailable (private mode) — theme still applies for this visit */
    }
  }, [theme])
  return [theme, () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))]
}

export default function App() {
  const [theme, toggleTheme] = useTheme()
  const [albums, setAlbums] = useState([])
  const [status, setStatus] = useState('loading')
  const [query, setQuery] = useState('Daft Punk')
  const [active, setActive] = useState(0)
  const [hovered, setHovered] = useState(-1)
  const [openAlbum, setOpenAlbum] = useState(null)
  const [phase, setPhase] = useState('shelf') // shelf → opening → release → closing → shelf
  const motion = useRef(null)
  motion.current ??= createMotion()
  const overlayRef = useRef(null)
  const stageRef = useRef(null)
  const tipRef = useRef(null)
  const searchCtrl = useRef(null)

  const runSearch = useCallback(async (term) => {
    searchCtrl.current?.abort()
    const ctrl = new AbortController()
    searchCtrl.current = ctrl
    setQuery(term)
    setStatus('loading')
    try {
      const list = await searchAlbums(term, ctrl.signal)
      list.forEach(loadArt) // start fetching covers right away
      const start = Math.floor((list.length - 1) / 2)
      Object.assign(motion.current, { o: Math.max(0, start), v: 0, target: null, count: list.length, hovered: -1 })
      setAlbums(list)
      setActive(Math.max(0, start))
      setStatus(list.length ? 'idle' : 'empty')
    } catch (e) {
      if (e.name !== 'AbortError') setStatus('error')
    }
  }, [])

  useEffect(() => {
    runSearch('Daft Punk')
    return () => searchCtrl.current?.abort()
  }, [runSearch])

  const goTo = useCallback((i) => {
    const m = motion.current
    if (!m.count) return
    m.target = clamp(i, 0, m.count - 1)
    m.v = 0
  }, [])

  const open = useCallback(
    (i) => {
      if (phase !== 'shelf' || !albums[i]) return
      const m = motion.current
      m.hovered = -1
      setHovered(-1)
      m.target = i
      m.pendingOpen = i
      setOpenAlbum(albums[i])
      setPhase('opening')
    },
    [phase, albums],
  )

  const back = useCallback(() => {
    if (phase !== 'release') return
    setPhase('closing')
    setTimeout(() => {
      motion.current.tTarget = 0
    }, reducedMotion ? 0 : 280)
  }, [phase])

  const onClosed = useCallback(() => {
    setPhase('shelf')
    setOpenAlbum(null)
    motion.current.target = null
  }, [])

  /* ---- drag + wheel on the stage ---- */
  useEffect(() => {
    const el = stageRef.current
    const m = motion.current
    let lastX = 0
    let lastT = 0
    let pointerId = null

    const onWheel = (e) => {
      e.preventDefault()
      if (m.t > 0 || m.pendingOpen != null) return
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
      const unit = e.deltaMode === 1 ? 33 : 1
      m.target = null
      m.v = clamp(m.v + delta * unit * 0.03, -28, 28)
    }
    const onDown = (e) => {
      if (m.t > 0 || m.pendingOpen != null || e.button !== 0) return
      pointerId = e.pointerId
      m.dragging = true
      m.target = null
      m.v = 0
      lastX = e.clientX
      lastT = performance.now()
      el.classList.add('is-dragging')
    }
    const onMove = (e) => {
      if (tipRef.current) tipRef.current.style.transform = `translate(${e.clientX + 16}px, ${e.clientY - 14}px)`
      if (!m.dragging || e.pointerId !== pointerId) return
      const now = performance.now()
      const dx = e.clientX - lastX
      const perItem = Math.max(56, el.clientWidth * 0.045)
      const step = -dx / perItem
      m.o += step
      const max = m.count - 1
      if (m.o < 0) m.o -= step * 0.6 // rubber band past the ends
      if (m.o > max) m.o -= step * 0.6
      const dt = Math.max(1, now - lastT) / 1000
      m.v = m.v * 0.6 + (step / dt) * 0.4
      lastX = e.clientX
      lastT = now
    }
    const onUp = (e) => {
      if (e.pointerId !== pointerId) return
      pointerId = null
      m.dragging = false
      if (performance.now() - lastT > 90) m.v = 0
      m.v = clamp(m.v, -14, 14)
      el.classList.remove('is-dragging')
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [])

  /* ---- keyboard ---- */
  useEffect(() => {
    const onKey = (e) => {
      const typing = e.target instanceof HTMLInputElement
      if (e.key === 'Escape') {
        if (phase === 'release') back()
        else if (typing) e.target.blur()
        return
      }
      if (typing || phase !== 'shelf') return
      if (e.key === 'ArrowLeft') goTo(active - 1)
      else if (e.key === 'ArrowRight') goTo(active + 1)
      else if (e.key === 'Enter' && e.target === document.body) open(active)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [phase, active, back, goTo, open])

  const onHover = useCallback((i, from) => {
    const m = motion.current
    if (i === -1 && from != null && m.hovered !== from) return
    if (m.t > 0) i = -1
    m.hovered = i
    setHovered(i)
  }, [])

  const tip = hovered >= 0 && phase === 'shelf' ? albums[hovered] : null
  const inShelf = phase === 'shelf'
  // the open album while diving / reading, otherwise whatever sits on the platter
  const cover = openAlbum ?? albums[active]
  const backdropSrc = albums.length ? cover?.artwork ?? null : undefined

  return (
    <main className={`app phase-${phase}`}>
      <Backdrop src={backdropSrc} view={phase === 'release' ? 'release' : 'shelf'} />
      <div className="foreground">
        <div ref={stageRef} className={`stage ${tip ? 'is-hovering' : ''}`}>
          <Shelf
            theme={theme}
            albums={albums}
            active={active}
            motion={motion}
            paused={phase === 'release'}
            overlayRef={overlayRef}
            stageRef={stageRef}
            reducedMotion={reducedMotion}
            onActive={setActive}
            onSelect={open}
            onHover={onHover}
            onOpened={() => setPhase('release')}
            onClosed={onClosed}
          />
        </div>

        <Header
          albums={albums}
          active={active}
          status={status}
          onSearch={runSearch}
          hidden={!inShelf}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
        <Hud
          albums={albums}
          active={active}
          status={status}
          query={query}
          onStep={(d) => goTo(active + d)}
          onPick={goTo}
          hidden={!inShelf}
        />

        <div ref={tipRef} className={`tip mono ${tip ? 'is-on' : ''}`} aria-hidden="true">
          {tip && `${tip.catalog} · ${tip.title}`}
        </div>

        {status === 'loading' && albums.length === 0 && <p className="loading mono">Pulling records from the archive…</p>}

        {openAlbum && <ReleasePage album={openAlbum} theme={theme} phase={phase} onBack={back} overlayRef={overlayRef} />}
      </div>
    </main>
  )
}
