// IG-02. One-way incremental local re-import for Instagram Saved JSON exports
// and desktop chosen Instagram links. No network access, alarms, scraping, or
// side effects when loaded.
const IG_SYNC_STORAGE_KEY = 'loot:igSync'
const IG_SYNC_MAX_FILE_BYTES = 16 * 1024 * 1024
const IG_SYNC_MAX_ENTRIES = 10000
const IG_SYNC_MAX_LINK_TEXT = 256 * 1024
const IG_SYNC_MAX_LINKS = 500
const IG_SYNC_MIN_TIME_MS = 1262304000000 // 2010-01-01T00:00:00.000Z
const IG_SYNC_FUTURE_SKEW_MS = 5 * 60 * 1000
const IG_SYNC_SAVED_KEY_RE = /^(?:saved\s*on|disimpan\s*pada|time\s*saved|waktu\s*simpan)$/i
const IG_SYNC_NON_SAVE_MAP_KEY_RE = /^(?:shared\s*by|dibagikan\s*oleh|author|owner|creator|penulis|pemilik|name|nama|creation\s*time|update\s*time|added\s*time)$/i
const IG_SYNC_COLLAB_KEY_RE = /^(?:shared\s*by|dibagikan\s*oleh|contributors?|kontributor|members?|anggota|collaborat(?:ors?|ive)|kolaborat(?:or|if))$/i
const IG_SYNC_COLLAB_VALUE_RE = /\b(?:collaborat(?:ive|ion)|shared|kolaboratif|bersama)\b/i

function igSyncIsPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

// Meta JSON exports sometimes encode UTF-8 bytes as Latin-1 code points.
// Guard TextDecoder for minimal worker VM environments.
function igSyncDecodeMetaText(value) {
  if (typeof value !== 'string' || !value) return ''
  if (typeof TextDecoder !== 'function') return value
  let hasHigh = false
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i)
    if (code > 0xff) return value
    if (code >= 0x80) hasHigh = true
  }
  if (!hasHigh) return value
  try {
    const bytes = new Uint8Array(value.length)
    for (let i = 0; i < value.length; i++) bytes[i] = value.charCodeAt(i)
    return new TextDecoder('utf-8', {fatal: true}).decode(bytes)
  } catch {
    return value
  }
}

function igSyncParseTimestamp(raw, now = Date.now()) {
  const limitMs = now + IG_SYNC_FUTURE_SKEW_MS
  const minSec = Math.floor(IG_SYNC_MIN_TIME_MS / 1000)
  const limitSec = Math.floor(limitMs / 1000)
  const fromNumber = value => {
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) return null
    if (value >= minSec && value <= limitSec) return value * 1000
    if (value >= IG_SYNC_MIN_TIME_MS && value <= limitMs) return value
    return null
  }
  const fromIso = value => {
    if (typeof value !== 'string') return null
    const trimmed = value.trim()
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:?\d{2})$/.test(trimmed)) return null
    const parsed = Date.parse(trimmed)
    if (!Number.isSafeInteger(parsed) || parsed < IG_SYNC_MIN_TIME_MS || parsed > limitMs) return null
    return parsed
  }
  if (typeof raw === 'number') return fromNumber(raw)
  if (typeof raw === 'string') return fromIso(raw)
  if (igSyncIsPlainObject(raw)) {
    for (const field of ['timestamp', 'savedAt', 'saved_at']) {
      const parsed = fromNumber(raw[field])
      if (parsed != null) return parsed
    }
    for (const field of ['value', 'savedAt', 'saved_at']) {
      const parsed = fromIso(raw[field])
      if (parsed != null) return parsed
    }
  }
  return null
}

function igSyncNormalizeHandle(value) {
  if (typeof value !== 'string') return ''
  const decoded = igSyncDecodeMetaText(value).trim().replace(/^@/, '')
  if (!decoded) return ''
  return instagramHandle(decoded) || ''
}

