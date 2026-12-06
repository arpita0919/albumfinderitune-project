import { useEffect, useState } from 'react'
import * as THREE from 'three'

export const PAPER = [244, 243, 239]
export const INK = [17, 17, 17]
export const SANS = '"Plus Jakarta Sans", "Inter", system-ui, sans-serif'
export const MONO = '"JetBrains Mono", ui-monospace, monospace'

/* ---------- color helpers ---------- */

export const css = ([r, g, b], a = 1) => `rgba(${r | 0}, ${g | 0}, ${b | 0}, ${a})`
export const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)
export function luminance([r, g, b]) {
  const f = (c) => {
    c /= 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}
export const inkOn = (bg) => (luminance(bg) > 0.33 ? INK : PAPER)

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0)
  else if (max === g) h = (b - r) / d + 2
  else h = (r - g) / d + 4
  return [h / 6, s, l]
}

/** Picks the most prominent (slightly saturation-weighted) colour family of an image. */
export function dominantColor(img) {
  const s = 40
  const c = document.createElement('canvas')
  c.width = c.height = s
  const ctx = c.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(img, 0, 0, s, s)
  const { data } = ctx.getImageData(0, 0, s, s)
  const buckets = new Map()
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2]
    const [h, sat, l] = rgbToHsl(r, g, b)
    const key = sat < 0.14 || l < 0.08 || l > 0.94
      ? `n${Math.round(l * 4)}`
      : `${Math.round(h * 12) % 12}-${Math.round(l * 3)}`
    const w = 1 + sat * 1.6
    const bk = buckets.get(key) ?? { r: 0, g: 0, b: 0, w: 0 }
    bk.r += r * w; bk.g += g * w; bk.b += b * w; bk.w += w
    buckets.set(key, bk)
  }
  let best = null
  for (const bk of buckets.values()) if (!best || bk.w > best.w) best = bk
  return [best.r / best.w, best.g / best.w, best.b / best.w]
}

function fallbackColor(id) {
  const palette = [[196, 92, 62], [46, 70, 160], [120, 32, 36], [214, 170, 80], [54, 94, 104], [232, 196, 202]]
  return palette[Math.abs(id) % palette.length]
}

/* ---------- loading ---------- */

let fontsPromise
export function fontsReady() {
  fontsPromise ??= Promise.all([
    document.fonts.load(`800 64px "Plus Jakarta Sans"`),
    document.fonts.load(`500 40px "Plus Jakarta Sans"`),
    document.fonts.load(`500 32px "JetBrains Mono"`),
  ]).catch(() => {})
  return fontsPromise
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.decoding = 'async'
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = src
  })
}

const artCache = new Map()
const resolved = new Map()

/** Cover texture + dominant colour, cached per album. */
export function loadArt(album) {
  if (!artCache.has(album.id)) {
    const p = Promise.all([loadImage(album.artwork), fontsReady()])
      .then(([img]) => {
        const tex = new THREE.Texture(img)
        tex.colorSpace = THREE.SRGBColorSpace
        tex.anisotropy = 8
        tex.needsUpdate = true
        return { img, tex, color: dominantColor(img) }
      })
      .catch(() => fontsReady().then(() => ({ img: null, tex: null, color: fallbackColor(album.id) })))
      .then((art) => {
        resolved.set(album.id, art)
        return art
      })
    artCache.set(album.id, p)
  }
  return artCache.get(album.id)
}

export function useArt(album) {
  const [art, setArt] = useState(() => (album ? resolved.get(album.id) ?? null : null))
  useEffect(() => {
    if (!album) return
    let alive = true
    loadArt(album).then((a) => alive && setArt(a))
    return () => { alive = false }
  }, [album])
  return album && art && resolved.get(album.id) === art ? art : null
}

/* ---------- canvas textures ---------- */

function canvas(w, h) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return [c, c.getContext('2d')]
}

function toTexture(c) {
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

function fitText(ctx, text, maxWidth, weightFamily, size, minSize) {
  let s = size
  ctx.font = `${weightFamily.replace('{s}', s)}`
  while (ctx.measureText(text).width > maxWidth && s > minSize) {
    s -= 2
    ctx.font = weightFamily.replace('{s}', s)
  }
  if (ctx.measureText(text).width <= maxWidth) return text
  let t = text
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxWidth) t = t.slice(0, -1)
  return `${t.trimEnd()}…`
}

