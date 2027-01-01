// X-02 · Bookmark X/Twitter (manual, satu arah, lokal per profil).
// Dimuat di worker.js setelah trash.js. Tidak memakai alarm, auto-sync,
// scraping, endpoint privat, atau penyimpanan token OAuth.

const X_SYNC_PREFS_KEY = 'loot:xSync'
const X_SYNC_RUN_KEY = 'loot:xSyncRun'
const X_SYNC_AUTH_URL = 'https://x.com/i/oauth2/authorize'
const X_SYNC_TOKEN_URL = 'https://api.x.com/2/oauth2/token'
const X_SYNC_ME_URL = 'https://api.x.com/2/users/me'
const X_SYNC_BOOKMARKS_BASE = 'https://api.x.com/2/users/'
const X_SYNC_SCOPES = 'bookmark.read tweet.read users.read'
const X_SYNC_REQUIRED_SCOPES = ['bookmark.read', 'tweet.read', 'users.read']
const X_SYNC_PAGE_SIZES = [10, 20, 50]
const X_SYNC_MAX_PAGES = [1, 2, 3]
const X_SYNC_MAX_FILE_BYTES = 10 * 1024 * 1024
const X_SYNC_MAX_ENTRIES = 5000
const X_SYNC_TIMEOUT_MS = 20000
const X_SYNC_MIN_RETRY_MS = 15000
const X_SYNC_MAX_RETRY_MS = 24 * 60 * 60 * 1000
const X_SYNC_ID_RE = /^[1-9]\d{0,19}$/
const X_SYNC_HANDLE_RE = /^@?(\w{1,15})$/
const X_SYNC_CLIENT_ID_RE = /^[A-Za-z0-9._:-]{8,128}$/
const X_SYNC_FILTERED_TYPE_RE = /^(?:like|likes|favorite|favorites|retweet|retweets|repost|reposts|reply|replies|quote|quoted)$/i
const X_SYNC_NON_BOOKMARK_ROOT_RE = /^(?:like|likes|favorite|favorites|retweet|retweets|repost|reposts|reply|replies)$/i
const X_SYNC_YTD_RE = /^window\.YTD\.([A-Za-z0-9_]+)\.part\d+\s*=\s*([\s\S]+)$/
const X_SYNC_SCRIPT_OR_HTML_RE = /^(?:function\b|async\s+function\b|const\b|let\b|var\b|import\b|export\b|window\.|globalThis\.|document\.|self\.|\(function\b|<!doctype\b|<html\b|<script\b)/i
const X_SYNC_CSV_IGNORED_COL_RE = /^(?:quoted?|retweet|repost|reply|in_reply_to|parent|referenced)/i

// Hanya hidup di memori worker. Jangan pernah disimpan ke storage, kartu, cadangan, atau log.
let xSyncAuth = null
let xSyncRunMeta = null
let xSyncAbort = null
let xSyncGeneration = 0

function xSyncSession() {
  return typeof session !== 'undefined' ? session : chrome.storage?.session
}

function xSyncClearAuth() {
  xSyncAuth = null
  xSyncRunMeta = null
}

function xSyncRedirectUrl() {
  if (typeof chrome !== 'undefined' && chrome.identity?.getRedirectURL) {
    return chrome.identity.getRedirectURL('x-sync')
  }
  return typeof chrome !== 'undefined' && chrome.runtime?.id
    ? 'https://' + chrome.runtime.id + '.chromiumapp.org/x-sync'
    : ''
}

function xSyncBase64Url(bytes) {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i])
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function xSyncSha256(text) {
  const bytes = new TextEncoder().encode(String(text))
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  let hex = ''
  for (let i = 0; i < digest.length; i++) hex += digest[i].toString(16).padStart(2, '0')
  return { bytes: digest, hex }
}

async function xSyncAccountHash(userId) {
  return 'x-acct:' + (await xSyncSha256('x-user:' + userId)).hex
}

function xSyncRandomString(byteCount) {
  const bytes = new Uint8Array(byteCount)
  crypto.getRandomValues(bytes)
  return xSyncBase64Url(bytes)
}

function xSyncValidClientId(value) {
  return typeof value === 'string' && X_SYNC_CLIENT_ID_RE.test(value.trim())
}

function xSyncValidPageSize(value) {
  const n = Number(value)
  return X_SYNC_PAGE_SIZES.includes(n) ? n : 20
}

function xSyncValidMaxPages(value) {
  const n = Number(value)
  return X_SYNC_MAX_PAGES.includes(n) ? n : 1
}

function xSyncFormatRetryTime(ms) {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(ms))
  } catch {
    return new Date(ms).toLocaleString('id-ID')
  }
}

function xSyncParseTimestamp(value) {
  const now = Date.now()
  if (value == null || value === '') return null
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || value <= 0) return null
    const ms = value < 1e12 ? value * 1000 : value
    return ms > 0 && ms <= now + 86400000 ? ms : null
  }
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) return null
    if (/^\d{10,13}$/.test(trimmed)) {
      const numeric = Number(trimmed)
      if (!Number.isSafeInteger(numeric) || numeric <= 0) return null
      const ms = trimmed.length === 10 ? numeric * 1000 : numeric
      return ms > 0 && ms <= now + 86400000 ? ms : null
    }
    const parsed = Date.parse(trimmed)
    return Number.isFinite(parsed) && parsed > 0 && parsed <= now + 86400000 ? parsed : null
  }
  return null
}

// ID status X dapat melampaui Number.MAX_SAFE_INTEGER. Selalu tolak angka JS dan
// pertahankan ID sebagai string desimal murni melalui readXPost + parsePost.
function xSyncCanonicalPost(rawUrl, rawId, rawHandle) {
  let cleanId = null
  if (rawId != null && rawId !== '') {
    if (typeof rawId !== 'string') return null
    const trimmedId = rawId.trim()
    if (!X_SYNC_ID_RE.test(trimmedId)) return null
    cleanId = trimmedId
  }

  let urlPost = null
  let cleanRawUrl = ''
  if (typeof rawUrl === 'string' && rawUrl.trim()) {
    cleanRawUrl = rawUrl.trim()
    urlPost = readXPost(cleanRawUrl)
    if (!urlPost) return null
  }

  if (!urlPost && !cleanId) return null
  const urlId = urlPost ? urlPost.key.slice(2) : null
  if (urlId && cleanId && urlId !== cleanId) return null

  const id = urlId || cleanId
  if (!X_SYNC_ID_RE.test(id)) return null

  let handle = ''
  if (typeof rawHandle === 'string') {
    const match = X_SYNC_HANDLE_RE.exec(rawHandle.trim())
    if (match && match[1].toLowerCase() !== 'i') handle = match[1]
  }
  if (!handle && urlPost?.author?.startsWith('@')) {
    const fromAuthor = urlPost.author.slice(1)
    if (/^\w{1,15}$/.test(fromAuthor) && fromAuthor.toLowerCase() !== 'i') handle = fromAuthor
  }

  const candidateUrl = urlPost
    ? (handle && urlPost.url.includes('/i/status/')
        ? 'https://x.com/' + handle + '/status/' + id
        : urlPost.url)
    : 'https://x.com/' + (handle || 'i') + '/status/' + id

  const finalPost = parsePost(candidateUrl, 'X')
  if (!finalPost || finalPost.key !== 'x:' + id) return null
  const result = {
    source: 'X',
    key: finalPost.key,
    id,
    url: finalPost.url,
    rawUrl: cleanRawUrl || finalPost.url
  }
  if (finalPost.author) result.author = finalPost.author
  else if (handle) result.author = '@' + handle
  return result
}