function igSyncNormalizeTitle(value, url, author) {
  if (typeof value !== 'string') return ''
  const cleaned = excerptText(igSyncDecodeMetaText(value))
  if (!cleaned) return ''
  if (/^Instagram$/i.test(cleaned)) return ''
  if (/^Saved(?:\s+(?:posts?|media|collection))?$/i.test(cleaned)) return ''
  if (cleaned === url) return ''
  if (author && (cleaned === author || '@' + cleaned === author)) return ''
  return cleaned
}

function igSyncHasCollaborativeMarker(obj) {
  if (!igSyncIsPlainObject(obj)) return false
  for (const key of Object.keys(obj)) {
    const decoded = igSyncDecodeMetaText(key).trim()
    if (IG_SYNC_COLLAB_KEY_RE.test(decoded)) return true
  }
  for (const field of ['type', 'privacy', 'collection_type', 'visibility']) {
    const val = obj[field]
    if (typeof val === 'string' && IG_SYNC_COLLAB_VALUE_RE.test(igSyncDecodeMetaText(val))) return true
  }
  if (igSyncIsPlainObject(obj.string_map_data)) {
    for (const [key, entry] of Object.entries(obj.string_map_data)) {
      const decodedKey = igSyncDecodeMetaText(key).trim()
      if (IG_SYNC_COLLAB_KEY_RE.test(decodedKey)) return true
      if (igSyncIsPlainObject(entry) && typeof entry.value === 'string' &&
          /^(?:type|privacy|collection\s*type|visibility|jenis|privasi)$/i.test(decodedKey) &&
          IG_SYNC_COLLAB_VALUE_RE.test(igSyncDecodeMetaText(entry.value))) {
        return true
      }
    }
  }
  return false
}

function igSyncFindSavedMapEntry(map, strictSavedKeyOnly = false) {
  if (!igSyncIsPlainObject(map)) return null
  const entries = Object.entries(map)
  for (const [key, val] of entries) {
    if (!igSyncIsPlainObject(val)) continue
    if (IG_SYNC_SAVED_KEY_RE.test(igSyncDecodeMetaText(key).trim())) {
      return {entry: val, isSaveTime: true}
    }
  }
  if (strictSavedKeyOnly) return null
  for (const [key, val] of entries) {
    if (!igSyncIsPlainObject(val) || typeof val.href !== 'string' || !val.href.trim()) continue
    if (!IG_SYNC_NON_SAVE_MAP_KEY_RE.test(igSyncDecodeMetaText(key).trim())) {
      return {entry: val, isSaveTime: true}
    }
  }
  for (const [, val] of entries) {
    if (igSyncIsPlainObject(val) && typeof val.href === 'string' && val.href.trim()) {
      return {entry: val, isSaveTime: false}
    }
  }
  return null
}

function igSyncExtractSavedMediaRow(row, now) {
  if (!igSyncIsPlainObject(row)) return {status: 'invalid'}
  if (igSyncHasCollaborativeMarker(row)) return {status: 'collaborative'}
  let href = ''
  let savedAt = null
  if (igSyncIsPlainObject(row.string_map_data)) {
    const found = igSyncFindSavedMapEntry(row.string_map_data, false)
    if (found) {
      if (typeof found.entry.href === 'string') href = found.entry.href.trim()
      if (found.isSaveTime) savedAt = igSyncParseTimestamp(found.entry, now)
    }
    if (!href) {
      for (const val of Object.values(row.string_map_data)) {
        if (igSyncIsPlainObject(val) && typeof val.href === 'string' && val.href.trim()) {
          href = val.href.trim()
          break
        }
      }
    }
  } else if (Array.isArray(row.string_list_data)) {
    const item = row.string_list_data.find(entry =>
      igSyncIsPlainObject(entry) && typeof entry.href === 'string' && entry.href.trim())
    if (item) {
      href = item.href.trim()
      savedAt = igSyncParseTimestamp(item, now) ?? igSyncParseTimestamp(row, now)
    }
  } else if (typeof row.href === 'string' || typeof row.url === 'string') {
    href = (typeof row.href === 'string' ? row.href : row.url).trim()
    savedAt = igSyncParseTimestamp(row, now)
  }
  if (!href) return {status: 'invalid'}
  const post = readInstagram(href)
  if (!post) return {status: 'invalid'}
  const author = post.author || igSyncNormalizeHandle(row.title)
  const title = igSyncNormalizeTitle(row.title, post.url, author)
  const entry = {url: href}
  if (author) entry.author = author
  if (title) entry.title = title
  if (savedAt != null) entry.savedAt = savedAt
  return {status: 'ok', entry}
}

