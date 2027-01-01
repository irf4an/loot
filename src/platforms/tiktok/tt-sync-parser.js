// Pure parser for user-selected TikTok Favorites JSON exports and link lists.
// Shared by library.html and worker.js without network access or side effects.
const TT_SYNC_LIMITS = Object.freeze({
  maxFileBytes: 32 * 1024 * 1024,
  maxRows: 10000,
  maxBatch: 5000,
  maxLinksTextChars: 256 * 1024,
  maxPastedLinks: 500,
  maxUrlChars: 2048,
  minTimestamp: 1451606400000, // 2016-01-01T00:00:00.000Z
  maxFutureSkewMs: 5 * 60 * 1000
})

const TT_SYNC_CONTAINERS = new Set([
  'alldata',
  'activity',
  'youractivity',
  'likesandfavorites',
  'likesandfavourites'
])
const TT_SYNC_FAVORITE_SECTIONS = new Set([
  'favoritevideos',
  'favouritevideos'
])
const TT_SYNC_FAVORITE_LIST_KEYS = new Set([
  'favoritevideolist',
  'favouritevideolist'
])
const TT_SYNC_OTHER_SECTIONS = new Set([
  'likelist',
  'likedvideos',
  'itemfavoritelist',
  'videobrowsinghistory',
  'watchhistory',
  'sharehistory',
  'videolist',
  'posts',
  'favoritesounds',
  'favouritesounds',
  'favoriteeffects',
  'favouriteeffects',
  'favoritehashtags',
  'favouritehashtags',
  'sharedcollection',
  'favoritecollection',
  'favouritecollection'
])
const TT_SYNC_LINK_KEYS = new Set([
  'link',
  'videolandingpagelink',
  'videolink',
  'url',
  'postlink',
  'photolink'
])
const TT_SYNC_DATE_KEYS = new Set([
  'date',
  'datefavorited',
  'datefavourited',
  'savedat'
])

function ttSyncPlainObject(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function ttSyncCompactKey(key) {
  return String(key || '').trim().toLowerCase().replace(/[\s_-]+/g, '')
}

function ttSyncLinkKind(target) {
  if (typeof target?.url !== 'string') return ''
  if (target.url.includes('/photo/')) return 'photo'
  if (target.url.includes('/video/')) return 'video'
  return ''
}

function ttSyncIsShortLink(href) {
  if (typeof href !== 'string') return false
  const trimmed = href.trim()
  if (!trimmed || !URL.canParse(trimmed)) return false
  const url = new URL(trimmed)
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return false
  if (/^(?:vm|vt)\.tiktok\.com$/i.test(url.hostname)) return true
  return /^(?:www\.|m\.)?tiktok\.com$/i.test(url.hostname) && /^\/t\/[\w-]+/i.test(url.pathname)
}

function ttSyncTrimUrl(raw) {
  let text = String(raw || '')
  const open = { '(': 0, '[': 0, '{': 0 }
  const closing = { ')': '(', ']': '[', '}': '{' }
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ch in open) open[ch]++
    else if (ch in closing && --open[closing[ch]] < 0) {
      text = text.slice(0, i)
      break
    }
  }
  return text.replace(/[.,;:!?'"…。，、；：！？）】\]>]+$/u, '')
}

function ttSyncParseDate(value, now = Date.now()) {
  const maxTimestamp = now + TT_SYNC_LIMITS.maxFutureSkewMs
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0) return null
    let ms
    if (value >= 1e9 && value < 1e12) ms = Math.floor(value * 1000)
    else if (value >= 1e12) ms = Math.floor(value)
    else return null
    return Number.isSafeInteger(ms) && ms >= TT_SYNC_LIMITS.minTimestamp && ms <= maxTimestamp ? ms : null
  }
  if (typeof value !== 'string') return null
  const text = value.trim()
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(?:\s*(Z|UTC|([+-])(\d{2}):?(\d{2})))?$/i)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const hour = Number(match[4])
  const minute = Number(match[5])
  const second = Number(match[6])
  const millis = match[7] ? Number(match[7].padEnd(3, '0')) : 0
  const baseMs = Date.UTC(year, month - 1, day, hour, minute, second, millis)
  const check = new Date(baseMs)
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    check.getUTCHours() !== hour ||
    check.getUTCMinutes() !== minute ||
    check.getUTCSeconds() !== second
  ) return null
  let ms = baseMs
  if (match[9]) {
    const offH = Number(match[10])
    const offM = Number(match[11])
    if (offH > 14 || offM > 59) return null
    const sign = match[9] === '+' ? 1 : -1
    ms = baseMs - sign * (offH * 60 + offM) * 60000
  }
  return Number.isSafeInteger(ms) && ms >= TT_SYNC_LIMITS.minTimestamp && ms <= maxTimestamp ? ms : null
}

