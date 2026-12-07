import { Environment, Lightformer } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import {
  DISC, css, labelTexture, makeBackTexture, makeSpineTexture, makeVinylTexture, mix, useArt,
} from '../lib/art'
import { ARC, SLEEVE, arcPosition, clamp, damp, lerp, openPose } from './motion'

const FOG = { light: '#EDEDEC', dark: '#17171A' }
const BASE_FOV = 36
const LOOK = new THREE.Vector3(0, -0.34, 0)
const CAM = { y: 0.42, z: 5.5 }

/* ---------- camera + physics ---------- */

function Rig({ motion, onActive, onOpened, onClosed, overlayRef, stageRef, reducedMotion }) {
  const { camera, size } = useThree()
  const parallax = useRef(new THREE.Vector2())
  const look = useRef(new THREE.Vector3())
  const pos = useRef(new THREE.Vector3())
  const lastActive = useRef(-1)
  const written = useRef({})

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 1 / 30)
    const m = motion.current
    const max = Math.max(0, m.count - 1)

    // --- platter physics ---
    if (!m.dragging) {
      if (m.target != null) {
        m.o = damp(m.o, m.target, 6.5, dt)
        m.v = 0
        if (Math.abs(m.o - m.target) < 0.0015) m.o = m.target
        if (m.pendingOpen != null && Math.abs(m.o - m.target) < 0.01) {
          m.o = m.target
          m.openIndex = m.pendingOpen
          m.pendingOpen = null
          m.tTarget = 1
        }
      } else {
        m.o += m.v * dt
        m.v *= Math.exp(-3.4 * dt)
        if (Math.abs(m.v) < 1.4) {
          m.o = damp(m.o, clamp(Math.round(m.o), 0, max), 9, dt)
          m.v *= Math.exp(-6 * dt)
        }
        if (m.o < 0 || m.o > max) {
          m.o = damp(m.o, clamp(m.o, 0, max), 14, dt)
          m.v *= 0.8
        }
      }
    }
    const active = clamp(Math.round(m.o), 0, max)
    if (active !== lastActive.current) {
      lastActive.current = active
      onActive(active)
    }

    // --- open / close transition ---
    const prevT = m.t
    const dur = reducedMotion ? 0.6 : m.tTarget > m.t ? 2.6 : 1.9
    m.t = m.tTarget > m.t ? Math.min(1, m.t + dt / dur) : Math.max(0, m.t - dt / dur)
    if (m.t === 1 && prevT < 1) onOpened()
    if (m.t === 0 && prevT > 0) {
      m.openIndex = -1
      onClosed()
    }

    // --- camera ---
    const aspect = size.width / size.height
    const back = Math.max(1, 1.55 / aspect) // pull back on narrow screens
    parallax.current.x = damp(parallax.current.x, state.pointer.x, 2.5, dt)
    parallax.current.y = damp(parallax.current.y, state.pointer.y, 2.5, dt)
    const p = openPose(m.t)
    const free = 1 - p.align
    pos.current.set(
      parallax.current.x * 0.35 * free,
      CAM.y + parallax.current.y * 0.14 * free,
      CAM.z * back,
    )
    look.current.copy(LOOK)

    if (m.t > 0) {
      const disc = new THREE.Vector3(
        p.sleeveX + p.discX,
        p.sleeveY,
        ARC.coverRadial + p.sleeveZ + p.discZ,
      )
      const near = 2.6 * back
      const far = 0.008
      const dist = near * (far / near) ** p.dive // log-space zoom keeps the dive speed constant
      const front = disc.clone().add(new THREE.Vector3(0, 0, dist))
      pos.current.lerp(front, p.align)
      look.current.lerp(disc, p.align)
    }
    camera.position.copy(pos.current)
    camera.lookAt(look.current)
    const fov = BASE_FOV + 22 * p.dive
    if (Math.abs(camera.fov - fov) > 0.001) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }

    // --- release page grows out of the spindle hole ---
    let px = 0
    if (p.dive > 0) {
      const d = camera.position.z - (ARC.coverRadial + p.sleeveZ + p.discZ)
      const halfH = Math.max(d, 1e-4) * Math.tan(THREE.MathUtils.degToRad(fov / 2))
      px = (DISC.hole / halfH) * (size.height / 2)
    }
    const hole = `${Math.min(px, 4000).toFixed(1)}px`
    const dive = p.dive.toFixed(4)
    // Write only on change: every write restyles the element's subtree. The stage gets the
    // same radius so it can cut the hole out of the canvas (see .stage mask in index.css).
    const w = written.current
    const el = overlayRef.current
    if (el) {
      if (w.el !== el) Object.assign(w, { el, hole: null, dive: null })
      if (w.hole !== hole) el.style.setProperty('--hole', (w.hole = hole))
      if (w.dive !== dive) el.style.setProperty('--dive', (w.dive = dive))
    }
    if (stageRef.current && w.stageHole !== hole) stageRef.current.style.setProperty('--hole', (w.stageHole = hole))
  }, -1)

  return null
}