function igSyncExtractCollectionItem(row, now) {
  if (!igSyncIsPlainObject(row)) return {status: 'invalid'}
  if (igSyncHasCollaborativeMarker(row)) return {status: 'collaborative'}
  let href = ''
  let savedAt = null
  if (igSyncIsPlainObject(row.string_map_data)) {
    const savedEntry = igSyncFindSavedMapEntry(row.string_map_data, true)
    if (savedEntry) {
      if (typeof savedEntry.entry.href === 'string') href = savedEntry.entry.href.trim()
      savedAt = igSyncParseTimestamp(savedEntry.entry, now)
    }
    if (!href) {
      for (const val of Object.values(row.string_map_data)) {
        if (igSyncIsPlainObject(val) && typeof val.href === 'string' && val.href.trim()) {
          href = val.href.trim()
          break
        }
      }
    }
    if (!href) return {status: 'header'}
  } else if (Array.isArray(row.string_list_data)) {
    const item = row.string_list_data.find(entry =>
      igSyncIsPlainObject(entry) && typeof entry.href === 'string' && entry.href.trim())
    if (!item) return {status: 'header'}
    href = item.href.trim()
  } else if (typeof row.href === 'string' || typeof row.url === 'string') {
    href = (typeof row.href === 'string' ? row.href : row.url).trim()
    if (!href) return {status: 'header'}
    savedAt = igSyncParseTimestamp(row.savedAt ?? row.saved_at, now)
  } else {
    return {status: 'header'}
  }
  const post = readInstagram(href)
  if (!post) return {status: 'invalid'}
  // Never copy collection names to author, title, group or topics.
  const entry = {url: href}
  if (post.author) entry.author = post.author
  if (savedAt != null) entry.savedAt = savedAt
  return {status: 'ok', entry}
}

