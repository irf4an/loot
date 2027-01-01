// YT-02. Pure helpers shared by the service worker and the Koleksi settings UI.
// Keep every top-level binding prefixed with YT_SYNC_ or ytSync so classic scripts
// never collide across views or worker bundles.
const YT_SYNC_SCOPE = 'https://www.googleapis.com/auth/youtube.readonly'
const YT_SYNC_API_BASE = 'https://youtube.googleapis.com/youtube/v3/'
const YT_SYNC_REVOKE_URL = 'https://oauth2.googleapis.com/revoke'
const YT_SYNC_PERMISSIONS_URL = 'https://security.google.com/settings/security/permissions'
const YT_SYNC_PREFS_KEY = 'loot:ytSyncPrefs'
const YT_SYNC_SESSION_KEY = 'loot:ytSyncSession'
const YT_SYNC_CSV_MAX_BYTES = 5 * 1024 * 1024
const YT_SYNC_CSV_MAX_ROWS = 10000
const YT_SYNC_API_MAX_PAGES = 20
const YT_SYNC_API_MAX_PLAYLIST_PAGES = 4
const YT_SYNC_SESSION_TTL_MS = 24 * 60 * 60 * 1000
const YT_SYNC_WINDOW_MS = 24 * 60 * 60 * 1000
const YT_SYNC_MIN_TIMESTAMP = 1104537600000 // 2005-01-01T00:00:00.000Z
const YT_SYNC_FUTURE_SKEW_MS = 24 * 60 * 60 * 1000
const YT_SYNC_CLIENT_ID_RE = /^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/
const YT_SYNC_PLACEHOLDER_TITLES = new Set([
  'private video',
  'deleted video',
  'unavailable video',
  'video pribadi',
  'video dihapus',
  'video tidak tersedia'
])

function ytSyncIsBlockedPlaylistId(id) {
  if (typeof id !== 'string') return true
  const trimmed = id.trim()
  if (!trimmed) return true
  return /^(?:WL|LL|HL)$/i.test(trimmed) || /^WL[\w-]+$/i.test(trimmed)
}

function ytSyncIsValidPlaylistId(id) {
  if (typeof id !== 'string') return false
  const trimmed = id.trim()
  if (!/^[A-Za-z0-9_-]{2,128}$/.test(trimmed)) return false
  return !ytSyncIsBlockedPlaylistId(trimmed)
}

function ytSyncCleanTitle(raw) {
  const cleaned = excerptText(raw)
  if (!cleaned) return ''
  if (YT_SYNC_PLACEHOLDER_TITLES.has(cleaned.toLowerCase())) return ''
  return cleaned
}

function ytSyncHasRealTitle(title, url) {
  const clean = ytSyncCleanTitle(title)
  if (!clean) return false
  const rawUrl = String(url || '').trim()
  return clean !== excerptText(rawUrl) && clean !== rawUrl
}

function ytSyncCleanAuthor(raw) {
  const clean = String(raw || '').replace(/\s+/g, ' ').trim()
  if (!clean) return ''
  return clean.slice(0, 150)
}

function ytSyncDetectListKind(fileName, metadata) {
  if (metadata?.playlistId && /^WL(?:[\w-]+)?$/i.test(String(metadata.playlistId).trim())) {
    return 'watchLater'
  }
  if (metadata?.title && /^(?:watch\s*later|tonton\s*nanti)$/i.test(String(metadata.title).trim())) {
    return 'watchLater'
  }
  const name = String(fileName || '').trim()
  if (/(?:^|[\s_-])(?:watch[\s_-]*later|tonton[\s_-]*nanti)(?:[\s_-]|-videos|\.csv|$)/i.test(name)) {
    return 'watchLater'
  }
  return 'playlist'
}