async function xSyncGetPrefs() {
  const stored = (await local.get(X_SYNC_PREFS_KEY))[X_SYNC_PREFS_KEY]
  const raw = stored && typeof stored === 'object' ? stored : {}
  return {
    clientId: xSyncValidClientId(raw.clientId) ? raw.clientId.trim() : '',
    pageSize: xSyncValidPageSize(raw.pageSize),
    maxPages: xSyncValidMaxPages(raw.maxPages),
    accountHash: typeof raw.accountHash === 'string' && raw.accountHash.startsWith('x-acct:') ? raw.accountHash : '',
    retryAfterUntil: Number.isSafeInteger(raw.retryAfterUntil) && raw.retryAfterUntil > 0 ? raw.retryAfterUntil : 0,
    lastResult: raw.lastResult && typeof raw.lastResult === 'object' ? raw.lastResult : null
  }
}

async function xSyncSavePrefs(patch) {
  const current = await xSyncGetPrefs()
  const next = { ...current, ...patch }
  await local.set({ [X_SYNC_PREFS_KEY]: next })
  return next
}

function xSyncEmptyStats() {
  return {
    totalRows: 0,
    skippedDuplicate: 0,
    skippedProtected: 0,
    skippedFiltered: 0,
    skippedInvalid: 0
  }
}

function xSyncPickString(obj, keys) {
  if (!obj || typeof obj !== 'object') return ''
  for (const key of keys) {
    if (typeof obj[key] === 'string' && obj[key].trim()) return obj[key].trim()
  }
  return ''
}

function xSyncPickId(obj, row) {
  const idKeys = ['id_str', 'rest_id', 'tweet_id', 'tweetId', 'status_id', 'post_id', 'id']
  const sources = row && row !== obj ? [obj, row] : [obj]
  let sawNonString = false
  for (const src of sources) {
    if (!src || typeof src !== 'object') continue
    for (const key of idKeys) {
      if (!(key in src) || src[key] == null || src[key] === '') continue
      if (typeof src[key] === 'string' && src[key].trim()) return { value: src[key].trim(), badType: false }
      sawNonString = true
    }
  }
  return { value: null, badType: sawNonString }
}

function xSyncIsProtectedFlag(value) {
  if (value === true) return true
  if (typeof value === 'string') return /^(?:true|1|yes|ya)$/i.test(value.trim())
  return false
}

function xSyncAddParsedEntry(map, stats, post, title, savedAt) {
  const existing = map.get(post.key)
  if (existing) {
    stats.skippedDuplicate++
    if (!existing.author && post.author) {
      existing.author = post.author
      if (existing.url.includes('/i/status/') && !post.url.includes('/i/status/')) {
        existing.url = post.url
      }
    }
    if (!existing.title && title) existing.title = title
    if (existing.savedAt == null && savedAt != null) existing.savedAt = savedAt
    return
  }
  const entry = {
    source: 'X',
    key: post.key,
    id: post.id,
    url: post.url,
    rawUrl: post.rawUrl
  }
  if (post.author) entry.author = post.author
  if (title) entry.title = excerptText(title)
  if (savedAt != null) entry.savedAt = savedAt
  map.set(post.key, entry)
}

function xSyncParseCsvLine(line, delimiter) {
  const cells = []
  let current = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (quoted) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"'
          i++
        } else quoted = false
      } else current += ch
    } else if (ch === '"') {
      quoted = true
    } else if (ch === delimiter) {
      cells.push(current)
      current = ''
    } else current += ch
  }
  if (quoted) return null
  cells.push(current)
  return cells
}

function xSyncDetectCsvDelimiter(headerLine) {
  const counts = [',', ';', '\t'].map(delim => {
    const parsed = xSyncParseCsvLine(headerLine, delim)
    return { delim, count: parsed ? parsed.length : 0 }
  })
  counts.sort((a, b) => b.count - a.count)
  return counts[0].count >= 2 ? counts[0].delim : null
}

function xSyncParseCsv(text) {
  const lines = text.split(/\r?\n/)
  const firstIndex = lines.findIndex(line => line.trim())
  if (firstIndex < 0) return null
  const headerLine = lines[firstIndex]
  const delim = xSyncDetectCsvDelimiter(headerLine)
  if (!delim) return null
  const rawHeaders = xSyncParseCsvLine(headerLine, delim)
  if (!rawHeaders || rawHeaders.length < 2) return null
  const headers = rawHeaders.map(name => name.trim().toLowerCase().replace(/\s+/g, '_'))

  const urlCols = ['url', 'bookmark_url', 'tweet_url', 'post_url', 'status_url', 'permalink', 'link', 'full_url']
  const idCols = ['id_str', 'rest_id', 'tweet_id', 'status_id', 'post_id', 'id']
  const handleCols = ['screen_name', 'username', 'handle', 'author_username', 'author']
  const textCols = ['full_text', 'text', 'title', 'caption']
  const dateCols = ['bookmarked_at', 'saved_at', 'added_at']
  const typeCols = ['type', 'kind', 'collection']
  const protectedCols = ['protected', 'is_protected', 'author_protected']

  const hasPrimaryCol = headers.some(h => urlCols.includes(h) || idCols.includes(h))
  if (!hasPrimaryCol) return null

  const hasLikeHeader = headers.some(h => /^(?:like|likes|liked_at|favorite|favorites)$/.test(h))
  const hasBookmarkHeader = headers.some(h => /^(?:bookmark|bookmarks|bookmark_url|bookmarked_at|saved_at)$/.test(h))
  if (hasLikeHeader && !hasBookmarkHeader) {
    throw Error('File CSV tampak berasal dari daftar Likes, bukan Bookmark. Loot tidak mencampur Likes ke Bookmark.')
  }

  // Abaikan seluruh kolom referensi (quote, retweet, repost, reply, parent).
  const activeIndexes = headers.map((h, i) => (X_SYNC_CSV_IGNORED_COL_RE.test(h) ? -1 : i)).filter(i => i >= 0)
  const findCol = candidates => {
    for (const candidate of candidates) {
      const idx = activeIndexes.find(i => headers[i] === candidate)
      if (idx !== undefined) return idx
    }
    return -1
  }

  const colUrl = findCol(urlCols)
  const colId = findCol(idCols)
  const colHandle = findCol(handleCols)
  const colText = findCol(textCols)
  const colDate = findCol(dateCols)
  const colType = findCol(typeCols)
  const colProtected = findCol(protectedCols)

  const dataLines = []
  for (let i = firstIndex + 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue
    dataLines.push(lines[i])
    if (dataLines.length > X_SYNC_MAX_ENTRIES) {
      throw Error('Jumlah entri melebihi batas ' + X_SYNC_MAX_ENTRIES.toLocaleString('id-ID') + ' baris per impor.')
    }
  }
  if (!dataLines.length) throw Error('File CSV tidak berisi entri bookmark.')

  const entries = new Map()
  const stats = xSyncEmptyStats()
  stats.totalRows = dataLines.length

  for (const line of dataLines) {
    const cells = xSyncParseCsvLine(line, delim)
    if (!cells) {
      stats.skippedInvalid++
      continue
    }
    const typeValue = colType >= 0 ? (cells[colType] || '').trim() : ''
    if (typeValue && X_SYNC_FILTERED_TYPE_RE.test(typeValue)) {
      stats.skippedFiltered++
      continue
    }
    const protectedValue = colProtected >= 0 ? cells[colProtected] : false
    if (xSyncIsProtectedFlag(protectedValue)) {
      stats.skippedProtected++
      continue
    }
    const rawUrl = colUrl >= 0 ? (cells[colUrl] || '').trim() : ''
    const rawId = colId >= 0 ? (cells[colId] || '').trim() : ''
    const rawHandle = colHandle >= 0 ? (cells[colHandle] || '').trim() : ''
    const rawTitle = colText >= 0 ? (cells[colText] || '').trim() : ''
    const savedAt = colDate >= 0 ? xSyncParseTimestamp(cells[colDate]) : null
    const post = xSyncCanonicalPost(rawUrl || null, rawId || null, rawHandle || null)
    if (!post) {
      stats.skippedInvalid++
      continue
    }
    xSyncAddParsedEntry(entries, stats, post, rawTitle, savedAt)
  }

  return { entries: [...entries.values()], stats }
}