function ttSyncRecordCandidate(byKey, ordered, target, rawHref, savedAt, counts) {
  const existing = byKey.get(target.key)
  if (existing) {
    counts.duplicateInFile++
    if (existing.savedAt == null && savedAt != null) existing.savedAt = savedAt
    if (!existing.target.author && target.author && ttSyncLinkKind(existing.target) === ttSyncLinkKind(target)) {
      existing.target = target
      existing.rawHref = rawHref
    }
    return
  }
  const entry = { target, rawHref, savedAt: savedAt != null ? savedAt : null }
  byKey.set(target.key, entry)
  ordered.push(entry)
}

function ttSyncSummarizeCandidates(ordered, sectionPath, totalRows, counts, includeDates) {
  let videoCount = 0
  let photoCount = 0
  let undatedCount = 0
  const candidates = []
  for (const entry of ordered) {
    const kind = ttSyncLinkKind(entry.target)
    if (kind === 'photo') photoCount++
    else if (kind === 'video') videoCount++
    if (entry.savedAt == null) undatedCount++
    if (includeDates && entry.savedAt != null) candidates.push({ href: entry.rawHref, savedAt: entry.savedAt })
    else candidates.push({ href: entry.rawHref })
  }
  return {
    sectionPath,
    totalRows,
    empty: totalRows === 0,
    candidates,
    validCount: ordered.length,
    videoCount,
    photoCount,
    duplicateInFile: counts.duplicateInFile,
    invalidCount: counts.invalidCount,
    shortLinkCount: counts.shortLinkCount,
    undatedCount
  }
}

function ttSyncExtractSectionRows(value, path) {
  if (value === null) return { path, rows: [] }
  if (Array.isArray(value)) return { path, rows: value }
  if (!ttSyncPlainObject(value)) {
    throw Error('Format daftar Favorite Videos di berkas JSON tidak valid.')
  }
  const keys = Object.keys(value)
  if (!keys.length) return { path, rows: [] }
  const listMatches = keys.filter(key => TT_SYNC_FAVORITE_LIST_KEYS.has(ttSyncCompactKey(key)))
  if (listMatches.length !== 1) {
    throw Error('Format daftar Favorite Videos di berkas JSON tidak valid.')
  }
  const listKey = listMatches[0]
  const listValue = value[listKey]
  if (listValue === null) return { path: path + ' › ' + listKey, rows: [] }
  if (!Array.isArray(listValue)) {
    throw Error('Format daftar Favorite Videos di berkas JSON tidak valid.')
  }
  return { path: path + ' › ' + listKey, rows: listValue }
}