/* ---------- platter ---------- */

const PLATTER_THEME = {
  light: {
    rim: '#D8D6D0', dash: '#2E2D2A', highlight: 'rgba(255,255,255,0.5)',
    top: '#E6E4DE', bottom: '#CFCDC6', ring: '#B9B7B0', rimMetal: 0.25, shadow: 0.22,
  },
  // displayed colours land near #1C1C1F once the scene lights are applied
  dark: {
    rim: '#0F0F11', dash: 'rgba(255,255,255,0.26)', highlight: 'rgba(255,255,255,0.08)',
    top: '#0C0C0E', bottom: '#09090A', ring: '#060607', rimMetal: 0.1, shadow: 0.55,
  },
}

function useDashTexture(p) {
  const tex = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 512
    c.height = 64
    const ctx = c.getContext('2d')
    ctx.fillStyle = p.rim
    ctx.fillRect(0, 0, 512, 64)
    ctx.fillStyle = p.dash
    for (let x = 0; x < 512; x += 32) {
      ctx.fillRect(x + 4, 18, 18, 6)
      ctx.fillRect(x + 20, 38, 18, 6)
    }
    ctx.fillStyle = p.highlight
    ctx.fillRect(0, 0, 512, 3)
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    t.wrapS = THREE.RepeatWrapping
    t.repeat.set(36, 1)
    t.anisotropy = 8
    return t
  }, [p])
  useEffect(() => () => tex.dispose(), [tex])
  return tex
}

/** Soft radial shadow that grounds the platter against the backdrop. */
const groundTex = (() => {
  let t
  return () => {
    if (t) return t
    const c = document.createElement('canvas')
    c.width = c.height = 256
    const ctx = c.getContext('2d')
    const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128)
    g.addColorStop(0, 'rgba(0,0,0,1)')
    g.addColorStop(0.72, 'rgba(0,0,0,0.85)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 256, 256)
    t = new THREE.CanvasTexture(c)
    return t
  }
})()