function xSyncParseJsonRows(parsed) {
  if (!parsed || typeof parsed !== 'object') {
    throw Error('Format JSON bookmark tidak dikenali.')
  }
  if (!Array.isArray(parsed)) {
    if (parsed.format === 'loot') {
      throw Error('Ini adalah file cadangan Loot. Gunakan menu Kelola → Impor untuk memulihkan cadangan.')
    }
    const rootType = xSyncPickString(parsed, ['type', 'kind', 'collection'])
    if (rootType && X_SYNC_NON_BOOKMARK_ROOT_RE.test(rootType)) {
      throw Error('File ini bukan daftar Bookmark X (' + rootType + '). Loot menolak mencampur Likes, repost, atau balasan.')
    }
    const hasBookmarkList = Array.isArray(parsed.bookmarks) || Array.isArray(parsed.data) || Array.isArray(parsed.items)
    const hasOtherList = ['likes', 'favorites', 'retweets', 'reposts', 'replies'].some(k => Array.isArray(parsed[k]))
    if (!hasBookmarkList && hasOtherList) {
      throw Error('File ini berisi daftar selain Bookmark (seperti Likes atau balasan). Impor dibatalkan.')
    }
  }

  const rows = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed.bookmarks)
      ? parsed.bookmarks
      : Array.isArray(parsed.data)
        ? parsed.data
        : Array.isArray(parsed.items)
          ? parsed.items
          : null
  if (!Array.isArray(rows)) {
    throw Error('Struktur JSON tidak memiliki daftar bookmarks, data, atau items.')
  }
  if (!rows.length) {
    throw Error('File tidak berisi entri bookmark.')
  }
  if (rows.length > X_SYNC_MAX_ENTRIES) {
    throw Error('Jumlah entri melebihi batas ' + X_SYNC_MAX_ENTRIES.toLocaleString('id-ID') + ' baris per impor.')
  }

  // Hanya baca includes.users untuk memeriksa flag protected. Jangan pernah membaca
  // includes.tweets, includes.posts, referenced_tweets, quoted_*, retweeted_*, atau replies.
  const usersById = new Map()
  if (!Array.isArray(parsed) && Array.isArray(parsed.includes?.users)) {
    for (const user of parsed.includes.users) {
      if (user && typeof user.id === 'string' && X_SYNC_ID_RE.test(user.id)) {
        usersById.set(user.id, user)
      }
    }
  }

  const entries = new Map()
  const stats = xSyncEmptyStats()
  stats.totalRows = rows.length

  const urlKeys = ['url', 'bookmark_url', 'tweet_url', 'post_url', 'status_url', 'permalink', 'link', 'full_url']
  const handleKeys = ['screen_name', 'username', 'handle', 'author_username']
  const textKeys = ['full_text', 'text', 'title', 'caption']
  const dateKeys = ['bookmarked_at', 'saved_at', 'added_at']

  for (const row of rows) {
    if (typeof row === 'string') {
      const post = xSyncCanonicalPost(row, null, null)
      if (!post) {
        stats.skippedInvalid++
        continue
      }
      xSyncAddParsedEntry(entries, stats, post, '', null)
      continue
    }
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      stats.skippedInvalid++
      continue
    }
    if (row.like && !row.bookmark) {
      stats.skippedFiltered++
      continue
    }
    const rowType = xSyncPickString(row, ['type', 'kind', 'collection'])
    if (rowType && X_SYNC_FILTERED_TYPE_RE.test(rowType)) {
      stats.skippedFiltered++
      continue
    }
    if (row.liked_at != null && row.bookmarked_at == null && !row.bookmark) {
      stats.skippedFiltered++
      continue
    }

    const obj = (row.bookmark && typeof row.bookmark === 'object' && !Array.isArray(row.bookmark))
      ? row.bookmark
      : (row.tweet && typeof row.tweet === 'object' && !Array.isArray(row.tweet))
        ? row.tweet
        : (row.post && typeof row.post === 'object' && !Array.isArray(row.post))
          ? row.post
          : row

    const objType = xSyncPickString(obj, ['type', 'kind', 'collection'])
    if (objType && X_SYNC_FILTERED_TYPE_RE.test(objType)) {
      stats.skippedFiltered++
      continue
    }
    if (obj.is_retweet === true || obj.is_repost === true || obj.is_reply === true || obj.is_quote === true) {
      stats.skippedFiltered++
      continue
    }
    if (obj !== row && obj.liked_at != null && obj.bookmarked_at == null && !row.bookmark) {
      stats.skippedFiltered++
      continue
    }

    const authorId = typeof obj.author_id === 'string'
      ? obj.author_id
      : (typeof row.author_id === 'string' ? row.author_id : '')
    const includedUser = authorId ? usersById.get(authorId) : null
    if (
      xSyncIsProtectedFlag(obj.protected) ||
      xSyncIsProtectedFlag(row.protected) ||
      xSyncIsProtectedFlag(obj.user?.protected) ||
      xSyncIsProtectedFlag(obj.author?.protected) ||
      xSyncIsProtectedFlag(includedUser?.protected)
    ) {
      stats.skippedProtected++
      continue
    }

    const rawUrl = xSyncPickString(obj, urlKeys) || (obj !== row ? xSyncPickString(row, urlKeys) : '')
    const idInfo = xSyncPickId(obj, row)
    if (!rawUrl && !idInfo.value && idInfo.badType) {
      stats.skippedInvalid++
      continue
    }
    const rawHandle = xSyncPickString(obj, handleKeys) ||
      xSyncPickString(obj.user, ['screen_name', 'username']) ||
      xSyncPickString(obj.author, ['username', 'screen_name']) ||
      xSyncPickString(includedUser, ['username', 'screen_name']) ||
      (obj !== row ? xSyncPickString(row, handleKeys) : '')
    const post = xSyncCanonicalPost(rawUrl || null, idInfo.value, rawHandle || null)
    if (!post) {
      stats.skippedInvalid++
      continue
    }

    const title = xSyncPickString(obj, textKeys) || (obj !== row ? xSyncPickString(row, textKeys) : '')
    // Jangan pernah gunakan created_at sebagai waktu simpan bookmark.
    const rawSavedAt = xSyncPickString(obj, dateKeys) ||
      (typeof obj.bookmarked_at === 'number' ? obj.bookmarked_at :
        typeof obj.saved_at === 'number' ? obj.saved_at :
          typeof obj.added_at === 'number' ? obj.added_at : null) ||
      (obj !== row
        ? (xSyncPickString(row, dateKeys) ||
            (typeof row.bookmarked_at === 'number' ? row.bookmarked_at :
              typeof row.saved_at === 'number' ? row.saved_at :
                typeof row.added_at === 'number' ? row.added_at : null))
        : null)
    const savedAt = rawSavedAt != null ? xSyncParseTimestamp(rawSavedAt) : null
    xSyncAddParsedEntry(entries, stats, post, title, savedAt)
  }

  return { entries: [...entries.values()], stats }
}

