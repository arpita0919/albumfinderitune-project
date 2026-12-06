import { useEffect, useRef, useState } from 'react'

const DEBOUNCE_MS = 150
const FADE_MS = 500

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

/**
 * Full-bleed blurred cover behind the scene. Two stacked layers crossfade: the incoming
 * cover is decoded off-screen first, then written into the hidden layer, and only then
 * faded in — so a layer's image never changes while it is visible.
 */
export default function Backdrop({ src }) {
  const [state, setState] = useState({ layers: [undefined, undefined], front: 0 })
  const shown = useRef({ src: undefined, front: 0, at: 0 })

  useEffect(() => {
    if (src === shown.current.src) return
    let cancelled = false

    const run = async () => {
      await wait(DEBOUNCE_MS) // rapid scrubbing / held arrow keys only commit the last album
      if (cancelled) return

      let ready = src ?? null
      if (ready) {
        try {
          const img = new Image()
          img.decoding = 'async'
          img.src = ready
          await img.decode()
        } catch {
          ready = null // missing or broken art → neutral gradient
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

  return (
    <div className="backdrop" aria-hidden="true">
      {state.layers.map((img, i) => (
        <div
          key={i}
          className={`backdrop-layer ${img ? '' : 'is-fallback'} ${state.front === i && img !== undefined ? 'is-front' : ''}`}
          style={img ? { backgroundImage: `url("${img}")` } : undefined}
        />
      ))}
      <div className="backdrop-scrim" />
    </div>
  )
}