function ytSyncResolveVideoCell(raw) {
  if (typeof raw !== 'string') return null
  const value = raw.trim()
  if (!value) return null
  if (/^[\w-]{11}$/.test(value)) {
    const url = new URL('https://www.youtube.com/watch')
    url.searchParams.set('v', value)
    const target = parsePost(url.href, 'YouTube')
    if (target?.key === 'yt:' + value) return { target, rawUrl: target.url }
    return null
  }
  if (/^https:\/\//i.test(value)) {
    const target = parsePost(value, 'YouTube')
    if (target?.source === 'YouTube' && /^yt:[\w-]{11}$/.test(target.key)) {
      return { target, rawUrl: value }
    }
  }
  return null
}

function ytSyncDaysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

function ytSyncParseTimestamp(raw, now = Date.now()) {
  if (typeof raw !== 'string') return null
  let value = raw.trim()
  if (!value) return null
  value = value.replace(/\s+UTC$/i, 'Z')
  value = value.replace(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})/, '$1T$2')
  value = value.replace(/([+-]\d{2})(\d{2})$/, '$1:$2')
  const match = value.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|([+-])(\d{2}):(\d{2}))?)?$/
  )
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1 || day > ytSyncDaysInMonth(year, month)) return null
  if (match[4] !== undefined) {
    const hour = Number(match[4])
    const minute = Number(match[5])
    const second = match[6] === undefined ? 0 : Number(match[6])
    if (hour > 23 || minute > 59 || second > 59) return null
  }
  if (match[9] !== undefined) {
    const offHour = Number(match[10])
    const offMin = Number(match[11])
    if (offHour > 23 || offMin > 59) return null
  }
  const normalized = match[4] !== undefined && !match[8] ? value + 'Z' : value
  const ms = Date.parse(normalized)
  if (!Number.isSafeInteger(ms)) return null
  if (ms < YT_SYNC_MIN_TIMESTAMP || ms > now + YT_SYNC_FUTURE_SKEW_MS) return null
  return ms
}

function ytSyncParseCsvRows(text) {
  if (typeof text !== 'string') throw Error('Isi CSV tidak valid.')
  if (text.includes('\0')) throw Error('File bukan teks CSV yang valid.')
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  const rows = []
  let row = []
  let field = ''
  let inQuotes = false
  let fieldClosed = false
  let i = 0
  while (i < source.length) {
    const ch = source[i]
    if (inQuotes) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          field += '"'
          i += 2
          continue
        }
        inQuotes = false
        fieldClosed = true
        i++
        continue
      }
      field += ch
      i++
      continue
    }
    if (fieldClosed) {
      if (ch === ',') {
        row.push(field)
        field = ''
        fieldClosed = false
        i++
        continue
      }
      if (ch === '\r' || ch === '\n') {
        row.push(field)
        rows.push(row)
        if (rows.length > YT_SYNC_CSV_MAX_ROWS + 50) {
          throw Error('Jumlah baris CSV melebihi batas ' + YT_SYNC_CSV_MAX_ROWS.toLocaleString('id-ID') + ' entri.')
        }
        row = []
        field = ''
        fieldClosed = false
        i += ch === '\r' && source[i + 1] === '\n' ? 2 : 1
        continue
      }
      if (ch === ' ' || ch === '\t') {
        i++
        continue
      }
      throw Error('Format CSV tidak valid (tanda kutip tidak seimbang).')
    }
    if (ch === '"') {
      if (field.trim().length > 0) {
        throw Error('Format CSV tidak valid (tanda kutip tidak seimbang).')
      }
      field = ''
      inQuotes = true
      i++
      continue
    }
    if (ch === ',') {
      row.push(field)
      field = ''
      i++
      continue
    }
    if (ch === '\r' || ch === '\n') {
      row.push(field)
      rows.push(row)
      if (rows.length > YT_SYNC_CSV_MAX_ROWS + 50) {
        throw Error('Jumlah baris CSV melebihi batas ' + YT_SYNC_CSV_MAX_ROWS.toLocaleString('id-ID') + ' entri.')
      }
      row = []
      field = ''
      i += ch === '\r' && source[i + 1] === '\n' ? 2 : 1
      continue
    }
    field += ch
    i++
  }
  if (inQuotes) throw Error('Format CSV tidak valid (tanda kutip tidak seimbang).')
  if (field.length > 0 || row.length > 0 || fieldClosed) {
    row.push(field)
    rows.push(row)
    if (rows.length > YT_SYNC_CSV_MAX_ROWS + 50) {
      throw Error('Jumlah baris CSV melebihi batas ' + YT_SYNC_CSV_MAX_ROWS.toLocaleString('id-ID') + ' entri.')
    }
  }
  return rows
}