function xSyncParseUrlList(text) {
  const lines = text.split(/\r?\n/)
  const entries = new Map()
  const stats = xSyncEmptyStats()
  let count = 0
  for (const rawLine of lines) {
    const trimmed = rawLine.trim()
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//')) continue
    count++
    if (count > X_SYNC_MAX_ENTRIES) {
      throw Error('Jumlah entri melebihi batas ' + X_SYNC_MAX_ENTRIES.toLocaleString('id-ID') + ' baris per impor.')
    }
    let cleaned = trimmed.replace(/^(?:[-*•]\s+|\d+[.)]\s+)/, '').trim()
    if ((cleaned.startsWith('<') && cleaned.endsWith('>')) ||
        (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
        (cleaned.startsWith("'") && cleaned.endsWith("'"))) {
      cleaned = cleaned.slice(1, -1).trim()
    }
    if (!cleaned || /\s/.test(cleaned)) {
      stats.skippedInvalid++
      continue
    }
    const post = xSyncCanonicalPost(cleaned, null, null)
    if (!post) {
      stats.skippedInvalid++
      continue
    }
    xSyncAddParsedEntry(entries, stats, post, '', null)
  }
  if (!count) throw Error('File tidak berisi tautan status X.')
  stats.totalRows = count
  return { entries: [...entries.values()], stats }
}

// Parse teks lokal secara murni tanpa eval, Function, atau eksekusi skrip apa pun.
function xSyncParseLocalFile(text, fileName = '') {
  if (typeof text !== 'string') throw Error('Isi file tidak terbaca.')
  if (/\.zip$/i.test(String(fileName)) || text.startsWith('PK\u0003\u0004') ||
      text.startsWith('PK\u0005\u0006') || text.startsWith('PK\u0007\u0008') ||
      text.includes('\u0000')) {
    throw Error('Jangan unggah arsip ZIP atau file biner. Pilih file data bookmark saja (JSON, JSONL, CSV, TXT, atau bookmarks.js YTD).')
  }
  const bytes = new TextEncoder().encode(text).byteLength
  if (bytes > X_SYNC_MAX_FILE_BYTES) {
    throw Error('Ukuran file melebihi batas 10 MiB.')
  }
  const clean = text.replace(/^\uFEFF/, '').trim()
  if (!clean) throw Error('File kosong. Pilih file yang berisi bookmark X.')

  const ytdMatch = X_SYNC_YTD_RE.exec(clean)
  if (ytdMatch) {
    const dataset = ytdMatch[1]
    if (!/^bookmarks?$/i.test(dataset)) {
      throw Error('File arsip X "' + dataset + '" bukan daftar Bookmark. Loot menolak mencampur Likes atau data lain.')
    }
    const jsonText = ytdMatch[2].trim().replace(/;\s*$/, '')
    if (!jsonText.startsWith('[') && !jsonText.startsWith('{')) {
      throw Error('Format file bookmarks.js tidak valid.')
    }
    let parsed
    try { parsed = JSON.parse(jsonText) }
    catch { throw Error('Isi JSON di dalam file bookmarks.js rusak.') }
    return xSyncParseJsonRows(parsed)
  }

  if (X_SYNC_SCRIPT_OR_HTML_RE.test(clean)) {
    throw Error('Loot tidak menjalankan file JavaScript atau HTML. Pilih JSON, JSONL, CSV, daftar URL TXT, atau bookmarks.js format YTD.')
  }

  if (clean.startsWith('[') || clean.startsWith('{')) {
    try {
      const parsed = JSON.parse(clean)
      return xSyncParseJsonRows(parsed)
    } catch (error) {
      if (clean.startsWith('{') && clean.includes('\n')) {
        const lines = clean.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
        if (lines.length > X_SYNC_MAX_ENTRIES) {
          throw Error('Jumlah entri melebihi batas ' + X_SYNC_MAX_ENTRIES.toLocaleString('id-ID') + ' baris per impor.')
        }
        const rows = []
        for (const line of lines) {
          try {
            const obj = JSON.parse(line)
            if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
              throw Error('Baris JSONL harus berupa objek.')
            }
            rows.push(obj)
          } catch {
            throw Error('Format JSON atau JSONL rusak. Periksa isi file bookmark.')
          }
        }
        return xSyncParseJsonRows(rows)
      }
      if (error instanceof SyntaxError) throw Error('File JSON rusak. Periksa kembali format file bookmark.')
      throw error
    }
  }

  const csvResult = xSyncParseCsv(clean)
  if (csvResult) return csvResult

  return xSyncParseUrlList(clean)
}

async function xSyncHasRemovalMarker(records, hasWebMarkers, entry, post) {
  if (records[entry.key]?.removed) return true
  if (!hasWebMarkers) return false
  if (await previousWebRemoval(records, entry.rawUrl || entry.url, post)) return true
  const neutralMarker = records[await webMarkerKey('web:https://x.com/i/status/' + entry.id)]
  return Boolean(neutralMarker)
}

// Harus dipanggil di dalam serialize agar selaras dengan Save, Sampah, dan cadangan.
async function xSyncCommitEntries(entries, mode, extraStats = xSyncEmptyStats()) {
  const records = await local.get(null)
  const hasWebMarkers = Object.keys(records).some(key => key.startsWith('removedWeb:'))
  const targetSet = new Set(entries.map(entry => entry.key))
  let plan
  try {
    plan = planLinkUpgrades(records, targetSet, false)
  } catch (error) {
    throw Error(error?.message || 'Gagal menggabungkan tautan X lama.')
  }
  const { updates, obsolete } = plan
  const now = Date.now()
  let added = 0
  let skippedExisting = 0
  let skippedRemoved = 0
  let failed = 0

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]
    const post = parsePost(entry.url, 'X')
    if (!post || post.key !== entry.key || !/^x:[1-9]\d{0,19}$/.test(entry.key)) {
      failed++
      continue
    }
    if (await xSyncHasRemovalMarker(records, hasWebMarkers, entry, post)) {
      skippedRemoved++
      continue
    }
    const existing = records[entry.key]
    if (isLootItem(entry.key, existing)) {
      skippedExisting++
      let changed = false
      const updated = { ...existing }
      if (updated.bookmarkIds) {
        delete updated.bookmarkIds
        changed = true
      }
      if (mode === 'local') {
        if (!updated.author && post.author) {
          updated.author = post.author
          changed = true
        }
        const fallbackTitle = excerptText(updated.url)
        if (entry.title && (!updated.title || updated.title === fallbackTitle)) {
          updated.title = excerptText(entry.title)
          changed = true
        }
      }
      if (changed) {
        updates[entry.key] = updated
        records[entry.key] = updated
      }
      continue
    }

    let item
    if (mode === 'api') {
      // Tahap awal API hanya menyimpan kartu minimal netral tanpa teks, handle, media, atau folder.
      const neutral = { key: 'x:' + entry.id, url: 'https://x.com/i/status/' + entry.id, source: 'X' }
      item = capturedItem(neutral, '', now)
    } else {
      const savedAt = xSyncParseTimestamp(entry.savedAt)
      item = capturedItem(post, entry.title || '', savedAt || now)
    }
    item.sortAt = now - i
    updates[item.key] = item
    records[item.key] = item
    added++
  }

  try {
    await commitCaptures(updates, obsolete)
  } catch (error) {
    if (/quota/i.test(error?.message || '')) {
      throw Error('Ruang penyimpanan lokal penuh. Koleksi lama tetap aman.')
    }
    throw Error('Gagal menyimpan bookmark X ke koleksi lokal.')
  }

  const skipped = skippedExisting + skippedRemoved +
    (extraStats.skippedDuplicate || 0) +
    (extraStats.skippedProtected || 0) +
    (extraStats.skippedFiltered || 0) +
    (extraStats.skippedInvalid || 0)
  const summary = {
    mode,
    at: now,
    added,
    skipped,
    skippedExisting,
    skippedRemoved,
    skippedDuplicate: extraStats.skippedDuplicate || 0,
    skippedProtected: extraStats.skippedProtected || 0,
    skippedFiltered: extraStats.skippedFiltered || 0,
    skippedInvalid: extraStats.skippedInvalid || 0,
    failed
  }
  await xSyncSavePrefs({ lastResult: summary })
  return summary
}