function Platter({ motion, theme }) {
  const ref = useRef()
  const p = PLATTER_THEME[theme]
  const dash = useDashTexture(p)
  const r = ARC.radius + 0.42
  useFrame(() => {
    ref.current.rotation.y = (-motion.current.o * ARC.gap) / ARC.radius
  })
  return (
    <group position={[0, -SLEEVE.h / 2, -ARC.radius]}>
      <mesh position={[0, -0.34, 0.25]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={-1}>
        <planeGeometry args={[(r + 0.9) * 2, (r + 0.9) * 2]} />
        <meshBasicMaterial map={groundTex()} transparent opacity={p.shadow} depthWrite={false} fog={false} />
      </mesh>
      <group ref={ref}>
        <mesh position={[0, -0.07, 0]} receiveShadow>
          <cylinderGeometry args={[r, r, 0.14, 160, 1, false]} />
          <meshStandardMaterial attach="material-0" map={dash} roughness={0.6} metalness={p.rimMetal} />
          <meshStandardMaterial attach="material-1" color={p.top} roughness={0.9} />
          <meshStandardMaterial attach="material-2" color={p.bottom} roughness={0.9} />
        </mesh>
        <mesh position={[0, -0.16, 0]}>
          <cylinderGeometry args={[r - 0.25, r - 0.15, 0.06, 160]} />
          <meshStandardMaterial color={p.ring} roughness={0.6} metalness={0.3} />
        </mesh>
      </group>
    </group>
  )
}

/* ---------- disc ---------- */

const vinylTex = { current: null }

function Disc({ album, color, motion }) {
  const group = useRef()
  const spin = useRef()
  const vinyl = useMemo(() => (vinylTex.current ??= makeVinylTexture()), [])
  const label = useMemo(() => labelTexture(album, color), [album, color])
  useEffect(() => () => label.dispose(), [label])

  useFrame((_, dt) => {
    const m = motion.current
    const isOpen = m.openIndex === album.index
    const p = openPose(isOpen ? m.t : 0)
    group.current.position.set(p.discX, 0, p.discZ)
    group.current.visible = p.roll > 0.001
    spin.current.rotation.z -= dt * (0.4 + 3.2 * p.roll)
  })

  const ring = DISC.radius
  return (
    <group ref={group} visible={false}>
      <group ref={spin}>
        <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[ring, ring, 0.012, 128]} />
          <meshStandardMaterial attach="material-0" color="#0E0E0E" roughness={0.4} />
          <meshStandardMaterial attach="material-1" map={vinyl} roughness={0.32} metalness={0.15} alphaTest={0.5} />
          <meshStandardMaterial attach="material-2" map={vinyl} roughness={0.32} metalness={0.15} alphaTest={0.5} />
        </mesh>
        <mesh position={[0, 0, 0.0065]}>
          <circleGeometry args={[DISC.label, 96]} />
          <meshStandardMaterial map={label} roughness={0.85} alphaTest={0.5} />
        </mesh>
        <mesh position={[0, 0, -0.0065]} rotation={[0, Math.PI, 0]}>
          <circleGeometry args={[DISC.label, 96]} />
          <meshStandardMaterial map={label} roughness={0.85} alphaTest={0.5} />
        </mesh>
      </group>
    </group>
  )
}

/* ---------- sleeve ---------- */

const boxGeo = new THREE.BoxGeometry(SLEEVE.w, SLEEVE.h, SLEEVE.t)