function igSyncParseExport(data, now = Date.now()) {
  if (!igSyncIsPlainObject(data)) {
    throw Error('Format berkas tidak dikenali. Pilih berkas JSON Saved Instagram (misalnya saved_posts.json dari Pusat Akun).')
  }
  if (data.format === 'loot') {
    throw Error('Ini berkas cadangan Loot. Gunakan menu Kelola → Impor untuk memulihkan cadangan.')
  }
  let kind = ''
  let rows = null
  if (Array.isArray(data.saved_saved_media)) {
    kind = 'saved_saved_media'
    rows = data.saved_saved_media
  } else if (Array.isArray(data.saved_saved_collections)) {
    kind = 'saved_saved_collections'
    rows = data.saved_saved_collections
  } else {
    throw Error('Format berkas tidak dikenali. Pilih berkas JSON Saved Instagram (misalnya saved_posts.json dari Pusat Akun).')
  }

  let totalRaw = 0
  for (const row of rows) {
    totalRaw++
    if (kind === 'saved_saved_collections' && igSyncIsPlainObject(row) && Array.isArray(row.items)) {
      totalRaw += row.items.length
    }
    if (totalRaw > IG_SYNC_MAX_ENTRIES) {
      throw Error('Jumlah entri melebihi batas 10.000 baris per impor. Pilih rentang tanggal lebih pendek di Pusat Akun.')
    }
  }

  const entries = []
  let invalid = 0
  let skippedCollaborative = 0
  let totalInput = 0
  let inCollaborativeSection = false

  for (const row of rows) {
    if (kind === 'saved_saved_media') {
      totalInput++
      const parsed = igSyncExtractSavedMediaRow(row, now)
      if (parsed.status === 'ok') entries.push(parsed.entry)
      else if (parsed.status === 'collaborative') skippedCollaborative++
      else invalid++
      continue
    }

    if (igSyncIsPlainObject(row) && Array.isArray(row.items)) {
      if (igSyncHasCollaborativeMarker(row)) {
        skippedCollaborative++
        totalInput++
        continue
      }
      for (const item of row.items) {
        totalInput++
        const parsed = igSyncExtractCollectionItem(item, now)
        if (parsed.status === 'ok') entries.push(parsed.entry)
        else if (parsed.status === 'collaborative') skippedCollaborative++
        else if (parsed.status === 'header') totalInput--
        else invalid++
      }
      continue
    }

    const parsed = igSyncExtractCollectionItem(row, now)
    if (parsed.status === 'header') {
      inCollaborativeSection = false
      continue
    }
    if (parsed.status === 'collaborative') {
      let hasHref = false
      if (igSyncIsPlainObject(row?.string_map_data)) {
        hasHref = Object.values(row.string_map_data).some(val =>
          igSyncIsPlainObject(val) && typeof val.href === 'string' && val.href.trim())
      } else if (Array.isArray(row?.string_list_data)) {
        hasHref = row.string_list_data.some(val =>
          igSyncIsPlainObject(val) && typeof val.href === 'string' && val.href.trim())
      } else if (typeof row?.href === 'string' || typeof row?.url === 'string') {
        hasHref = Boolean((row.href || row.url).trim())
      }
      if (!hasHref) inCollaborativeSection = true
      skippedCollaborative++
      totalInput++
      continue
    }
    if (inCollaborativeSection && parsed.status === 'ok') {
      skippedCollaborative++
      totalInput++
      continue
    }
    totalInput++
    if (parsed.status === 'ok') entries.push(parsed.entry)
    else invalid++
  }

  return {
    kind,
    entries,
    invalid,
    skippedCollaborative,
    totalInput,
    empty: totalInput === 0 && invalid === 0 && skippedCollaborative === 0
  }
}

function igSyncCleanUrlToken(raw) {
  let value = String(raw || '').trim()
  while (value) {
    const last = value[value.length - 1]
    if (/[.,;:!?'"`>\]}]/.test(last)) {
      value = value.slice(0, -1)
    } else if (last === ')') {
      const open = (value.match(/\(/g) || []).length
      const close = (value.match(/\)/g) || []).length
      if (close > open) value = value.slice(0, -1)
      else break
    } else {
      break
    }
  }
  return value
}

function igSyncParseLinks(text) {
  if (typeof text !== 'string') throw Error('Daftar tautan tidak valid.')
  if (text.length > IG_SYNC_MAX_LINK_TEXT) {
    throw Error('Teks tautan melebihi batas 256 KiB. Bagi impor menjadi beberapa bagian.')
  }
  if (!text.trim()) {
    return {entries: [], invalid: 0, totalInput: 0, empty: true}
  }
  const entries = []
  let invalid = 0
  let totalInput = 0
  const urlRe = /https?:\/\/[^\s<>"'`]+/gi
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line) continue
    const matches = line.match(urlRe)
    if (!matches) {
      totalInput++
      invalid++
      if (totalInput > IG_SYNC_MAX_LINKS) {
        throw Error('Jumlah tautan melebihi batas 500 tautan per impor.')
      }
      continue
    }
    for (const token of matches) {
      totalInput++
      if (totalInput > IG_SYNC_MAX_LINKS) {
        throw Error('Jumlah tautan melebihi batas 500 tautan per impor.')
      }
      const cleaned = igSyncCleanUrlToken(token)
      const post = readInstagram(cleaned)
      if (!post) {
        invalid++
        continue
      }
      const entry = {url: cleaned}
      if (post.author) entry.author = post.author
      entries.push(entry)
    }
  }
  return {entries, invalid, totalInput, empty: totalInput === 0}
}

