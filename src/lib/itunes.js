const API = 'https://itunes.apple.com'

const sharpArtwork = (url) => url?.replace('100x100bb', '1000x1000bb')

export async function searchAlbums(term, signal) {
  const url = `${API}/search?term=${encodeURIComponent(term)}&entity=album&limit=25`
  const res = await fetch(url, { signal })
  if (!res.ok) throw new Error(`Search failed (${res.status})`)
  const data = await res.json()

  // iTunes often returns clean + explicit editions of the same record; keep one.
  const seen = new Set()
  const albums = []
  for (const r of data.results ?? []) {
    if (r.wrapperType !== 'collection' || !r.artworkUrl100) continue
    const key = `${r.artistName}::${r.collectionName}`.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    const date = new Date(r.releaseDate)
    albums.push({
      id: r.collectionId,
      title: r.collectionName,
      artist: r.artistName,
      releaseDate: r.releaseDate,
      time: date.getTime(),
      year: date.getFullYear(),
      genre: r.primaryGenreName ?? 'Music',
      trackCount: r.trackCount ?? 0,
      copyright: r.copyright ?? '',
      artwork: sharpArtwork(r.artworkUrl100),
      thumb: r.artworkUrl100, // smallest size: plenty for a 70px blur
      appleUrl: r.collectionViewUrl,
    })
  }

  albums.sort((a, b) => a.time - b.time)
  return albums.map((a, i) => ({ ...a, index: i, catalog: String(i + 1).padStart(3, '0') }))
}

export async function lookupTracks(collectionId, signal) {
  const res = await fetch(`${API}/lookup?id=${collectionId}&entity=song`, { signal })
  if (!res.ok) throw new Error(`Lookup failed (${res.status})`)
  const data = await res.json()
  return (data.results ?? [])
    .filter((r) => r.wrapperType === 'track')
    .sort((a, b) => (a.discNumber - b.discNumber) || (a.trackNumber - b.trackNumber))
    .map((r) => ({
      id: r.trackId,
      name: r.trackName,
      artist: r.artistName,
      number: r.trackNumber,
      disc: r.discNumber,
      discCount: r.discCount,
      ms: r.trackTimeMillis ?? 0,
      preview: r.previewUrl ?? null,
    }))
}

export function spotifySearchUrl(artist, album) {
  return `https://open.spotify.com/search/${encodeURIComponent(artist)}%20${encodeURIComponent(album)}`
}

export function formatDuration(ms) {
  const total = Math.round(ms / 1000)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}