async function xSyncClassifyCandidates(candidates) {
  const records = await local.get(null)
  const hasWebMarkers = Object.keys(records).some(key => key.startsWith('removedWeb:'))
  const activeAliases = new Set()
  const trashedAliases = new Set()
  for (const [key, record] of Object.entries(records)) {
    if (!key.startsWith('web:')) continue
    const original = record?.removed ? record.trash : record
    if (original?.source !== 'Web') continue
    const target = readXPost(key.slice(4))
    if (!target) continue
    if (record?.removed) trashedAliases.add(target.key)
    else activeAliases.add(target.key)
  }

  const classified = []
  for (const candidate of candidates) {
    const post = parsePost(candidate.url, 'X')
    if (!post || post.key !== candidate.key) continue
    let status = 'new'
    if (await xSyncHasRemovalMarker(records, hasWebMarkers, candidate, post)) status = 'removed'
    else if (isLootItem(candidate.key, records[candidate.key]) || activeAliases.has(candidate.key)) status = 'existing'
    else if (trashedAliases.has(candidate.key)) status = 'removed'
    classified.push({ key: candidate.key, id: candidate.id, url: candidate.url, status })
  }
  return classified
}

async function xSyncFetchJson(url, options, signal) {
  const controller = new AbortController()
  let timer
  const onAbort = () => controller.abort()
  if (signal) {
    if (signal.aborted) controller.abort()
    else signal.addEventListener('abort', onAbort, { once: true })
  }
  timer = setTimeout(() => controller.abort(), X_SYNC_TIMEOUT_MS)
  try {
    const response = await fetch(url, {
      ...options,
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      signal: controller.signal
    })
    let json = null
    try { json = await response.json() } catch {}
    return { response, json }
  } finally {
    clearTimeout(timer)
    if (signal) signal.removeEventListener('abort', onAbort)
  }
}

function xSyncParseRetryAfter(response) {
  const now = Date.now()
  const retryAfter = response.headers.get('retry-after')
  if (retryAfter) {
    if (/^\d+$/.test(retryAfter.trim())) {
      const delta = Number(retryAfter.trim()) * 1000
      return now + Math.min(X_SYNC_MAX_RETRY_MS, Math.max(X_SYNC_MIN_RETRY_MS, delta))
    }
    const parsedDate = Date.parse(retryAfter)
    if (Number.isFinite(parsedDate)) {
      const delta = parsedDate - now
      return now + Math.min(X_SYNC_MAX_RETRY_MS, Math.max(X_SYNC_MIN_RETRY_MS, delta))
    }
  }
  const reset = response.headers.get('x-rate-limit-reset')
  if (reset && /^\d+$/.test(reset.trim())) {
    const resetMs = Number(reset.trim()) * 1000
    const delta = resetMs - now
    return now + Math.min(X_SYNC_MAX_RETRY_MS, Math.max(X_SYNC_MIN_RETRY_MS, delta))
  }
  return now + 15 * 60 * 1000
}

function xSyncMapApiError(response, json) {
  const status = response.status
  if (status === 401) {
    xSyncClearAuth()
    return {
      code: 401,
      message: 'Otorisasi X tidak berlaku atau kedaluwarsa (401). Otorisasi ulang saat ingin mengecek lagi.'
    }
  }
  if (status === 402) {
    xSyncClearAuth()
    return {
      code: 402,
      message: 'Kredit X API habis atau penagihan belum aktif (402). Periksa saldo di X Developer Console; Loot tidak membeli kredit otomatis.'
    }
  }
  if (status === 403) {
    xSyncClearAuth()
    return {
      code: 403,
      message: 'Akses ditolak oleh X API (403). Periksa scope bookmark.read, tweet.read, users.read dan kelayakan akses Project/App di X Developer Console.'
    }
  }
  if (status === 429) {
    const combined = [json?.type, json?.title, json?.detail].filter(Boolean).join(' ')
    const usageCapped = /usage-capped|monthly.*cap|cap.*exceed/i.test(combined)
    const retryAfterUntil = xSyncParseRetryAfter(response)
    const message = usageCapped
      ? 'Batas pemakaian bulanan X API tercapai (usage-capped). Cek dihentikan hingga siklus atau anggaran tersedia.'
      : 'Batas laju X API tercapai (429). Coba lagi setelah ' + xSyncFormatRetryTime(retryAfterUntil) + '.'
    return { code: 429, retryAfterUntil, usageCapped, message }
  }
  return {
    code: status,
    partial: true,
    message: status >= 500
      ? 'Server X API sedang bermasalah (' + status + '). Tidak ada perubahan yang disimpan; coba lagi nanti.'
      : 'Permintaan X API gagal (HTTP ' + status + '). Tidak ada pengulangan otomatis.'
  }
}

function xSyncLaunchAuthFlow(authUrl, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(Error('Pemeriksaan dibatalkan.'))
      return
    }
    let settled = false
    const onAbort = () => {
      if (settled) return
      settled = true
      reject(Error('Pemeriksaan dibatalkan.'))
    }
    signal?.addEventListener('abort', onAbort, { once: true })
    try {
      chrome.identity.launchWebAuthFlow({ url: authUrl, interactive: true }, callbackUrl => {
        if (settled) return
        settled = true
        signal?.removeEventListener('abort', onAbort)
        if (chrome.runtime.lastError) {
          const raw = chrome.runtime.lastError.message || ''
          if (/cancel|closed|did not approve|denied/i.test(raw)) {
            reject(Error('Otorisasi X dibatalkan sebelum selesai.'))
          } else {
            reject(Error('Jendela otorisasi X tidak dapat diselesaikan. Pastikan URL balik terdaftar tepat sama di X Developer Console.'))
          }
          return
        }
        if (!callbackUrl) {
          reject(Error('Otorisasi X tidak mengembalikan URL balik.'))
          return
        }
        resolve(callbackUrl)
      })
    } catch {
      if (!settled) {
        settled = true
        signal?.removeEventListener('abort', onAbort)
        reject(Error('Izin browser identity belum tersedia untuk otorisasi OAuth.'))
      }
    }
  })
}

async function xSyncGetRunState() {
  const store = xSyncSession()
  if (!store) return null
  return (await store.get(X_SYNC_RUN_KEY))[X_SYNC_RUN_KEY] || null
}

async function xSyncSetRunState(value) {
  const store = xSyncSession()
  if (!store) return
  if (value == null) await store.remove(X_SYNC_RUN_KEY)
  else await store.set({ [X_SYNC_RUN_KEY]: value })
}

async function xSyncCancel(reason = 'Pemeriksaan X dibatalkan.') {
  xSyncGeneration++
  if (xSyncAbort) {
    try { xSyncAbort.abort() } catch {}
    xSyncAbort = null
  }
  xSyncClearAuth()
  const run = await xSyncGetRunState()
  if (run && (run.stage === 'auth' || run.stage === 'fetching' || run.stage === 'review')) {
    await xSyncSetRunState({
      runId: run.runId,
      stage: 'cancelled',
      message: reason,
      at: Date.now()
    })
  } else {
    await xSyncSetRunState(null)
  }
  return { ok: true }
}