function Sleeve({ album, motion, isActive, onSelect, onHover }) {
  const outer = useRef()
  const inner = useRef()
  const lift = useRef(0)
  const art = useArt(album)

  const materials = useMemo(() => {
    const color = art?.color ?? [205, 203, 197]
    const edge = new THREE.MeshStandardMaterial({ color: css(mix(color, [0, 0, 0], 0.12)), roughness: 0.8 })
    if (!art) {
      const blank = new THREE.MeshStandardMaterial({ color: '#D9D7D1', roughness: 0.9 })
      return [blank, blank, edge, edge, blank, blank]
    }
    const spine = new THREE.MeshStandardMaterial({ map: makeSpineTexture(album, color), roughness: 0.72 })
    const back = new THREE.MeshStandardMaterial({ map: makeBackTexture(album, color), roughness: 0.75 })
    const cover = new THREE.MeshStandardMaterial({ map: art.tex, roughness: 0.5 })
    return [spine, spine, edge, edge, cover, back]
  }, [art, album])

  useEffect(() => () => {
    for (const mat of new Set(materials)) {
      if (mat.map && mat.map !== art?.tex) mat.map.dispose()
      mat.dispose()
    }
  }, [materials, art])

  useFrame((_, dt) => {
    const m = motion.current
    const d = album.index - m.o
    const raw = Math.max(0, 1 - Math.abs(d))
    const f = raw * raw * (3 - 2 * raw)
    const phi = arcPosition(album.index, m.o) / ARC.radius
    const radial = ARC.radius + lerp(ARC.spineRadial, ARC.coverRadial, f)
    const hovering = m.hovered === album.index && m.t === 0 && !m.dragging
    lift.current = damp(lift.current, hovering ? 0.09 : 0, 10, dt)

    const p = openPose(m.openIndex === album.index ? m.t : 0)
    outer.current.position.set(
      Math.sin(phi) * radial + p.sleeveX,
      lift.current + p.sleeveY,
      -ARC.radius + Math.cos(phi) * radial + p.sleeveZ,
    )
    outer.current.rotation.y = phi
    inner.current.rotation.y = lerp(-Math.PI / 2, 0, f)
    // hide far-back sleeves behind the platter's horizon
    outer.current.visible = Math.abs(phi) < 1.75
  })

  return (
    <group ref={outer}>
      <group ref={inner}>
        <mesh
          geometry={boxGeo}
          material={materials}
          castShadow
          receiveShadow
          onClick={(e) => {
            e.stopPropagation()
            if (e.delta > 6) return
            onSelect(album.index)
          }}
          onPointerOver={(e) => {
            e.stopPropagation()
            onHover(album.index)
          }}
          onPointerOut={() => onHover(-1, album.index)}
        />
        {isActive && art && <Disc album={album} color={art.color} motion={motion} />}
      </group>
    </group>
  )
}

/* ---------- canvas ---------- */

export default function Shelf({ theme, albums, active, motion, paused, onActive, onSelect, onHover, onOpened, onClosed, overlayRef, stageRef, reducedMotion }) {
  const cbs = useRef({})
  cbs.current = { onActive, onOpened, onClosed, onSelect, onHover }

  return (
    <Canvas
      frameloop={paused ? 'never' : 'always'} // nothing to draw while the release page covers the scene
      shadows
      flat
      dpr={[1, 2]}
      camera={{ fov: BASE_FOV, position: [0, CAM.y, CAM.z], near: 0.004, far: 60 }}
      gl={{ antialias: true, alpha: true }}
      onPointerMissed={() => cbs.current.onHover(-1)}
    >
      <fog attach="fog" args={[FOG[theme], 8, 16]} />
      <ambientLight intensity={1.15} />
      <directionalLight
        position={[3.5, 7, 6]}
        intensity={1.6}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-8}
        shadow-camera-right={8}
        shadow-camera-top={6}
        shadow-camera-bottom={-6}
        shadow-bias={-0.0004}
        shadow-radius={6}
      />
      <directionalLight position={[-5, 2, 4]} intensity={0.35} />
      <Environment resolution={128}>
        <Lightformer intensity={2} position={[0, 5, 4]} scale={[10, 3, 1]} />
        <Lightformer intensity={1} position={[-6, 1, 2]} rotation-y={Math.PI / 2} scale={[6, 4, 1]} />
        <Lightformer intensity={0.6} position={[6, 1, 2]} rotation-y={-Math.PI / 2} scale={[6, 4, 1]} />
      </Environment>

      <Rig
        motion={motion}
        overlayRef={overlayRef}
        stageRef={stageRef}
        reducedMotion={reducedMotion}
        onActive={(i) => cbs.current.onActive(i)}
        onOpened={() => cbs.current.onOpened()}
        onClosed={() => cbs.current.onClosed()}
      />
      <Platter motion={motion} theme={theme} />
      {albums.map((a) => (
        <Sleeve
          key={a.id}
          album={a}
          motion={motion}
          isActive={a.index === active}
          onSelect={(i) => cbs.current.onSelect(i)}
          onHover={(i, from) => cbs.current.onHover(i, from)}
        />
      ))}
    </Canvas>
  )
}