function ttSyncParseExportJson(data, now = Date.now()) {
  if (!ttSyncPlainObject(data)) {
    throw Error('Berkas JSON TikTok tidak valid. Pilih berkas ekspor JSON dari TikTok.')
  }
  if (data.format === 'loot' && Array.isArray(data.items)) {
    throw Error('Ini berkas cadangan Loot. Gunakan Kelola → Impor untuk memulihkan cadangan.')
  }

  const matches = []
  let sawOtherTikTokSection = false

  function walk(node, depth, prefix) {
    for (const key of Object.keys(node)) {
      const compact = ttSyncCompactKey(key)
      const value = node[key]
      const currentPath = prefix ? prefix + ' › ' + key : key
      if (TT_SYNC_FAVORITE_SECTIONS.has(compact)) {
        matches.push(ttSyncExtractSectionRows(value, currentPath))
        continue
      }
      if (depth === 0 && TT_SYNC_FAVORITE_LIST_KEYS.has(compact)) {
        if (value === null) matches.push({ path: currentPath, rows: [] })
        else if (Array.isArray(value)) matches.push({ path: currentPath, rows: value })
        else throw Error('Format daftar Favorite Videos di berkas JSON tidak valid.')
        continue
      }
      if (TT_SYNC_OTHER_SECTIONS.has(compact)) {
        sawOtherTikTokSection = true
        continue
      }
      if (depth < 2 && TT_SYNC_CONTAINERS.has(compact) && ttSyncPlainObject(value)) {
        walk(value, depth + 1, currentPath)
      }
    }
  }

  walk(data, 0, '')

  if (matches.length > 1) {
    throw Error('Berkas memuat lebih dari satu bagian Favorite Videos. Pilih berkas ekspor JSON asli dari TikTok.')
  }
  if (matches.length === 0) {
    if (sawOtherTikTokSection) {
      throw Error('Berkas ini hanya memuat bagian TikTok lain (seperti Like atau riwayat), bukan Favorite Videos.')
    }
    throw Error('Bagian Favorite Videos tidak ditemukan. Pilih berkas ekspor JSON dari TikTok.')
  }

  const { path: sectionPath, rows } = matches[0]
  if (rows.length > TT_SYNC_LIMITS.maxRows) {
    throw Error('Daftar Favorite Videos melebihi batas 10.000 entri per impor.')
  }

  const byKey = new Map()
  const ordered = []
  const counts = { duplicateInFile: 0, invalidCount: 0, shortLinkCount: 0 }
  let recognizedRows = 0

  for (const row of rows) {
    if (!ttSyncPlainObject(row)) {
      counts.invalidCount++
      continue
    }
    let hasLinkKey = false
    let hasDateKey = false
    let rawLink
    let rawDate
    for (const key of Object.keys(row)) {
      const compact = ttSyncCompactKey(key)
      if (!hasLinkKey && TT_SYNC_LINK_KEYS.has(compact)) {
        hasLinkKey = true
        rawLink = row[key]
      } else if (!hasDateKey && TT_SYNC_DATE_KEYS.has(compact)) {
        hasDateKey = true
        rawDate = row[key]
      }
    }
    if (hasLinkKey || hasDateKey) recognizedRows++
    if (typeof rawLink !== 'string' || !rawLink.trim()) {
      counts.invalidCount++
      continue
    }
    const href = rawLink.trim()
    if (href.length > TT_SYNC_LIMITS.maxUrlChars) {
      counts.invalidCount++
      continue
    }
    const target = parsePost(href, 'TikTok')
    if (!target) {
      counts.invalidCount++
      if (ttSyncIsShortLink(href)) counts.shortLinkCount++
      continue
    }
    const savedAt = hasDateKey ? ttSyncParseDate(rawDate, now) : null
    ttSyncRecordCandidate(byKey, ordered, target, href, savedAt, counts)
  }

  if (rows.length > 0 && recognizedRows === 0) {
    throw Error('Format baris Favorite Videos tidak dikenali. Pilih berkas ekspor JSON asli dari TikTok.')
  }
  if (ordered.length > TT_SYNC_LIMITS.maxBatch) {
    throw Error('Jumlah simpanan unik melebihi batas 5.000 entri per impor.')
  }

  return ttSyncSummarizeCandidates(ordered, sectionPath, rows.length, counts, true)
}

function ttSyncParseLinkText(text) {
  if (typeof text !== 'string') {
    throw Error('Daftar tautan TikTok tidak valid.')
  }
  if (text.length > TT_SYNC_LIMITS.maxLinksTextChars) {
    throw Error('Teks tautan terlalu panjang. Bagi menjadi beberapa kali impor.')
  }
  const lines = text.split(/\r?\n/)
  const byKey = new Map()
  const ordered = []
  const counts = { duplicateInFile: 0, invalidCount: 0, shortLinkCount: 0 }
  let tokenCount = 0
  let nonEmptyLines = 0

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) continue
    nonEmptyLines++
    const found = [...line.matchAll(/https?:\/\/[^\s<>"\x60“”‘’«»\u200b-\u200f\ufeff]+/gi)]
    if (!found.length) {
      counts.invalidCount++
      continue
    }
    for (const [match] of found) {
      tokenCount++
      if (tokenCount > TT_SYNC_LIMITS.maxPastedLinks) {
        throw Error('Jumlah tautan melebihi batas 500 tautan per impor.')
      }
      const href = ttSyncTrimUrl(match)
      if (!href || href.length > TT_SYNC_LIMITS.maxUrlChars) {
        counts.invalidCount++
        continue
      }
      const target = parsePost(href, 'TikTok')
      if (!target) {
        counts.invalidCount++
        if (ttSyncIsShortLink(href)) counts.shortLinkCount++
        continue
      }
      ttSyncRecordCandidate(byKey, ordered, target, href, null, counts)
    }
  }

  const totalRows = nonEmptyLines === 0 ? 0 : Math.max(tokenCount, nonEmptyLines)
  return ttSyncSummarizeCandidates(ordered, 'Tautan pilihan', totalRows, counts, false)
}