async function xSyncDisconnect(message) {
  await xSyncCancel('Koneksi X diputus. Token sementara dan pengikat akun lokal dihapus.')
  const patch = { accountHash: '', retryAfterUntil: 0 }
  if (message?.clearClientId === true) patch.clientId = ''
  const prefs = await xSyncSavePrefs(patch)
  return { ok: true, prefs }
}

async function xSyncFetchBookmarksPage(runId, gen, paginationToken) {
  const signal = xSyncAbort?.signal
  const isFirstPage = !paginationToken
  try {
    const auth = xSyncAuth
    if (!auth || auth.expiresAt <= Date.now()) {
      xSyncClearAuth()
      await serialize(async () => {
        if (xSyncGeneration !== gen) return
        const prev = await xSyncGetRunState()
        if (prev?.runId === runId && prev.candidates?.length) {
          await xSyncSetRunState({
            ...prev,
            stage: 'review',
            hasNextPage: false,
            partial: true,
            message: 'Sesi otorisasi sementara berakhir. Kamu tetap bisa mengimpor kandidat yang sudah terbaca.'
          })
        } else {
          await xSyncSetRunState({
            runId,
            stage: 'error',
            error: 'Sesi otorisasi sementara berakhir. Klik Cek Bookmark X untuk otorisasi ulang.'
          })
        }
      })
      return
    }

    const prefs = await xSyncGetPrefs()
    const pageSize = xSyncRunMeta?.runId === runId ? xSyncRunMeta.pageSize : prefs.pageSize
    const maxPages = xSyncRunMeta?.runId === runId ? xSyncRunMeta.maxPages : prefs.maxPages
    const seenTokens = xSyncRunMeta?.runId === runId ? [...xSyncRunMeta.seenTokens] : []

    const url = new URL(X_SYNC_BOOKMARKS_BASE + auth.userId + '/bookmarks')
    url.searchParams.set('max_results', String(pageSize))
    url.searchParams.set('expansions', 'author_id')
    url.searchParams.set('tweet.fields', 'author_id')
    url.searchParams.set('user.fields', 'protected')
    if (paginationToken) url.searchParams.set('pagination_token', paginationToken)

    const { response, json } = await xSyncFetchJson(url.href, {
      method: 'GET',
      headers: { Authorization: 'Bearer ' + auth.token }
    }, signal)

    if (xSyncGeneration !== gen) return

    if (!response.ok) {
      const mapped = xSyncMapApiError(response, json)
      await serialize(async () => {
        if (xSyncGeneration !== gen) return
        if (mapped.retryAfterUntil) await xSyncSavePrefs({ retryAfterUntil: mapped.retryAfterUntil })
        const prev = await xSyncGetRunState()
        if (!isFirstPage && prev?.runId === runId && prev.candidates?.length) {
          xSyncClearAuth()
          await xSyncSetRunState({
            ...prev,
            stage: 'review',
            hasNextPage: false,
            partial: true,
            error: mapped.message
          })
        } else {
          xSyncClearAuth()
          await xSyncSetRunState({ runId, stage: 'error', error: mapped.message })
        }
      })
      return
    }

    // Hanya baca data[] tingkat atas dan cocokkan author_id dengan includes.users.
    // Jangan pernah membaca referenced_tweets, referenced_posts, includes.tweets, atau folder.
    const usersById = new Map()
    if (Array.isArray(json?.includes?.users)) {
      for (const user of json.includes.users) {
        if (user && typeof user.id === 'string' && X_SYNC_ID_RE.test(user.id)) {
          usersById.set(user.id, user)
        }
      }
    }

    const rows = Array.isArray(json?.data) ? json.data : []
    const hasErrors = Array.isArray(json?.errors) && json.errors.length > 0
    const rawNextToken = typeof json?.meta?.next_token === 'string' && json.meta.next_token.trim()
      ? json.meta.next_token.trim()
      : ''

    let pageProtected = 0
    let pageInvalid = 0
    const newEntries = []
    for (const row of rows) {
      if (!row || typeof row.id !== 'string' || !X_SYNC_ID_RE.test(row.id)) {
        pageInvalid++
        continue
      }
      const authorId = typeof row.author_id === 'string' ? row.author_id : ''
      const author = authorId ? usersById.get(authorId) : null
      if (!author || author.protected !== false) {
        pageProtected++
        continue
      }
      const post = xSyncCanonicalPost('https://x.com/i/status/' + row.id, row.id, null)
      if (!post) {
        pageInvalid++
        continue
      }
      newEntries.push({ source: 'X', key: post.key, id: post.id, url: 'https://x.com/i/status/' + post.id })
    }

    if (paginationToken && !seenTokens.includes(paginationToken)) {
      seenTokens.push(paginationToken)
    }
    let tokenLoop = false
    let nextToken = rawNextToken
    if (nextToken && seenTokens.includes(nextToken)) {
      nextToken = ''
      tokenLoop = true
    }

    await serialize(async () => {
      if (xSyncGeneration !== gen) return
      const prev = await xSyncGetRunState()
      const existingList = (prev?.runId === runId && Array.isArray(prev.candidates)) ? prev.candidates : []
      const merged = new Map()
      for (const item of existingList) merged.set(item.key, item)
      let pageDuplicate = 0
      for (const entry of newEntries) {
        if (merged.has(entry.key)) pageDuplicate++
        else merged.set(entry.key, entry)
      }

      const pagesLoaded = (prev?.runId === runId ? (prev.pagesLoaded || 0) : 0) + 1
      const skippedProtected = (prev?.runId === runId ? (prev.skippedProtected || 0) : 0) + pageProtected
      const skippedInvalid = (prev?.runId === runId ? (prev.skippedInvalid || 0) : 0) + pageInvalid
      const skippedDuplicate = (prev?.runId === runId ? (prev.skippedDuplicate || 0) : 0) + pageDuplicate
      const partial = Boolean((prev?.runId === runId && prev.partial) || hasErrors || tokenLoop || (nextToken && !rows.length))
      const canContinue = Boolean(nextToken && pagesLoaded < maxPages && !tokenLoop && rows.length > 0)

      const classified = await xSyncClassifyCandidates([...merged.values()])
      const newCount = classified.filter(item => item.status === 'new').length
      const existingCount = classified.filter(item => item.status === 'existing').length
      const removedCount = classified.filter(item => item.status === 'removed').length

      const notes = []
      if (hasErrors) notes.push('Respons API memuat sebagian galat (hasil parsial).')
      if (tokenLoop) notes.push('Token halaman berulang; pengambilan dihentikan.')
      if (nextToken && pagesLoaded >= maxPages) notes.push('Batas ' + maxPages + ' halaman per pemeriksaan tercapai.')

      if (canContinue) {
        xSyncRunMeta = { runId, pageSize, maxPages, nextToken, seenTokens }
      } else {
        xSyncClearAuth()
      }

      const shouldReview = classified.length > 0 || canContinue
      await xSyncSetRunState({
        runId,
        stage: shouldReview ? 'review' : 'done',
        pagesLoaded,
        maxPages,
        pageSize,
        candidates: classified,
        hasNextPage: canContinue,
        partial,
        skippedProtected,
        skippedInvalid,
        skippedDuplicate,
        newCount,
        existingCount,
        removedCount,
        message: notes.length
          ? notes.join(' ')
          : shouldReview
            ? newCount + ' kandidat baru siap dipilih untuk impor manual.'
            : 'Tidak ada kandidat baru dari daftar utama X.',
        error: ''
      })
    })
  } catch (error) {
    if (xSyncGeneration !== gen) return
    const aborted = error?.name === 'AbortError'
    await serialize(async () => {
      if (xSyncGeneration !== gen) return
      const prev = await xSyncGetRunState()
      const message = aborted
        ? 'Permintaan ke X API dibatalkan atau melewati batas waktu. Tidak ada pengulangan otomatis.'
        : 'Koneksi ke X API gagal. Periksa jaringan lalu coba lagi secara manual.'
      xSyncClearAuth()
      if (!isFirstPage && prev?.runId === runId && prev.candidates?.length) {
        await xSyncSetRunState({
          ...prev,
          stage: 'review',
          hasNextPage: false,
          partial: true,
          error: message
        })
      } else {
        await xSyncSetRunState({ runId, stage: 'error', error: message })
      }
    })
  }
}