/** Spine: vertical title + artist, catalog number and a small disc mark. Ratio matches 0.24 × 2 sleeve edge. */
export function makeSpineTexture({ title, artist, catalog }, color) {
  const W = 176, H = 1456
  const [c, ctx] = canvas(W, H)
  const ink = inkOn(color)
  ctx.fillStyle = css(color)
  ctx.fillRect(0, 0, W, H)
  const g = ctx.createLinearGradient(0, 0, W, 0)
  g.addColorStop(0, 'rgba(0,0,0,0.16)')
  g.addColorStop(0.12, 'rgba(255,255,255,0.07)')
  g.addColorStop(0.8, 'rgba(0,0,0,0)')
  g.addColorStop(1, 'rgba(0,0,0,0.18)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)

  ctx.save()
  ctx.translate(W / 2, 0)
  ctx.rotate(Math.PI / 2)
  ctx.textBaseline = 'middle'
  ctx.fillStyle = css(ink, 0.55)
  ctx.font = `500 26px ${MONO}`
  ctx.fillText(`AF-${catalog}`, 44, 0)

  const start = 190
  const room = H - start - 170
  const t = fitText(ctx, title, room * 0.78, `800 {s}px ${SANS}`, 66, 44)
  const titleFont = ctx.font
  const tw = ctx.measureText(t).width
  ctx.fillStyle = css(ink)
  ctx.fillText(t, start, 2)
  const artistRoom = room - tw - 44
  if (artistRoom > 90) {
    const a = fitText(ctx, artist, artistRoom, `500 {s}px ${SANS}`, 36, 26)
    ctx.fillStyle = css(ink, 0.62)
    ctx.fillText(a, start + tw + 40, 4)
  }
  ctx.font = titleFont
  ctx.restore()

  // disc mark
  ctx.strokeStyle = css(ink, 0.8)
  ctx.lineWidth = 5
  ctx.beginPath()
  ctx.arc(W / 2, H - 90, 22, 0, Math.PI * 2)
  ctx.stroke()
  ctx.fillStyle = css(ink, 0.8)
  ctx.beginPath()
  ctx.arc(W / 2, H - 90, 6, 0, Math.PI * 2)
  ctx.fill()
  return toTexture(c)
}

function seeded(seed) {
  let s = Math.abs(seed) % 2147483647 || 1
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

/** Back of the sleeve: title block, release facts, barcode. */
export function makeBackTexture(album, color) {
  const S = 1024
  const [c, ctx] = canvas(S, S)
  const bg = mix(color, PAPER, 0.08)
  const ink = inkOn(bg)
  ctx.fillStyle = css(bg)
  ctx.fillRect(0, 0, S, S)
  ctx.fillStyle = css(ink)
  ctx.textBaseline = 'top'
  ctx.fillText(fitText(ctx, album.title, S - 160, `800 {s}px ${SANS}`, 64, 34), 80, 84)
  ctx.fillStyle = css(ink, 0.7)
  ctx.fillText(fitText(ctx, album.artist, S - 160, `500 {s}px ${SANS}`, 34, 24), 80, 170)

  ctx.font = `500 26px ${MONO}`
  const rows = [
    ['RELEASED', String(album.year)],
    ['GENRE', album.genre.toUpperCase()],
    ['TRACKS', String(album.trackCount).padStart(2, '0')],
    ['CATALOG', `AF-${album.catalog}`],
  ]
  rows.forEach(([k, v], i) => {
    const y = 300 + i * 58
    ctx.fillStyle = css(ink, 0.5)
    ctx.fillText(k, 80, y)
    ctx.fillStyle = css(ink, 0.85)
    ctx.textAlign = 'right'
    ctx.fillText(v, S - 80, y)
    ctx.textAlign = 'left'
    ctx.fillStyle = css(ink, 0.15)
    ctx.fillRect(80, y + 42, S - 160, 2)
  })

  ctx.fillStyle = css(ink, 0.8)
  ctx.font = `500 26px ${MONO}`
  ctx.fillText('● ALBUM FINDER', 80, S - 110)

  // barcode
  const bx = S - 330, by = S - 220
  ctx.fillStyle = '#fff'
  ctx.fillRect(bx, by, 250, 150)
  ctx.fillStyle = '#111'
  const rnd = seeded(album.id)
  for (let x = bx + 18; x < bx + 232;) {
    const w = 2 + Math.floor(rnd() * 5)
    if (rnd() > 0.35) ctx.fillRect(x, by + 16, w, 100)
    x += w + 2
  }
  ctx.font = `500 16px ${MONO}`
  ctx.fillText(String(album.id).padStart(12, '0'), bx + 30, by + 124)
  return toTexture(c)
}

function arcText(ctx, text, cx, cy, radius, { bottom = false, tracking = 0 } = {}) {
  const widths = [...text].map((ch) => ctx.measureText(ch).width + tracking)
  const total = widths.reduce((a, b) => a + b, 0)
  let acc = 0
  ;[...text].forEach((ch, i) => {
    const mid = (acc + widths[i] / 2) / radius
    acc += widths[i]
    ctx.save()
    ctx.translate(cx, cy)
    if (bottom) {
      ctx.rotate(total / (2 * radius) - mid)
      ctx.translate(0, radius)
      ctx.textBaseline = 'top'
    } else {
      ctx.rotate(-total / (2 * radius) + mid)
      ctx.translate(0, -radius)
      ctx.textBaseline = 'alphabetic'
    }
    ctx.textAlign = 'center'
    ctx.fillText(ch, 0, 0)
    ctx.restore()
  })
}

function shrinkArc(ctx, text, family, size, radius, maxAngle, tracking) {
  let s = size
  const measure = () => {
    ctx.font = family.replace('{s}', s)
    return [...text].reduce((a, ch) => a + ctx.measureText(ch).width + tracking, 0) / radius
  }
  while (measure() > maxAngle && s > 20) s -= 2
  return s
}

export const DISC = { radius: 0.92, label: 0.33, hole: 0.03 }

/** Vinyl surface (grooves + sheen) with the centre left for the label. */
export function makeVinylTexture() {
  const S = 2048, C = S / 2, R = C - 2
  const [c, ctx] = canvas(S, S)
  ctx.fillStyle = '#131313'
  ctx.beginPath()
  ctx.arc(C, C, R, 0, Math.PI * 2)
  ctx.fill()
  const rnd = seeded(7)
  const labelPx = (DISC.label / DISC.radius) * R
  for (let r = labelPx + 30; r < R * 0.975; r += 2.5) {
    ctx.strokeStyle = `rgba(255,255,255,${0.02 + rnd() * 0.04})`
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.arc(C, C, r, 0, Math.PI * 2)
    ctx.stroke()
  }
  // track gaps
  for (const f of [0.52, 0.64, 0.75, 0.86]) {
    ctx.strokeStyle = 'rgba(0,0,0,0.75)'
    ctx.lineWidth = 6
    ctx.beginPath()
    ctx.arc(C, C, R * f, 0, Math.PI * 2)
    ctx.stroke()
  }
  const sheen = ctx.createConicGradient(0.4, C, C)
  sheen.addColorStop(0, 'rgba(255,255,255,0)')
  sheen.addColorStop(0.07, 'rgba(255,255,255,0.13)')
  sheen.addColorStop(0.15, 'rgba(255,255,255,0)')
  sheen.addColorStop(0.5, 'rgba(255,255,255,0)')
  sheen.addColorStop(0.57, 'rgba(255,255,255,0.1)')
  sheen.addColorStop(0.65, 'rgba(255,255,255,0)')
  sheen.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = sheen
  ctx.beginPath()
  ctx.arc(C, C, R, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = 'rgba(255,255,255,0.18)'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.arc(C, C, R - 4, 0, Math.PI * 2)
  ctx.stroke()
  ctx.globalCompositeOperation = 'destination-out'
  ctx.beginPath()
  ctx.arc(C, C, (DISC.hole / DISC.radius) * R, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalCompositeOperation = 'source-over'
  return toTexture(c)
}

/** Paper label with curved title, artist/year, catalog — and a real hole (transparent). */
export function drawLabel(album, color, S = 2048) {
  const [c, ctx] = canvas(S, S)
  const C = S / 2, R = C
  const bg = labelColor(color)
  const ink = inkOn(bg)
  ctx.fillStyle = css(bg)
  ctx.beginPath()
  ctx.arc(C, C, R, 0, Math.PI * 2)
  ctx.fill()

  ctx.strokeStyle = css(ink, 0.35)
  ctx.lineWidth = S / 700
  for (const f of [0.94, 0.56]) {
    ctx.beginPath()
    ctx.arc(C, C, R * f, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.fillStyle = css(ink, 0.9)
  const track = S * 0.006
  const title = album.title.toUpperCase()
  const tr = R * 0.74
  shrinkArc(ctx, title, `500 {s}px ${MONO}`, Math.round(S * 0.07), tr, Math.PI * 1.05, track)
  arcText(ctx, title, C, C, tr, { tracking: track })

  const sub = `${album.artist.toUpperCase()} · ${album.year}`
  const sr = R * 0.76
  shrinkArc(ctx, sub, `500 {s}px ${MONO}`, Math.round(S * 0.042), sr, Math.PI * 0.85, track)
  ctx.fillStyle = css(ink, 0.7)
  arcText(ctx, sub, C, C, sr, { bottom: true, tracking: track })

  ctx.font = `500 ${Math.round(S * 0.03)}px ${MONO}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = css(ink, 0.55)
  ctx.fillText(`AF-${album.catalog}`, C, C - R * 0.33)
  ctx.fillText('SIDE A · 33⅓', C, C + R * 0.33)

  // spindle hole
  const hole = (DISC.hole / DISC.label) * R
  ctx.strokeStyle = css(INK, 0.9)
  ctx.lineWidth = S / 160
  ctx.beginPath()
  ctx.arc(C, C, hole + S / 320, 0, Math.PI * 2)
  ctx.stroke()
  ctx.globalCompositeOperation = 'destination-out'
  ctx.beginPath()
  ctx.arc(C, C, hole, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalCompositeOperation = 'source-over'
  return c
}

const labelCanvases = new Map()
export function labelCanvas(album, color) {
  if (!labelCanvases.has(album.id)) labelCanvases.set(album.id, drawLabel(album, color))
  return labelCanvases.get(album.id)
}
export const labelTexture = (album, color) => toTexture(labelCanvas(album, color))

export const labelColor = (color) => mix(color, PAPER, 0.72)
export const pageTint = (color, theme = 'light') =>
  theme === 'dark' ? mix(color, [16, 16, 18], 0.84) : mix(color, PAPER, 0.86)
