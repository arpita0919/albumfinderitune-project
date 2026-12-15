# Albify

A 3D disc archive: search any artist or album and browse the results as physical sleeves on a curved, rotating shelf. Click a sleeve and the disc rolls out while the camera dives through its centre hole into the release page.

**Live:** [album-finder-wine.vercel.app](https://album-finder-wine.vercel.app)

- Search and album data from the public iTunes Search API (no key needed)
- Scroll or drag the shelf; it spins with inertia
- Light and dark themes, remembered between visits

Built with React, Vite, Three.js, `@react-three/fiber` and `@react-three/drei`. Design rules live in `DESIGN.md`.

## Run it

```bash
npm install
npm run dev      # local dev server
npm run build    # production build to dist/
npm run lint     # oxlint
```

## Layout

| Path | What |
| --- | --- |
| `src/App.jsx` | search state, shelf ↔ release page transition |
| `src/scene/` | `Shelf.jsx` (3D sleeves, discs, platter, camera dive), `motion.js` (inertia) |
| `src/ui/` | header with search and theme toggle, HUD, release page, blurred cover backdrop |
| `src/lib/` | `itunes.js` (album search, tracklists, durations), `art.js` (cover loading, dominant colour, sleeve, spine, vinyl and label textures) |