function ytSyncNormalizeHeaderCell(cell) {
  return String(cell || '').trim().toLowerCase().replace(/[\s_-]+/g, ' ')
}

function ytSyncRowIsBlank(row) {
  return !row.some(cell => String(cell || '').trim().length > 0)
}

function ytSyncFindSingleHeader(headers, aliases, requiredLabel) {
  const matches = []
  for (let i = 0; i < headers.length; i++) {
    if (aliases.includes(headers[i])) matches.push(i)
  }
  if (matches.length > 1) {
    throw Error('Header CSV memiliki kolom ' + requiredLabel + ' ganda. Pilih ekspor CSV playlist YouTube asli.')
  }
  return matches.length === 1 ? matches[0] : -1
}

function ytSyncParseTakeoutCsv(text, { fileName = '', now = Date.now() } = {}) {
  if (typeof text !== 'string') throw Error('File CSV tidak terbaca.')
  const byteLength = new TextEncoder().encode(text).length
  if (byteLength > YT_SYNC_CSV_MAX_BYTES) {
    throw Error('Ukuran file CSV melebihi batas 5 MiB.')
  }
  if (!text.trim()) {
    throw Error('File CSV kosong. Pilih file CSV playlist dari Google Takeout.')
  }
  const rows = ytSyncParseCsvRows(text)
  let cursor = 0
  while (cursor < rows.length && ytSyncRowIsBlank(rows[cursor])) cursor++
  if (cursor >= rows.length) {
    throw Error('File CSV kosong. Pilih file CSV playlist dari Google Takeout.')
  }

  let metadata = null
  const firstHeaders = rows[cursor].map(ytSyncNormalizeHeaderCell)
  const metaMarkers = ['channel id', 'time created', 'visibility', 'title']
  const looksLikeMetadata = firstHeaders.includes('playlist id') &&
    metaMarkers.some(marker => firstHeaders.includes(marker))

  if (looksLikeMetadata) {
    const pidCol = firstHeaders.indexOf('playlist id')
    const titleCol = firstHeaders.indexOf('title')
    const visCol = firstHeaders.indexOf('visibility')
    cursor++
    while (cursor < rows.length && ytSyncRowIsBlank(rows[cursor])) cursor++
    if (cursor < rows.length) {
      const dataRow = rows[cursor]
      metadata = {
        playlistId: pidCol >= 0 ? String(dataRow[pidCol] || '').trim() : '',
        title: titleCol >= 0 ? ytSyncCleanTitle(dataRow[titleCol]) : '',
        visibility: visCol >= 0 ? String(dataRow[visCol] || '').trim() : ''
      }
      cursor++
    }
    while (cursor < rows.length && ytSyncRowIsBlank(rows[cursor])) cursor++
    if (cursor >= rows.length) {
      throw Error(
        'File ini berisi daftar metadata playlist (seperti playlists.csv), bukan daftar video. ' +
        'Pilih file CSV isi playlist (misalnya Watch later-videos.csv atau <nama playlist>-videos.csv).'
      )
    }
  }

  const videoAliases = ['video id', 'id video', 'videoid', 'video url', 'url video']
  const dateAliases = [
    'playlist video creation timestamp',
    'time added',
    'added at',
    'waktu ditambahkan',
    'stempel waktu pembuatan video playlist',
    'tanggal ditambahkan',
    'playlist video creation time',
    'created at',
    'timestamp'
  ]
  const titleAliases = ['title', 'video title', 'judul', 'judul video']
  const authorAliases = ['channel', 'channel title', 'author', 'uploader', 'penulis', 'nama kanal', 'pemilik kanal']

  const headers = rows[cursor].map(ytSyncNormalizeHeaderCell)
  const idCol = ytSyncFindSingleHeader(headers, videoAliases, 'Video ID')
  const timeCol = ytSyncFindSingleHeader(headers, dateAliases, 'tanggal tambah')
  if (idCol < 0 || timeCol < 0) {
    if (looksLikeMetadata || headers.includes('playlist id')) {
      throw Error(
        'File ini berisi daftar metadata playlist (seperti playlists.csv), bukan daftar video. ' +
        'Pilih file CSV isi playlist (misalnya Watch later-videos.csv atau <nama playlist>-videos.csv).'
      )
    }
    throw Error(
      'Header CSV tidak dikenali. Pastikan file berasal dari ekspor playlist YouTube Google Takeout ' +
      '(kolom Video ID dan Playlist Video Creation Timestamp).'
    )
  }
  const titleCol = ytSyncFindSingleHeader(headers, titleAliases, 'judul')
  const authorCol = ytSyncFindSingleHeader(headers, authorAliases, 'kanal')
  const minCols = Math.max(idCol, timeCol) + 1

  const byKey = new Map()
  let totalRows = 0
  let duplicateRows = 0
  let invalidIds = 0
  let invalidDates = 0
  let invalidRows = 0

  for (let i = cursor + 1; i < rows.length; i++) {
    const row = rows[i]
    if (ytSyncRowIsBlank(row)) continue
    totalRows++
    if (totalRows > YT_SYNC_CSV_MAX_ROWS) {
      throw Error('Jumlah baris CSV melebihi batas ' + YT_SYNC_CSV_MAX_ROWS.toLocaleString('id-ID') + ' entri.')
    }
    if (row.length < minCols) {
      invalidRows++
      continue
    }
    const resolved = ytSyncResolveVideoCell(row[idCol])
    if (!resolved) {
      invalidIds++
      continue
    }
    const at = ytSyncParseTimestamp(row[timeCol], now)
    if (at === null) {
      invalidDates++
      continue
    }
    const title = titleCol >= 0 ? ytSyncCleanTitle(row[titleCol]) : ''
    const author = authorCol >= 0 ? ytSyncCleanAuthor(row[authorCol]) : ''
    const key = resolved.target.key
    const prev = byKey.get(key)
    if (prev) {
      duplicateRows++
      if (at > prev.at) prev.at = at
      if (!prev.title && title) prev.title = title
      if (!prev.author && author) prev.author = author
      if (prev.target.positionSeconds == null && resolved.target.positionSeconds != null) {
        prev.target = { ...prev.target, positionSeconds: resolved.target.positionSeconds }
      }
      if (!prev.rawUrl && resolved.rawUrl) prev.rawUrl = resolved.rawUrl
      continue
    }
    byKey.set(key, {
      target: resolved.target,
      rawUrl: resolved.rawUrl,
      at,
      title,
      author
    })
  }

  const items = Array.from(byKey.values()).sort(
    (a, b) => b.at - a.at || (a.target.key < b.target.key ? -1 : a.target.key > b.target.key ? 1 : 0)
  )
  return {
    empty: totalRows === 0,
    listKind: ytSyncDetectListKind(fileName, metadata),
    playlistTitle: metadata?.title || '',
    items,
    stats: {
      totalRows,
      validUnique: byKey.size,
      duplicateRows,
      invalidIds,
      invalidDates,
      invalidRows
    }
  }
}

