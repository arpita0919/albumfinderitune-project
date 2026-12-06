/* Shared, mutable motion state. Lives outside React so the render loop never waits on a re-render. */

export const SLEEVE = { w: 2, h: 2, t: 0.24 }
export const ARC = {
  radius: 4.6,
  gap: SLEEVE.t + 0.035, // spine-to-spine arc length
  push: 1.0 + SLEEVE.t / 2 + 0.1 - (SLEEVE.t + 0.035), // extra room the cover-facing sleeve claims
  spineRadial: -SLEEVE.w / 2, // spine face sits on the arc
  coverRadial: 0.14,
}

export function createMotion() {
  return {
    o: 0, // continuous index at the front of the platter
    v: 0, // index / second
    count: 0,
    target: null, // index we are gliding to (arrows, timeline, click)
    dragging: false,
    pendingOpen: null,
    t: 0, // open transition 0 → shelf, 1 → inside the release page
    tTarget: 0,
    hovered: -1,
    openIndex: -1,
  }
}

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
export const lerp = (a, b, t) => a + (b - a) * t
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt))
export const smooth = (a, b, t) => {
  const x = clamp((t - a) / (b - a), 0, 1)
  return x * x * (3 - 2 * x)
}
export const easeInOutSine = (x) => -(Math.cos(Math.PI * x) - 1) / 2

/** Where along the arc (arc length) sleeve `i` sits for a given platter offset. */
export function arcPosition(i, o) {
  const d = i - o
  return d * ARC.gap + clamp(d, -1, 1) * ARC.push
}

/** Choreography of the open transition, shared by sleeve, disc and camera so they agree exactly. */
export function openPose(t) {
  const pull = smooth(0, 0.26, t) // sleeve slides forward off the shelf
  const roll = smooth(0.18, 0.52, t) // disc rolls out of the sleeve
  const align = smooth(0.46, 0.7, t) // camera squares up to the disc
  const dive = easeInOutSine(clamp((t - 0.68) / 0.32, 0, 1)) // camera dives through the hole
  return {
    pull,
    roll,
    align,
    dive,
    sleeveX: -0.85 * roll,
    sleeveY: 0.12 * pull,
    sleeveZ: 0.9 * pull,
    discX: 2.05 * roll,
    discZ: 0.05 * roll,
  }
}
