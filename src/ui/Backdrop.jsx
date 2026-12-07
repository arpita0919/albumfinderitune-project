import { useEffect, useRef, useState } from 'react'

const DEBOUNCE_MS = 150
const FADE_MS = 650

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

/**
 * Two stacked layers that crossfade between images: the incoming image is decoded
 * off-screen first, then written into the hidden layer, and only then faded in — so a
 * layer's image never changes while it is visible. Rapid changes (scrubbing, held arrow
 * keys) are debounced so only the album you land on commits.
 */
function useCrossfade(src) {
  const [state, setState] = useState({ layers: [undefined, undefined], front: 0 })
  const shown = useRef({ src: undefined, front: 0, at: 0 })

  useEffect(() => {
    if (src === shown.current.src) return
    let cancelled = false

    const run = async () => {
      await wait(DEBOUNCE_MS)
      if (cancelled) return

      let ready = src ?? null
      if (ready) {
        try {
          const img = new Image()
          img.crossOrigin = 'anonymous'
          img.decoding = 'async'
          img.src = ready
          await img.decode()
        } catch {
          ready = null // missing or broken art → plain base colour
        }
      }
      // let the previous crossfade finish before reusing its outgoing layer
      const since = performance.now() - shown.current.at
      if (since < FADE_MS) await wait(FADE_MS - since)
      if (cancelled) return

      const next = 1 - shown.current.front
      shown.current = { src, front: next, at: performance.now() }
      setState((s) => {
        const layers = [...s.layers]
        layers[next] = ready
        return { layers, front: next }
      })
    }
    run()
    return () => {
      cancelled = true
    }
  }, [src])

  return state
}

/**
 * The app-wide background: the current album's cover, sharp and recognisable, drifting on a
 * slow CSS-only Ken Burns loop. Mounted once at the app root, so it carries straight across
 * the shelf → release dive without resetting. React only re-renders it when the album
 * changes; the motion itself never touches JS.
 *
 * The shelf gets a radial vignette here; the release page brings its own directional scrim
 * (as its background, so the dive's clip-path reveals it), and the vignette fades out under it.
 */
export default function Backdrop({ src, view }) {
  const { layers, front } = useCrossfade(src)

  return (
    <div className={`cover-bg is-${view}`} aria-hidden="true">
      <div className="cover-bg-motion">
        {layers.map((img, i) => (
          <img
            key={i}
            src={img || undefined}
            alt=""
            crossOrigin="anonymous" // same request mode as loadArt, so the cached cover is reused
            decoding="async"
            className={`cover-bg-img ${front === i && img ? 'is-front' : ''}`}
          />
        ))}
      </div>
      <div className="cover-bg-vignette" />
    </div>
  )
}