function ytSyncPlaylistTarget(entry) {
  const ref = entry?.snippet?.resourceId
  if (ref?.kind !== 'youtube#video' || typeof ref.videoId !== 'string') return null
  const other = entry?.contentDetails?.videoId
  if (other != null && other !== ref.videoId) return null
  const resolved = ytSyncResolveVideoCell(ref.videoId)
  return resolved ? resolved.target : null
}

function ytSyncNormalizeApiEntry(entry, expectedPlaylistId, now = Date.now()) {
  if (!entry || typeof entry !== 'object') return null
  const entryId = typeof entry.id === 'string' ? entry.id.trim() : ''
  if (!entryId) return null
  const snippetPlaylistId = entry.snippet?.playlistId
  if (snippetPlaylistId !== expectedPlaylistId) {
    throw Error('Daftar playlist berubah saat dibaca. Coba cek ulang.')
  }
  const title = ytSyncCleanTitle(entry.snippet?.title)
  const author = ytSyncCleanAuthor(entry.snippet?.videoOwnerChannelTitle)
  const publishedAt = ytSyncParseTimestamp(entry.snippet?.publishedAt, now)
  const videoPublishedAt = ytSyncParseTimestamp(entry.contentDetails?.videoPublishedAt, now)
  const privacy = entry.status?.privacyStatus
  const target = ytSyncPlaylistTarget(entry)
  const unavailable = !target || (privacy && privacy !== 'public') || !title
  if (unavailable) {
    return {
      entryId,
      videoId: target ? target.key.slice(3) : '',
      target: null,
      publishedAt,
      videoPublishedAt,
      title: '',
      author: '',
      skipped: true
    }
  }
  return {
    entryId,
    videoId: target.key.slice(3),
    target,
    publishedAt,
    videoPublishedAt,
    title,
    author,
    skipped: false
  }
}