async function xSyncRunInitialCheck(runId, gen, prefs) {
  const signal = xSyncAbort?.signal
  try {
    const hasPermission = await chrome.permissions?.contains({ permissions: ['identity'] }).catch(() => false)
    if (!hasPermission || !chrome.identity?.launchWebAuthFlow) {
      throw Error('Izin browser identity belum diberikan. Kamu tetap bisa memakai impor file lokal.')
    }
    const redirectUri = xSyncRedirectUrl()
    if (!redirectUri) throw Error('URL balik ekstensi tidak tersedia di browser ini.')

    const codeVerifier = xSyncRandomString(32)
    const codeChallenge = xSyncBase64Url((await xSyncSha256(codeVerifier)).bytes)
    const state = xSyncRandomString(24)

    const authUrl = new URL(X_SYNC_AUTH_URL)
    authUrl.searchParams.set('response_type', 'code')
    authUrl.searchParams.set('client_id', prefs.clientId)
    authUrl.searchParams.set('redirect_uri', redirectUri)
    authUrl.searchParams.set('scope', X_SYNC_SCOPES)
    authUrl.searchParams.set('state', state)
    authUrl.searchParams.set('code_challenge', codeChallenge)
    authUrl.searchParams.set('code_challenge_method', 'S256')

    const callbackUrl = await xSyncLaunchAuthFlow(authUrl.href, signal)
    if (xSyncGeneration !== gen) return

    let parsedCallback
    let expectedRedirect
    try {
      parsedCallback = new URL(callbackUrl)
      expectedRedirect = new URL(redirectUri)
    } catch {
      throw Error('URL balik otorisasi X tidak valid.')
    }
    if (parsedCallback.origin !== expectedRedirect.origin || parsedCallback.pathname !== expectedRedirect.pathname) {
      throw Error('URL balik otorisasi X tidak cocok dengan ekstensi ini.')
    }
    const callbackError = parsedCallback.searchParams.get('error')
    if (callbackError) {
      throw Error(callbackError === 'access_denied'
        ? 'Otorisasi ditolak di jendela X.'
        : 'Otorisasi X gagal (' + callbackError.slice(0, 40) + ').')
    }
    if (parsedCallback.searchParams.get('state') !== state) {
      throw Error('Parameter state otorisasi X tidak cocok. Coba lagi.')
    }
    const code = parsedCallback.searchParams.get('code')
    if (!code) throw Error('Kode otorisasi X tidak ditemukan.')

    const tokenBody = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      client_id: prefs.clientId,
      redirect_uri: redirectUri,
      code_verifier: codeVerifier
    })
    const { response: tokenRes, json: tokenJson } = await xSyncFetchJson(X_SYNC_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenBody.toString()
    }, signal)
    if (xSyncGeneration !== gen) return
    if (!tokenRes.ok) {
      const mapped = xSyncMapApiError(tokenRes, tokenJson)
      throw Error(mapped.message)
    }
    const accessToken = typeof tokenJson?.access_token === 'string' ? tokenJson.access_token : ''
    if (!accessToken) throw Error('X tidak mengembalikan token akses baca.')
    if (typeof tokenJson?.scope === 'string') {
      const granted = new Set(tokenJson.scope.split(/\s+/).filter(Boolean))
      const missing = X_SYNC_REQUIRED_SCOPES.filter(scope => !granted.has(scope))
      if (missing.length) {
        throw Error('Scope X tidak lengkap (' + missing.join(', ') + '). Aktifkan izin baca saja lalu coba lagi.')
      }
    }
    const expiresSec = Number(tokenJson?.expires_in)
    const expiresAt = Date.now() + (Number.isFinite(expiresSec) && expiresSec > 0 ? expiresSec * 1000 : 7200 * 1000)

    const { response: meRes, json: meJson } = await xSyncFetchJson(X_SYNC_ME_URL, {
      method: 'GET',
      headers: { Authorization: 'Bearer ' + accessToken }
    }, signal)
    if (xSyncGeneration !== gen) return
    if (!meRes.ok) {
      const mapped = xSyncMapApiError(meRes, meJson)
      throw Error(mapped.message)
    }
    const userId = typeof meJson?.data?.id === 'string' ? meJson.data.id.trim() : ''
    if (!X_SYNC_ID_RE.test(userId)) {
      throw Error('Identitas akun X tidak terbaca dari /2/users/me.')
    }
    const accountHash = await xSyncAccountHash(userId)

    let blocked = false
    await serialize(async () => {
      if (xSyncGeneration !== gen) {
        blocked = true
        return
      }
      const latestPrefs = await xSyncGetPrefs()
      if (latestPrefs.accountHash && latestPrefs.accountHash !== accountHash) {
        xSyncClearAuth()
        await xSyncSetRunState({
          runId,
          stage: 'error',
          error: 'Akun X yang memberi izin berbeda dengan akun yang terikat di profil ini. Gunakan profil browser lain atau klik Putuskan X terlebih dahulu.'
        })
        blocked = true
        return
      }
      await xSyncSavePrefs({ accountHash })
      xSyncAuth = { token: accessToken, expiresAt, userId, accountHash, clientId: prefs.clientId }
      xSyncRunMeta = { runId, pageSize: prefs.pageSize, maxPages: prefs.maxPages, nextToken: '', seenTokens: [] }
      await xSyncSetRunState({
        runId,
        stage: 'fetching',
        pagesLoaded: 0,
        maxPages: prefs.maxPages,
        pageSize: prefs.pageSize,
        candidates: [],
        hasNextPage: false,
        message: 'Mengambil halaman pertama daftar utama Bookmark X…'
      })
    })
    if (blocked || xSyncGeneration !== gen) return
    await xSyncFetchBookmarksPage(runId, gen, null)
  } catch (error) {
    if (xSyncGeneration !== gen) return
    xSyncClearAuth()
    const message = error?.name === 'AbortError'
      ? 'Pemeriksaan dibatalkan atau melewati batas waktu.'
      : (error?.message || 'Otorisasi X gagal.')
    await serialize(async () => {
      if (xSyncGeneration !== gen) return
      await xSyncSetRunState({ runId, stage: 'error', error: message })
    })
  }
}