function igSyncParseHtmlLinks(html) {
  if (typeof DOMParser !== 'function' || typeof html !== 'string' || !html || html.length > IG_SYNC_MAX_LINK_TEXT * 4) {
    return []
  }
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const seen = new Set()
  const urls = []
  for (const anchor of doc.querySelectorAll('a[href]')) {
    const href = anchor.getAttribute('href')
    if (!href) continue
    let resolved = href.trim()
    if (!resolved) continue
    if (!/^https?:/i.test(resolved) && URL.canParse(resolved, 'https://www.instagram.com/')) {
      resolved = new URL(resolved, 'https://www.instagram.com/').href
    }
    const post = readInstagram(resolved)
    if (!post || seen.has(post.key)) continue
    seen.add(post.key)
    urls.push(post.url)
    if (urls.length >= IG_SYNC_MAX_LINKS) break
  }
  return urls
}

async function igSyncReadStatus() {
  const saved = (await local.get(IG_SYNC_STORAGE_KEY))[IG_SYNC_STORAGE_KEY]
  return {status: igSyncIsPlainObject(saved) ? saved : null}
}

function igSyncValidCount(value) {
  if (value === undefined) return 0
  if (!Number.isSafeInteger(value) || value < 0 || value > IG_SYNC_MAX_ENTRIES) {
    throw Error('Jumlah entri impor tidak valid.')
  }
  return value
}