function ytSyncEntryMapsEqual(a, b) {
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  const keysA = Object.keys(a)
  const keysB = Object.keys(b)
  if (keysA.length !== keysB.length) return false
  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(b, key) || a[key] !== b[key]) return false
  }
  return true
}

function ytSyncSelectIncrementalCandidates(entries, checkpoint, now = Date.now()) {
  const previous = checkpoint?.entries || {}
  const minTime = Math.max(now - YT_SYNC_WINDOW_MS, Number.isSafeInteger(checkpoint?.startedAt) ? checkpoint.startedAt : 0)
  const maxTime = now + 60000
  const fresh = []
  let skippedUnavailable = 0
  let skippedUncertainDate = 0
  let skippedOutsideWindow = 0

  for (const entry of entries) {
    if (Object.prototype.hasOwnProperty.call(previous, entry.entryId)) {
      const oldValue = previous[entry.entryId]
      const nextValue = entry.skipped ? 'skipped' : entry.videoId
      if (oldValue !== 'skipped' && nextValue !== 'skipped' && oldValue !== nextValue) {
        return {
          inconsistent: true,
          candidates: [],
          skippedUnavailable,
          skippedUncertainDate,
          skippedOutsideWindow
        }
      }
      continue
    }
    if (entry.skipped || !entry.target) {
      skippedUnavailable++
      continue
    }
    if (entry.publishedAt === null || (entry.videoPublishedAt !== null && entry.publishedAt === entry.videoPublishedAt)) {
      skippedUncertainDate++
      continue
    }
    if (entry.publishedAt < minTime || entry.publishedAt > maxTime) {
      skippedOutsideWindow++
      continue
    }
    fresh.push(entry)
  }

  fresh.sort((a, b) => b.publishedAt - a.publishedAt || (a.entryId < b.entryId ? -1 : a.entryId > b.entryId ? 1 : 0))
  const seenVideos = new Set()
  const candidates = []
  for (const entry of fresh) {
    if (seenVideos.has(entry.videoId)) continue
    seenVideos.add(entry.videoId)
    candidates.push({
      target: entry.target,
      rawUrl: entry.target.url,
      at: entry.publishedAt,
      title: entry.title,
      author: entry.author
    })
  }
  return {
    inconsistent: false,
    candidates,
    skippedUnavailable,
    skippedUncertainDate,
    skippedOutsideWindow
  }
}
