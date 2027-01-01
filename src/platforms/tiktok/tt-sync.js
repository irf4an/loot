// One-way incremental importer for user-selected TikTok Favorites data.
// Runs inside worker.js's serialize() queue without alarms, tabs, or scraping.
const ttSyncStatusKey = 'loot:ttSyncStatus'
const ttSyncActionImport = 'ttSyncImport'
const ttSyncActionStatus = 'ttSyncStatus'

function ttSyncTrustedSender(sender) {
  return sender?.url === chrome.runtime.getURL('library.html') &&
    (sender.frameId == null || sender.frameId === 0)
}

function ttSyncSafeCount(value, limit) {
  return Number.isSafeInteger(value) && value >= 0 && value <= limit ? value : 0
}

async function ttSyncReadStatus() {
  const saved = await local.get(ttSyncStatusKey)
  return { status: saved[ttSyncStatusKey] || null }
}

function ttSyncMergeActiveCard(current, target) {
  const currentKind = current.video || (typeof current.url === 'string' && current.url.includes('/video/'))
    ? 'video'
    : (current.hasImage || (typeof current.url === 'string' && current.url.includes('/photo/')))
      ? 'photo'
      : ''
  const incomingKind = ttSyncLinkKind(target)
  const kindConflict = Boolean(currentKind && incomingKind && currentKind !== incomingKind)
  const authorConflict = Boolean(
    current.author && target.author && current.author.toLowerCase() !== target.author.toLowerCase()
  )
  let changed = false
  const next = { ...current }
  if (!kindConflict && !authorConflict && target.author && !current.author) {
    next.url = target.url
    next.author = target.author
    if (!current.title || current.title === excerptText(current.url)) {
      next.title = excerptText(target.url)
    }
    changed = true
  }
  if (Object.hasOwn(next, 'bookmarkIds')) {
    delete next.bookmarkIds
    changed = true
  }
  return changed ? next : null
}

async function ttSyncRunImport(message) {
  const mode = message.mode
  if (mode !== 'json' && mode !== 'links') {
    throw Error('Mode impor TikTok tidak valid.')
  }
  if (!Array.isArray(message.candidates)) {
    throw Error('Daftar kandidat impor TikTok tidak valid.')
  }
  if (message.candidates.length > TT_SYNC_LIMITS.maxBatch) {
    throw Error('Jumlah simpanan unik melebihi batas 5.000 entri per impor.')
  }

  const now = Date.now()
  const rawStats = ttSyncPlainObject(message.stats) ? message.stats : {}
  const counts = {
    duplicateInFile: ttSyncSafeCount(rawStats.duplicateInFile, TT_SYNC_LIMITS.maxRows),
    invalidCount: ttSyncSafeCount(rawStats.invalidCount, TT_SYNC_LIMITS.maxRows),
    shortLinkCount: ttSyncSafeCount(rawStats.shortLinkCount, TT_SYNC_LIMITS.maxRows)
  }
  const declaredRows = ttSyncSafeCount(rawStats.totalRows, TT_SYNC_LIMITS.maxRows)

  const byKey = new Map()
  const deduped = []
  for (const candidate of message.candidates) {
    if (!ttSyncPlainObject(candidate) || typeof candidate.href !== 'string') {
      counts.invalidCount++
      continue
    }
    const href = candidate.href.trim()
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
    const savedAt = mode === 'json' && candidate.savedAt != null
      ? ttSyncParseDate(candidate.savedAt, now)
      : null
    ttSyncRecordCandidate(byKey, deduped, target, href, savedAt, counts)
  }

  if (deduped.length === 0) {
    const empty = declaredRows === 0 && counts.invalidCount === 0 && counts.duplicateInFile === 0
    const status = {
      mode,
      checkedAt: now,
      added: 0,
      skipped: counts.invalidCount + counts.duplicateInFile,
      skippedExisting: 0,
      skippedDeleted: 0,
      skippedInvalid: counts.invalidCount,
      skippedShort: counts.shortLinkCount,
      skippedDuplicate: counts.duplicateInFile,
      undated: 0,
      totalProcessed: declaredRows || (counts.invalidCount + counts.duplicateInFile),
      empty,
      error: ''
    }
    try {
      await local.set({ [ttSyncStatusKey]: status })
    } catch {
      throw Error('Gagal menyimpan status impor TikTok. Periksa ruang penyimpanan browser.')
    }
    return status
  }

  const records = await local.get(null)
  const targets = new Set(deduped.map(entry => entry.target.key))
  const { updates, obsolete } = planLinkUpgrades(records, targets, false)
  const hasWebMarkers = Object.keys(records).some(key => key.startsWith('removedWeb:'))

  const resolved = []
  let skippedDeleted = 0
  let skippedExisting = 0
  let newUndatedTotal = 0

  for (const entry of deduped) {
    const key = entry.target.key
    const webMarker = !records[key] && hasWebMarkers
      ? await previousWebRemoval(records, entry.rawHref, entry.target)
      : null
    const current = records[key] ?? webMarker
    resolved.push({ entry, current })
    if (!current && entry.savedAt == null) newUndatedTotal++
  }

  let added = 0
  let undatedAdded = 0
  let undatedRank = 0

  for (const { entry, current } of resolved) {
    const key = entry.target.key
    if (current?.removed) {
      skippedDeleted++
      continue
    }
    if (current) {
      const merged = ttSyncMergeActiveCard(current, entry.target)
      if (merged) {
        updates[key] = merged
        records[key] = merged
      }
      skippedExisting++
      continue
    }
    const at = entry.savedAt != null ? entry.savedAt : now
    const item = capturedItem(entry.target, '', at)
    if (!item.video && entry.target.url.includes('/photo/')) item.hasImage = true
    if (entry.savedAt == null) {
      undatedAdded++
      if (newUndatedTotal > 1) item.sortAt = now - undatedRank++
    }
    updates[key] = item
    records[key] = item
    added++
  }

  const status = {
    mode,
    checkedAt: now,
    added,
    skipped: skippedExisting + skippedDeleted + counts.invalidCount + counts.duplicateInFile,
    skippedExisting,
    skippedDeleted,
    skippedInvalid: counts.invalidCount,
    skippedShort: counts.shortLinkCount,
    skippedDuplicate: counts.duplicateInFile,
    undated: undatedAdded,
    totalProcessed: Math.max(declaredRows, deduped.length + counts.invalidCount + counts.duplicateInFile),
    empty: false,
    error: ''
  }

  try {
    await commitCaptures({ ...updates, [ttSyncStatusKey]: status }, obsolete)
  } catch {
    throw Error('Gagal menyimpan impor TikTok. Periksa ruang penyimpanan browser. Koleksi tidak berubah.')
  }
  return status
}

async function handleTtSyncMessage(message, sender) {
  if (message?.action !== ttSyncActionImport && message?.action !== ttSyncActionStatus) return undefined
  if (!ttSyncTrustedSender(sender)) {
    throw Error('Aksi impor TikTok hanya tersedia dari halaman Koleksi.')
  }
  if (message.action === ttSyncActionStatus) return ttSyncReadStatus()
  return ttSyncRunImport(message)
}