async function igSyncImport(payload) {
  if (!igSyncIsPlainObject(payload)) throw Error('Data impor Instagram tidak valid.')
  const mode = payload.mode
  if (mode !== 'export' && mode !== 'links') throw Error('Mode impor Instagram tidak dikenal.')
  if (!Array.isArray(payload.entries)) throw Error('Daftar entri impor tidak valid.')
  const maxEntries = mode === 'export' ? IG_SYNC_MAX_ENTRIES : IG_SYNC_MAX_LINKS
  if (payload.entries.length > maxEntries) {
    throw Error(mode === 'export'
      ? 'Jumlah entri melebihi batas 10.000 baris per impor.'
      : 'Jumlah tautan melebihi batas 500 tautan per impor.')
  }
  const clientInvalid = igSyncValidCount(payload.clientInvalid)
  const skippedCollaborative = igSyncValidCount(payload.skippedCollaborative)
  const now = Date.now()
  const pending = new Map()
  let invalid = clientInvalid
  let duplicates = 0

  for (const raw of payload.entries) {
    if (!igSyncIsPlainObject(raw) || typeof raw.url !== 'string') {
      invalid++
      continue
    }
    const post = parsePost(raw.url, 'Instagram')
    if (!post || !post.key.startsWith('ig:')) {
      invalid++
      continue
    }
    const author = post.author || igSyncNormalizeHandle(raw.author)
    const title = mode === 'export' ? igSyncNormalizeTitle(raw.title, post.url, author) : ''
    const savedAt = mode === 'export' ? igSyncParseTimestamp(raw.savedAt, now) : null
    const isReel = post.url.includes('/reel/')
    const existing = pending.get(post.key)
    if (!existing) {
      pending.set(post.key, {
        post,
        rawUrls: new Set([raw.url]),
        author,
        title,
        savedAt,
        isReel
      })
      continue
    }
    duplicates++
    existing.rawUrls.add(raw.url)
    if (!existing.author && author) existing.author = author
    if (!existing.title && title) existing.title = title
    if (isReel) existing.isReel = true
    if (savedAt != null && (existing.savedAt == null || savedAt < existing.savedAt)) {
      existing.savedAt = savedAt
    }
  }

  if (!pending.size) {
    const totalInput = duplicates + invalid + skippedCollaborative
    return {
      mode,
      empty: totalInput === 0,
      added: 0,
      skipped: duplicates + skippedCollaborative,
      existing: 0,
      duplicates,
      removed: 0,
      skippedCollaborative,
      invalid,
      undated: 0,
      upgraded: 0,
      totalInput,
      keys: []
    }
  }

  const records = await local.get(null)
  const {updates, obsolete} = planLinkUpgrades(records, pending)
  const hasWebMarkers = Object.keys(records).some(key => key.startsWith('removedWeb:'))
  let added = 0
  let existingCount = 0
  let removedCount = 0
  let undatedCount = 0
  let orderIndex = 0
  const usedSavedAt = new Map()
  const addedKeys = []

  for (const [key, entry] of pending) {
    const stored = records[key]
    if (stored?.removed) {
      removedCount++
      continue
    }
    if (!stored && hasWebMarkers) {
      let wasRemoved = false
      for (const candidateUrl of entry.rawUrls) {
        if (await previousWebRemoval(records, candidateUrl, entry.post)) {
          wasRemoved = true
          break
        }
      }
      if (wasRemoved) {
        removedCount++
        continue
      }
    }
    if (stored) {
      existingCount++
      const next = {...stored}
      let changed = false
      if (Object.hasOwn(next, 'bookmarkIds')) {
        delete next.bookmarkIds
        changed = true
      }
      if (!next.author && entry.author) {
        next.author = entry.author
        changed = true
      }
      if (entry.title && (!next.title || next.title === excerptText(next.url))) {
        next.title = entry.title
        changed = true
      }
      if (entry.isReel && !next.video) {
        next.video = {}
        changed = true
      }
      if (entry.savedAt != null && entry.savedAt < next.at) {
        next.at = entry.savedAt
        changed = true
      }
      if (changed) {
        updates[key] = next
        records[key] = next
      }
      continue
    }

    const target = entry.author ? {...entry.post, author: entry.author} : entry.post
    const item = capturedItem(target, entry.title, entry.savedAt ?? now)
    if (entry.isReel && !item.video) item.video = {}
    if (entry.savedAt == null) {
      undatedCount++
      if (pending.size > 1) item.sortAt = now - orderIndex
    } else {
      const tieCount = usedSavedAt.get(entry.savedAt) || 0
      usedSavedAt.set(entry.savedAt, tieCount + 1)
      if (tieCount > 0) item.sortAt = entry.savedAt - tieCount
    }
    orderIndex++
    updates[key] = item
    records[key] = item
    added++
    addedKeys.push(key)
  }

  const totalInput = pending.size + duplicates + invalid + skippedCollaborative
  const skipped = existingCount + duplicates + removedCount + skippedCollaborative
  // Store only anonymous counters in loot:igSync (never URLs, handles, captions, or collection names).
  const summary = {
    lastImportAt: now,
    lastMode: mode,
    added,
    skipped,
    existing: existingCount,
    duplicates,
    removed: removedCount,
    skippedCollaborative,
    invalid,
    undated: undatedCount,
    upgraded: obsolete.length,
    totalInput
  }
  updates[IG_SYNC_STORAGE_KEY] = summary
  try {
    await commitCaptures(updates, obsolete)
  } catch {
    throw Error('Gagal menyimpan hasil impor. Periksa ruang penyimpanan browser.')
  }
  return {
    mode,
    empty: false,
    added,
    skipped,
    existing: existingCount,
    duplicates,
    removed: removedCount,
    skippedCollaborative,
    invalid,
    undated: undatedCount,
    upgraded: obsolete.length,
    totalInput,
    keys: addedKeys
  }
}

async function igSyncHandleMessage(message, sender) {
  if (sender?.url !== chrome.runtime.getURL('library.html')) {
    throw Error('Sumber impor Instagram tidak diizinkan.')
  }
  if (message.action === 'igSyncStatus') return igSyncReadStatus()
  if (message.action === 'igSyncImport') return igSyncImport(message)
  throw Error('Aksi Instagram tidak dikenal.')
}