async function xSyncStartCheck(message) {
  if (message?.consent !== true) {
    throw Error('Centang persetujuan permintaan X API dan biaya sebelum memulai.')
  }
  const prefs = await xSyncGetPrefs()
  if (!prefs.clientId) {
    throw Error('Akses API belum dikonfigurasi. Isi Client ID klien publik terlebih dahulu atau gunakan impor file lokal.')
  }
  if (prefs.retryAfterUntil > Date.now()) {
    throw Error('Batas laju X API sedang aktif. Coba lagi setelah ' + xSyncFormatRetryTime(prefs.retryAfterUntil) + '.')
  }
  const existing = await xSyncGetRunState()
  if (existing && (existing.stage === 'auth' || existing.stage === 'fetching')) {
    throw Error('Pemeriksaan X masih berjalan.')
  }
  if (!chrome.identity?.launchWebAuthFlow) {
    throw Error('API otorisasi browser (identity) belum tersedia. Gunakan impor file lokal.')
  }
  const hasPermission = await chrome.permissions?.contains({ permissions: ['identity'] }).catch(() => false)
  if (!hasPermission) {
    throw Error('Izin browser identity belum diberikan. Berikan izin saat menekan Cek Bookmark X.')
  }

  const runId = crypto.randomUUID()
  const gen = ++xSyncGeneration
  if (xSyncAbort) {
    try { xSyncAbort.abort() } catch {}
  }
  xSyncAbort = new AbortController()
  xSyncClearAuth()
  await xSyncSetRunState({
    runId,
    stage: 'auth',
    startedAt: Date.now(),
    pagesLoaded: 0,
    maxPages: prefs.maxPages,
    pageSize: prefs.pageSize,
    candidates: [],
    hasNextPage: false,
    message: 'Menunggu otorisasi baca-saja di jendela X…'
  })
  xSyncRunInitialCheck(runId, gen, prefs)
  return { started: true, runId }
}

async function xSyncLoadMore(message) {
  if (message?.consent !== true) {
    throw Error('Centang persetujuan permintaan halaman berikutnya dan biaya terlebih dahulu.')
  }
  const prefs = await xSyncGetPrefs()
  if (prefs.retryAfterUntil > Date.now()) {
    throw Error('Batas laju X API sedang aktif. Coba lagi setelah ' + xSyncFormatRetryTime(prefs.retryAfterUntil) + '.')
  }
  const run = await xSyncGetRunState()
  if (!run || run.runId !== message.runId || run.stage !== 'review') {
    throw Error('Sesi tinjauan Bookmark X berubah. Mulai Cek Bookmark X lagi.')
  }
  if (!xSyncAuth || xSyncAuth.expiresAt <= Date.now() || !xSyncRunMeta || xSyncRunMeta.runId !== run.runId) {
    throw Error('Sesi otorisasi sementara sudah berakhir atau worker dimuat ulang. Klik Cek Bookmark X untuk otorisasi ulang.')
  }
  const nextToken = xSyncRunMeta.nextToken
  if (!nextToken || run.pagesLoaded >= run.maxPages) {
    throw Error('Tidak ada halaman berikutnya dalam batas pemeriksaan ini.')
  }
  const gen = xSyncGeneration
  await xSyncSetRunState({
    ...run,
    stage: 'fetching',
    message: 'Mengambil halaman ' + (run.pagesLoaded + 1) + ' dari maksimal ' + run.maxPages + '…',
    error: ''
  })
  xSyncFetchBookmarksPage(run.runId, gen, nextToken)
  return { started: true, runId: run.runId }
}

async function xSyncCommitSelection(message) {
  const run = await xSyncGetRunState()
  if (!run || run.runId !== message?.runId || run.stage !== 'review') {
    throw Error('Daftar kandidat berubah. Mulai Cek Bookmark X lagi.')
  }
  if (!Array.isArray(message.keys) || !message.keys.length) {
    throw Error('Pilih minimal satu postingan baru untuk diimpor.')
  }
  const selectedSet = new Set(message.keys.filter(key => typeof key === 'string'))
  const selected = (run.candidates || []).filter(item => item.status === 'new' && selectedSet.has(item.key))
  if (!selected.length) {
    throw Error('Tidak ada kandidat baru yang dipilih.')
  }
  const summary = await xSyncCommitEntries(selected, 'api', {
    totalRows: run.candidates.length,
    skippedDuplicate: run.skippedDuplicate || 0,
    skippedProtected: run.skippedProtected || 0,
    skippedFiltered: 0,
    skippedInvalid: run.skippedInvalid || 0
  })
  xSyncClearAuth()
  await xSyncSetRunState({
    runId: run.runId,
    stage: 'done',
    message: summary.added + ' baru · ' + summary.skipped + ' dilewati' + (summary.failed ? ' · ' + summary.failed + ' gagal' : '') + '.',
    summary
  })
  return summary
}

async function xSyncGetState() {
  const prefs = await xSyncGetPrefs()
  const run = await xSyncGetRunState()
  const identityGranted = await chrome.permissions?.contains({ permissions: ['identity'] }).catch(() => false)
  const identityApiReady = Boolean(chrome.identity?.launchWebAuthFlow)
  const hasSessionAuth = Boolean(xSyncAuth && xSyncAuth.expiresAt > Date.now())
  const canLoadMore = Boolean(
    hasSessionAuth &&
    run?.stage === 'review' &&
    xSyncRunMeta?.runId === run.runId &&
    xSyncRunMeta?.nextToken &&
    run.pagesLoaded < run.maxPages
  )
  return {
    prefs: {
      clientId: prefs.clientId,
      pageSize: prefs.pageSize,
      maxPages: prefs.maxPages,
      hasAccount: Boolean(prefs.accountHash),
      retryAfterUntil: prefs.retryAfterUntil,
      lastResult: prefs.lastResult
    },
    run: run ? { ...run, hasNextPage: canLoadMore } : null,
    redirectUrl: xSyncRedirectUrl(),
    hasSessionAuth,
    identityGranted: Boolean(identityGranted),
    identityApiReady
  }
}

async function handleXSyncMessage(message, sender) {
  if (sender?.url !== chrome.runtime.getURL('library.html')) {
    throw Error('Akses X Sync hanya diizinkan dari halaman Koleksi.')
  }
  switch (message.action) {
    case 'xSyncGetState': return xSyncGetState()
    case 'xSyncSaveConfig': {
      const rawClientId = typeof message.clientId === 'string' ? message.clientId.trim() : ''
      if (rawClientId && !xSyncValidClientId(rawClientId)) {
        throw Error('Client ID harus 8–128 karakter alfanumerik (tanpa spasi atau Client Secret).')
      }
      const pageSize = xSyncValidPageSize(message.pageSize)
      const maxPages = xSyncValidMaxPages(message.maxPages)
      const prefs = await xSyncSavePrefs({ clientId: rawClientId, pageSize, maxPages })
      return {
        prefs: {
          clientId: prefs.clientId,
          pageSize: prefs.pageSize,
          maxPages: prefs.maxPages,
          hasAccount: Boolean(prefs.accountHash),
          retryAfterUntil: prefs.retryAfterUntil,
          lastResult: prefs.lastResult
        }
      }
    }
    case 'xSyncImportFile': {
      const parsed = xSyncParseLocalFile(message.text, message.fileName)
      return xSyncCommitEntries(parsed.entries, 'local', parsed.stats)
    }
    case 'xSyncStartCheck': return xSyncStartCheck(message)
    case 'xSyncLoadMore': return xSyncLoadMore(message)
    case 'xSyncCommitSelection': return xSyncCommitSelection(message)
    case 'xSyncCancel': return xSyncCancel(message.reason)
    case 'xSyncDisconnect': return xSyncDisconnect(message)
    default: throw Error('Aksi X Sync tidak dikenal.')
  }
}

chrome.permissions?.onRemoved?.addListener(({ permissions }) => {
  if (permissions?.includes('identity')) {
    return serialize(() => xSyncCancel('Izin browser identity dicabut.'))
  }
})
