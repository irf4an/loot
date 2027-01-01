// YT-02. Service worker runtime for YouTube Takeout CSV import (local, no OAuth)
// and optional manual read-only YouTube Data API playlist checks.
// Never store OAuth tokens in storage, messages, logs, or backups.
let ytSyncRevision = 0
let ytSyncActiveRun = null

function ytSyncReadOAuthConfig() {
  const oauth2 = chrome.runtime?.getManifest?.()?.oauth2
  const clientId = typeof oauth2?.client_id === 'string' ? oauth2.client_id.trim() : ''
  const scopes = Array.isArray(oauth2?.scopes) ? oauth2.scopes : []
  const configured = YT_SYNC_CLIENT_ID_RE.test(clientId) && scopes.includes(YT_SYNC_SCOPE)
  return {
    configured,
    reason: configured ? 'ok' : 'missing_oauth2'
  }
}

async function ytSyncCheckIdentityAccess() {
  const hasApi = Boolean(chrome.identity?.getAuthToken)
  if (!hasApi) return { available: false, granted: false }
  if (!chrome.permissions?.contains) return { available: true, granted: true }
  const granted = await chrome.permissions.contains({ permissions: ['identity'] }).catch(() => false)
  return { available: true, granted: Boolean(granted) }
}

async function ytSyncReadPrefs() {
  const bag = await local.get(YT_SYNC_PREFS_KEY)
  const prefs = bag?.[YT_SYNC_PREFS_KEY]
  return prefs && typeof prefs === 'object' ? prefs : {}
}

async function ytSyncReadSession() {
  const bag = await session.get(YT_SYNC_SESSION_KEY)
  const state = bag?.[YT_SYNC_SESSION_KEY]
  if (!state || typeof state !== 'object') return { state: null, expired: false }
  if (Number.isSafeInteger(state.validatedAt) && Date.now() - state.validatedAt > YT_SYNC_SESSION_TTL_MS) {
    await session.remove(YT_SYNC_SESSION_KEY)
    return { state: null, expired: true }
  }
  return { state, expired: false }
}

function ytSyncAssertTrustedSender(sender) {
  if (sender?.url !== chrome.runtime.getURL('library.html')) {
    throw Error('Aksi YouTube hanya diizinkan dari halaman Koleksi Loot.')
  }
}

function ytSyncSafePrefs(prefs) {
  return {
    lastCsv: prefs?.lastCsv && typeof prefs.lastCsv === 'object' ? prefs.lastCsv : null,
    lastApi: prefs?.lastApi && typeof prefs.lastApi === 'object' ? prefs.lastApi : null
  }
}

async function ytSyncBuildStatus(extra = {}) {
  const oauth = ytSyncReadOAuthConfig()
  const identity = await ytSyncCheckIdentityAccess()
  const { state, expired } = await ytSyncReadSession()
  const prefs = ytSyncSafePrefs(await ytSyncReadPrefs())
  const selectedId = state?.selectedPlaylistId && ytSyncIsValidPlaylistId(state.selectedPlaylistId)
    ? state.selectedPlaylistId
    : ''
  const playlists = Array.isArray(state?.playlists) ? state.playlists : []
  const selected = playlists.find(item => item.id === selectedId) || null
  const checkpoint = selected && state?.checkpoint?.playlistId === selected.id &&
    state?.checkpoint?.channelId === state?.channel?.id
    ? state.checkpoint
    : null
  return {
    oauthConfigured: oauth.configured,
    oauthReason: oauth.reason,
    identityAvailable: identity.available,
    identityGranted: identity.granted,
    connected: Boolean(state?.channel?.id),
    channel: state?.channel ? { id: state.channel.id, title: state.channel.title } : null,
    playlists,
    selectedPlaylistId: selected ? selected.id : '',
    hasCheckpoint: Boolean(checkpoint),
    checkpointAt: checkpoint?.completedAt || null,
    checkpointCount: checkpoint?.entries ? Object.keys(checkpoint.entries).length : 0,
    checking: Boolean(ytSyncActiveRun || state?.checking),
    sessionExpired: Boolean(expired || extra.sessionExpired),
    lastCsv: prefs.lastCsv,
    lastApi: prefs.lastApi,
    ...extra
  }
}

// Reuses Loot's serialized writer, Web alias migration, personal fields preservation,
// and Trash/permanent removal markers. Never resurrects removed items.
async function ytSyncApplyImport(records, candidates, { now = Date.now(), useIngestTime = false, prefsUpdate = null } = {}) {
  const targetKeys = new Set(candidates.map(candidate => candidate.target.key))
  const { updates, obsolete } = planLinkUpgrades(records, targetKeys, false)
  const hasWebMarkers = Object.keys(records).some(key => key.startsWith('removedWeb:'))
  const removedWebAliasKeys = new Set()

  if (typeof readYouTube === 'function') {
    for (const key of Object.keys(records)) {
      if (!key.startsWith('web:')) continue
      const record = records[key]
      if (!record?.removed) continue
      const target = readYouTube(key.slice(4))
      if (target && targetKeys.has(target.key)) removedWebAliasKeys.add(target.key)
    }
  }

  let added = 0
  let updated = 0
  let skippedExisting = 0
  let skippedRemoved = 0

  for (const candidate of candidates) {
    const { target, rawUrl, at, title, author } = candidate
    const key = target.key
    const current = records[key]

    if (current?.removed || removedWebAliasKeys.has(key) ||
        (hasWebMarkers && await previousWebRemoval(records, rawUrl || target.url, target))) {
      skippedRemoved++
      continue
    }

    if (isLootItem(key, current)) {
      const next = { ...current }
      let changed = false
      if (next.positionSeconds == null && target.positionSeconds != null &&
          Number.isSafeInteger(target.positionSeconds) && target.positionSeconds >= 0) {
        next.positionSeconds = target.positionSeconds
        changed = true
      }
      const cleanTitle = ytSyncCleanTitle(title)
      if (!ytSyncHasRealTitle(next.title, next.url) && ytSyncHasRealTitle(cleanTitle, target.url)) {
        next.title = cleanTitle
        changed = true
      }
      const cleanAuthor = ytSyncCleanAuthor(author)
      if (!next.author && cleanAuthor) {
        next.author = cleanAuthor
        changed = true
      }
      if (changed) {
        updates[key] = next
        records[key] = next
        updated++
      } else {
        skippedExisting++
      }
      continue
    }

    const validAt = Number.isSafeInteger(at) && at >= YT_SYNC_MIN_TIMESTAMP && at <= now + YT_SYNC_FUTURE_SKEW_MS
      ? at
      : now
    const itemAt = useIngestTime ? now : validAt
    const cleanTitle = ytSyncCleanTitle(title)
    const cleanAuthor = ytSyncCleanAuthor(author)
    const item = capturedItem(
      { ...target, author: cleanAuthor || target.author || '' },
      cleanTitle || target.url,
      itemAt
    )
    if (useIngestTime || itemAt === now) {
      item.sortAt = now - added
    }
    updates[key] = item
    records[key] = item
    added++
  }

  if (prefsUpdate) {
    updates[YT_SYNC_PREFS_KEY] = prefsUpdate
  }

  if (Object.keys(updates).length || obsolete.length) {
    try {
      await commitCaptures(updates, obsolete)
    } catch (error) {
      if (/quota/i.test(error?.message || '')) {
        throw Error('Ruang penyimpanan browser tidak cukup. Data YouTube tidak ditulis.')
      }
      throw error
    }
  }

  return { added, updated, skippedExisting, skippedRemoved }
}

function ytSyncMakeApiError(message, code) {
  const error = Error(message)
  if (code) error.code = code
  return error
}

async function ytSyncGetToken(interactive) {
  if (!chrome.identity?.getAuthToken) {
    throw ytSyncMakeApiError('Layanan otorisasi browser tidak tersedia.', 'noIdentity')
  }
  let result
  try {
    result = await chrome.identity.getAuthToken({ interactive, scopes: [YT_SYNC_SCOPE] })
  } catch {
    throw ytSyncMakeApiError(
      interactive ? 'Otorisasi YouTube dibatalkan atau gagal.' : 'Sesi YouTube berakhir. Hubungkan kembali.',
      interactive ? 'authCancelled' : 'authExpired'
    )
  }
  const token = typeof result === 'string' ? result : result?.token
  const grantedScopes = typeof result === 'object' && Array.isArray(result?.grantedScopes)
    ? result.grantedScopes
    : null
  if (!token) {
    throw ytSyncMakeApiError(
      interactive ? 'Otorisasi YouTube dibatalkan atau gagal.' : 'Sesi YouTube berakhir. Hubungkan kembali.',
      interactive ? 'authCancelled' : 'authExpired'
    )
  }
  if (grantedScopes && !grantedScopes.includes(YT_SYNC_SCOPE)) {
    await ytSyncRemoveCachedToken(token)
    throw ytSyncMakeApiError('Izin baca YouTube (youtube.readonly) tidak diberikan.', 'missingScope')
  }
  return token
}

async function ytSyncRemoveCachedToken(token) {
  if (!token || !chrome.identity?.removeCachedAuthToken) return
  try {
    await chrome.identity.removeCachedAuthToken({ token })
  } catch {}
}

async function ytSyncRevokeToken(token) {
  if (!token) return true
  const url = new URL(YT_SYNC_REVOKE_URL)
  url.searchParams.set('token', token)
  const body = url.search.slice(1)
  try {
    const response = await fetch(YT_SYNC_REVOKE_URL, {
      method: 'POST',
      credentials: 'omit',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body
    })
    return response.ok
  } catch {
    return false
  }
}

function ytSyncMapApiHttpError(status, reason) {
  if (status === 401) {
    return ytSyncMakeApiError('Sesi YouTube berakhir. Hubungkan kembali.', 'authExpired')
  }
  if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded' || reason === 'rateLimitExceeded' ||
      reason === 'userRateLimitExceeded' || status === 429) {
    return ytSyncMakeApiError('Kuota YouTube API sementara habis. Cek belum selesai. Coba lagi nanti.', 'quota')
  }
  if (reason === 'playlistItemsNotAccessible' || reason === 'playlistNotFound' ||
      reason === 'playlistForbidden' || status === 404) {
    return ytSyncMakeApiError('Playlist tidak dapat diakses. Periksa kanal dan pilihan playlist.', 'playlistAccess')
  }
  if (reason === 'invalidPageToken') {
    return ytSyncMakeApiError('Urutan halaman playlist berubah saat dibaca. Coba cek ulang.', 'invalidPage')
  }
  if (status === 403) {
    return ytSyncMakeApiError('Akses YouTube ditolak. Periksa izin dan pilihan playlist.', 'forbidden')
  }
  if (status >= 500) {
    return ytSyncMakeApiError('Layanan YouTube sedang bermasalah. Cek belum selesai. Coba lagi nanti.', 'server')
  }
  return ytSyncMakeApiError('Cek belum selesai. Coba lagi nanti.', 'apiError')
}

async function ytSyncApiGet(endpoint, params, tokenRef, allowRefresh = true) {
  if (!['channels', 'playlists', 'playlistItems', 'videos'].includes(endpoint)) {
    throw ytSyncMakeApiError('Endpoint YouTube API tidak diizinkan.', 'invalidEndpoint')
  }
  const url = new URL(YT_SYNC_API_BASE + endpoint)
  for (const [key, value] of Object.entries(params || {})) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value))
  }
  if (!url.href.startsWith(YT_SYNC_API_BASE)) {
    throw ytSyncMakeApiError('Endpoint YouTube API tidak diizinkan.', 'invalidEndpoint')
  }
  let response
  try {
    response = await fetch(url.href, {
      method: 'GET',
      credentials: 'omit',
      cache: 'no-store',
      headers: {
        Authorization: 'Bearer ' + tokenRef.token,
        Accept: 'application/json'
      }
    })
  } catch {
    throw ytSyncMakeApiError('Koneksi ke YouTube gagal. Cek belum selesai. Coba lagi nanti.', 'network')
  }
  if (response.status === 401 && allowRefresh) {
    const oldToken = tokenRef.token
    await ytSyncRemoveCachedToken(oldToken)
    tokenRef.token = await ytSyncGetToken(false)
    return ytSyncApiGet(endpoint, params, tokenRef, false)
  }
  let body = null
  try {
    body = await response.json()
  } catch {}
  if (!response.ok) {
    const reason = body?.error?.errors?.[0]?.reason || ''
    throw ytSyncMapApiHttpError(response.status, reason)
  }
  if (!body || typeof body !== 'object') {
    throw ytSyncMakeApiError('Respons YouTube API tidak valid. Coba lagi nanti.', 'invalidBody')
  }
  return body
}

async function ytSyncFetchChannel(tokenRef) {
  const body = await ytSyncApiGet('channels', {
    mine: 'true',
    part: 'id,snippet',
    fields: 'items(id,snippet/title)'
  }, tokenRef)
  const items = Array.isArray(body.items) ? body.items : []
  if (items.length !== 1 || typeof items[0]?.id !== 'string' || !items[0].id.trim()) {
    throw ytSyncMakeApiError('Kanal YouTube tidak terverifikasi atau ambigu. Gunakan profil terpisah.', 'channelAmbiguous')
  }
  return {
    id: items[0].id.trim(),
    title: ytSyncCleanAuthor(items[0].snippet?.title) || 'Kanal YouTube'
  }
}

async function ytSyncFetchOwnedPlaylists(tokenRef, channelId) {
  const playlists = []
  const seenIds = new Set()
  const seenTokens = new Set()
  let pageToken = ''
  for (let page = 0; page < YT_SYNC_API_MAX_PLAYLIST_PAGES; page++) {
    const body = await ytSyncApiGet('playlists', {
      mine: 'true',
      part: 'snippet,status,contentDetails',
      maxResults: '50',
      pageToken,
      fields: 'nextPageToken,items(id,snippet(channelId,title),status/privacyStatus,contentDetails/itemCount)'
    }, tokenRef)
    const items = Array.isArray(body.items) ? body.items : []
    for (const item of items) {
      const id = typeof item?.id === 'string' ? item.id.trim() : ''
      if (!ytSyncIsValidPlaylistId(id) || seenIds.has(id)) continue
      if (item?.snippet?.channelId !== channelId) continue
      const privacy = item?.status?.privacyStatus
      if (!['public', 'unlisted', 'private'].includes(privacy)) continue
      seenIds.add(id)
      const count = Number(item?.contentDetails?.itemCount)
      playlists.push({
        id,
        title: ytSyncCleanTitle(item.snippet?.title) || 'Playlist tanpa judul',
        privacy,
        itemCount: Number.isSafeInteger(count) && count >= 0 ? count : 0
      })
    }
    const nextToken = typeof body.nextPageToken === 'string' ? body.nextPageToken : ''
    if (!nextToken) break
    if (seenTokens.has(nextToken)) {
      throw ytSyncMakeApiError('Daftar playlist tidak konsisten. Coba hubungkan ulang.', 'invalidPage')
    }
    seenTokens.add(nextToken)
    pageToken = nextToken
  }
  return playlists
}

async function ytSyncVerifyPlaylistOwnership(tokenRef, playlistId, channelId) {
  if (ytSyncIsBlockedPlaylistId(playlistId)) {
    throw ytSyncMakeApiError('Pilih playlist biasa milikmu. Tonton nanti tidak bisa dibaca lewat API.', 'watchLaterBlocked')
  }
  if (!ytSyncIsValidPlaylistId(playlistId)) {
    throw ytSyncMakeApiError('ID playlist tidak valid.', 'invalidPlaylist')
  }
  const body = await ytSyncApiGet('playlists', {
    id: playlistId,
    part: 'snippet,status,contentDetails',
    fields: 'items(id,snippet(channelId,title),status/privacyStatus,contentDetails/itemCount)'
  }, tokenRef)
  const items = Array.isArray(body.items) ? body.items : []
  if (items.length !== 1 || items[0]?.id !== playlistId) {
    throw ytSyncMakeApiError('Playlist tidak dapat diakses. Periksa kanal dan pilihan playlist.', 'playlistAccess')
  }
  const item = items[0]
  if (item?.snippet?.channelId !== channelId) {
    throw ytSyncMakeApiError('Playlist bukan milik kanal yang sedang terhubung.', 'playlistOwner')
  }
  const count = Number(item?.contentDetails?.itemCount)
  return {
    id: playlistId,
    title: ytSyncCleanTitle(item.snippet?.title) || 'Playlist tanpa judul',
    privacy: ['public', 'unlisted', 'private'].includes(item?.status?.privacyStatus) ? item.status.privacyStatus : 'private',
    itemCount: Number.isSafeInteger(count) && count >= 0 ? count : 0
  }
}

async function ytSyncFetchAllPlaylistItems(tokenRef, playlistId) {
  const entries = []
  const entryMap = {}
  const seenEntryIds = new Set()
  const seenTokens = new Set()
  let totalResults = null
  let pageToken = ''
  const now = Date.now()

  for (let page = 0; page < YT_SYNC_API_MAX_PAGES; page++) {
    const body = await ytSyncApiGet('playlistItems', {
      playlistId,
      part: 'snippet,contentDetails,status',
      maxResults: '50',
      pageToken,
      fields: 'nextPageToken,pageInfo/totalResults,items(id,snippet(playlistId,title,publishedAt,videoOwnerChannelTitle,resourceId(kind,videoId)),contentDetails(videoId,videoPublishedAt),status/privacyStatus)'
    }, tokenRef)
    if (totalResults === null && Number.isSafeInteger(body.pageInfo?.totalResults) && body.pageInfo.totalResults >= 0) {
      totalResults = body.pageInfo.totalResults
    }
    const items = Array.isArray(body.items) ? body.items : []
    for (const raw of items) {
      const normalized = ytSyncNormalizeApiEntry(raw, playlistId, now)
      if (!normalized) continue
      if (seenEntryIds.has(normalized.entryId)) {
        throw ytSyncMakeApiError('Daftar playlist berubah saat dibaca. Coba cek ulang.', 'invalidPage')
      }
      seenEntryIds.add(normalized.entryId)
      entries.push(normalized)
      entryMap[normalized.entryId] = normalized.skipped ? 'skipped' : normalized.videoId
    }
    const nextToken = typeof body.nextPageToken === 'string' ? body.nextPageToken : ''
    if (!nextToken) return { entries, entryMap, totalResults: totalResults ?? entries.length }
    if (seenTokens.has(nextToken)) {
      throw ytSyncMakeApiError('Urutan halaman playlist berulang. Coba cek ulang.', 'invalidPage')
    }
    seenTokens.add(nextToken)
    pageToken = nextToken
  }
  throw ytSyncMakeApiError(
    'Playlist melebihi batas 1.000 video untuk cek API. Gunakan impor CSV Google Takeout di atas.',
    'tooLarge'
  )
}

async function ytSyncVerifyPublicVideos(tokenRef, candidates) {
  const uniqueIds = [...new Set(candidates.map(item => item.target.key.slice(3)))]
  const verifiedMap = new Map()
  for (let i = 0; i < uniqueIds.length; i += 50) {
    const chunk = uniqueIds.slice(i, i + 50)
    const body = await ytSyncApiGet('videos', {
      id: chunk.join(','),
      part: 'snippet,status',
      fields: 'items(id,snippet(title,channelTitle,publishedAt),status(privacyStatus,uploadStatus))'
    }, tokenRef)
    const items = Array.isArray(body.items) ? body.items : []
    for (const item of items) {
      const id = typeof item?.id === 'string' ? item.id.trim() : ''
      if (!/^[\w-]{11}$/.test(id)) continue
      if (item?.status?.privacyStatus !== 'public') continue
      const title = ytSyncCleanTitle(item.snippet?.title)
      if (!title) continue
      verifiedMap.set(id, {
        title,
        author: ytSyncCleanAuthor(item.snippet?.channelTitle)
      })
    }
  }
  const verified = []
  let skippedUnavailable = 0
  for (const candidate of candidates) {
    const meta = verifiedMap.get(candidate.target.key.slice(3))
    if (!meta) {
      skippedUnavailable++
      continue
    }
    verified.push({
      ...candidate,
      title: meta.title,
      author: meta.author || candidate.author
    })
  }
  return { verified, skippedUnavailable }
}

async function ytSyncImportCsvMessage(message) {
  if (typeof message.text !== 'string') throw Error('File CSV tidak terbaca.')
  const fileName = typeof message.fileName === 'string' ? message.fileName.slice(0, 200) : ''
  const now = Date.now()
  const parsed = ytSyncParseTakeoutCsv(message.text, { fileName, now })
  const invalidCount = parsed.stats.invalidIds + parsed.stats.invalidDates + parsed.stats.invalidRows

  return serialize(async () => {
    const records = await local.get(null)
    const prevPrefs = ytSyncSafePrefs(records[YT_SYNC_PREFS_KEY])
    const summary = parsed.empty
      ? { added: 0, updated: 0, skippedExisting: 0, skippedRemoved: 0 }
      : await ytSyncApplyImport(records, parsed.items, { now })
    const lastCsv = {
      checkedAt: now,
      empty: parsed.empty,
      listKind: parsed.listKind,
      totalRows: parsed.stats.totalRows,
      validUnique: parsed.stats.validUnique,
      duplicateRows: parsed.stats.duplicateRows,
      invalidCount,
      added: summary.added,
      updated: summary.updated,
      skippedExisting: summary.skippedExisting,
      skippedRemoved: summary.skippedRemoved
    }
    await local.set({ [YT_SYNC_PREFS_KEY]: { ...prevPrefs, lastCsv } })
    return {
      ...lastCsv,
      status: await ytSyncBuildStatus()
    }
  })
}

async function ytSyncConnectMessage(sender) {
  if (sender?.tab?.incognito) {
    throw Error('Koneksi YouTube tidak didukung di jendela samaran.')
  }
  if (!ytSyncReadOAuthConfig().configured) {
    throw Error('Klien OAuth belum dikonfigurasi pada build ini. Gunakan impor CSV Takeout di atas.')
  }
  const identity = await ytSyncCheckIdentityAccess()
  if (!identity.available || !identity.granted) {
    throw Error('Izin identitas browser belum diberikan.')
  }
  if (ytSyncActiveRun) throw Error('Proses YouTube lain sedang berjalan. Tunggu hingga selesai.')
  const runRevision = ++ytSyncRevision
  ytSyncActiveRun = { kind: 'connect', revision: runRevision }
  try {
    const token = await ytSyncGetToken(true)
    const tokenRef = { token }
    const channel = await ytSyncFetchChannel(tokenRef)
    const playlists = await ytSyncFetchOwnedPlaylists(tokenRef, channel.id)
    return await serialize(async () => {
      if (ytSyncRevision !== runRevision) {
        throw Error('Koneksi dibatalkan karena perubahan pengaturan.')
      }
      const { state: prev } = await ytSyncReadSession()
      const sameChannel = prev?.channel?.id === channel.id
      const prevSelected = sameChannel && playlists.some(item => item.id === prev.selectedPlaylistId)
        ? prev.selectedPlaylistId
        : ''
      const nextState = {
        channel,
        playlists,
        selectedPlaylistId: prevSelected,
        checkpoint: sameChannel && prevSelected && prev?.checkpoint?.playlistId === prevSelected
          ? prev.checkpoint
          : null,
        validatedAt: Date.now(),
        checking: false
      }
      await session.set({ [YT_SYNC_SESSION_KEY]: nextState })
      return ytSyncBuildStatus()
    })
  } finally {
    if (ytSyncActiveRun?.revision === runRevision) ytSyncActiveRun = null
  }
}

async function ytSyncSelectPlaylistMessage(message) {
  const playlistId = typeof message.playlistId === 'string' ? message.playlistId.trim() : ''
  if (playlistId && ytSyncIsBlockedPlaylistId(playlistId)) {
    throw Error('Pilih playlist biasa milikmu. Tonton nanti tidak bisa dibaca lewat API.')
  }
  if (playlistId && !ytSyncIsValidPlaylistId(playlistId)) {
    throw Error('ID playlist tidak valid.')
  }
  return serialize(async () => {
    const { state, expired } = await ytSyncReadSession()
    if (!state?.channel?.id) {
      return ytSyncBuildStatus({ sessionExpired: expired, error: expired ? 'Sesi YouTube berakhir. Hubungkan kembali.' : 'Hubungkan YouTube terlebih dahulu.' })
    }
    if (playlistId && !state.playlists?.some(item => item.id === playlistId)) {
      throw Error('Playlist tidak ditemukan pada kanal yang sedang terhubung.')
    }
    ytSyncRevision++
    ytSyncActiveRun = null
    const nextState = {
      ...state,
      selectedPlaylistId: playlistId,
      checkpoint: null,
      checking: false,
      validatedAt: Date.now()
    }
    await session.set({ [YT_SYNC_SESSION_KEY]: nextState })
    return ytSyncBuildStatus()
  })
}

async function ytSyncCheckPlaylistMessage(message, sender) {
  if (sender?.tab?.incognito) {
    throw Error('Cek playlist YouTube tidak didukung di jendela samaran.')
  }
  if (!ytSyncReadOAuthConfig().configured) {
    throw Error('Klien OAuth belum dikonfigurasi pada build ini. Gunakan impor CSV Takeout di atas.')
  }
  const importAll = message.mode === 'importAll'
  const prepared = await serialize(async () => {
    if (ytSyncActiveRun) throw Error('Cek playlist sedang berjalan. Tunggu hingga selesai.')
    const { state, expired } = await ytSyncReadSession()
    if (!state?.channel?.id) {
      throw Error(expired ? 'Sesi YouTube berakhir. Hubungkan kembali.' : 'Hubungkan YouTube terlebih dahulu.')
    }
    const playlistId = typeof message.playlistId === 'string' && message.playlistId.trim()
      ? message.playlistId.trim()
      : state.selectedPlaylistId
    if (ytSyncIsBlockedPlaylistId(playlistId)) {
      throw Error('Pilih playlist biasa milikmu. Tonton nanti tidak bisa dibaca lewat API.')
    }
    if (!ytSyncIsValidPlaylistId(playlistId) || !state.playlists?.some(item => item.id === playlistId)) {
      throw Error('Pilih playlist biasa milik kanalmu terlebih dahulu.')
    }
    const runRevision = ++ytSyncRevision
    const startedAt = Date.now()
    ytSyncActiveRun = { kind: 'check', revision: runRevision, playlistId, startedAt }
    await session.set({ [YT_SYNC_SESSION_KEY]: { ...state, checking: true } })
    const checkpoint = !importAll && state.checkpoint?.playlistId === playlistId &&
      state.checkpoint?.channelId === state.channel.id
      ? state.checkpoint
      : null
    return { runRevision, startedAt, channel: state.channel, playlistId, checkpoint }
  })

  try {
    const token = await ytSyncGetToken(false)
    const tokenRef = { token }
    const currentChannel = await ytSyncFetchChannel(tokenRef)
    if (currentChannel.id !== prepared.channel.id) {
      throw ytSyncMakeApiError('Kanal aktif berubah. Hubungkan ulang dan pilih playlist.', 'channelChanged')
    }
    const playlistMeta = await ytSyncVerifyPlaylistOwnership(tokenRef, prepared.playlistId, prepared.channel.id)
    let snapshot = await ytSyncFetchAllPlaylistItems(tokenRef, prepared.playlistId)
    const needsStabilityCheck = !prepared.checkpoint || snapshot.entries.length === 0 ||
      !ytSyncEntryMapsEqual(snapshot.entryMap, prepared.checkpoint.entries)
    if (needsStabilityCheck) {
      const second = await ytSyncFetchAllPlaylistItems(tokenRef, prepared.playlistId)
      if (!ytSyncEntryMapsEqual(snapshot.entryMap, second.entryMap)) {
        throw ytSyncMakeApiError('Daftar playlist berubah selama pembacaan. Coba cek ulang.', 'unstable')
      }
      snapshot = second
    }
    const now = Date.now()
    const isBaseline = !importAll && !prepared.checkpoint
    let candidates = []
    let skippedUnavailable = snapshot.entries.filter(entry => entry.skipped).length
    let skippedUncertainDate = 0
    let skippedOutsideWindow = 0

    if (importAll) {
      const seenVideos = new Set()
      for (const entry of snapshot.entries) {
        if (entry.skipped || !entry.target || seenVideos.has(entry.videoId)) continue
        seenVideos.add(entry.videoId)
        candidates.push({
          target: entry.target,
          rawUrl: entry.target.url,
          at: entry.publishedAt ?? now,
          title: entry.title,
          author: entry.author
        })
      }
    } else if (!isBaseline) {
      const delta = ytSyncSelectIncrementalCandidates(snapshot.entries, prepared.checkpoint, now)
      if (delta.inconsistent) {
        throw ytSyncMakeApiError('Struktur playlist berubah tidak terduga. Pilih ulang playlist untuk menetapkan awal.', 'inconsistent')
      }
      candidates = delta.candidates
      skippedUnavailable = delta.skippedUnavailable
      skippedUncertainDate = delta.skippedUncertainDate
      skippedOutsideWindow = delta.skippedOutsideWindow
    }

    let verified = []
    if (candidates.length) {
      const check = await ytSyncVerifyPublicVideos(tokenRef, candidates)
      verified = check.verified
      skippedUnavailable += check.skippedUnavailable
    }

    return await serialize(async () => {
      if (ytSyncRevision !== prepared.runRevision) {
        throw Error('Cek dibatalkan karena perubahan pilihan atau penghapusan data.')
      }
      const { state } = await ytSyncReadSession()
      if (!state?.channel?.id || state.channel.id !== prepared.channel.id) {
        throw Error('Sesi YouTube berubah. Hubungkan kembali.')
      }
      const records = await local.get(null)
      const prevPrefs = ytSyncSafePrefs(records[YT_SYNC_PREFS_KEY])
      const summary = verified.length
        ? await ytSyncApplyImport(records, verified, { now, useIngestTime: !importAll })
        : { added: 0, updated: 0, skippedExisting: 0, skippedRemoved: 0 }
      const completedAt = Date.now()
      const lastApi = {
        checkedAt: completedAt,
        mode: importAll ? 'importAll' : isBaseline ? 'baseline' : 'delta',
        totalEntries: snapshot.entries.length,
        added: summary.added,
        updated: summary.updated,
        skippedExisting: summary.skippedExisting,
        skippedRemoved: summary.skippedRemoved,
        skippedUnavailable,
        skippedUncertainDate,
        skippedOutsideWindow
      }
      await local.set({ [YT_SYNC_PREFS_KEY]: { ...prevPrefs, lastApi } })
      const updatedPlaylists = (state.playlists || []).map(item => item.id === playlistMeta.id ? playlistMeta : item)
      await session.set({
        [YT_SYNC_SESSION_KEY]: {
          ...state,
          playlists: updatedPlaylists,
          selectedPlaylistId: playlistMeta.id,
          checkpoint: {
            channelId: prepared.channel.id,
            playlistId: playlistMeta.id,
            startedAt: prepared.startedAt,
            completedAt,
            entries: snapshot.entryMap
          },
          validatedAt: completedAt,
          checking: false
        }
      })
      return {
        ...lastApi,
        status: await ytSyncBuildStatus()
      }
    })
  } catch (error) {
    await serialize(async () => {
      if (ytSyncRevision !== prepared.runRevision) return
      const { state } = await ytSyncReadSession()
      if (state) await session.set({ [YT_SYNC_SESSION_KEY]: { ...state, checking: false } })
    })
    throw error
  } finally {
    if (ytSyncActiveRun?.revision === prepared.runRevision) ytSyncActiveRun = null
  }
}

async function ytSyncDisconnectMessage() {
  ytSyncRevision++
  ytSyncActiveRun = null
  let revokedRemotely = true
  if (chrome.identity?.getAuthToken) {
    try {
      const result = await chrome.identity.getAuthToken({ interactive: false, scopes: [YT_SYNC_SCOPE] })
      const token = typeof result === 'string' ? result : result?.token
      if (token) {
        revokedRemotely = await ytSyncRevokeToken(token)
        await ytSyncRemoveCachedToken(token)
      }
    } catch {
      revokedRemotely = true
    }
  }
  return serialize(async () => {
    await session.remove(YT_SYNC_SESSION_KEY)
    const prefs = ytSyncSafePrefs(await ytSyncReadPrefs())
    await local.set({ [YT_SYNC_PREFS_KEY]: { lastCsv: prefs.lastCsv, lastApi: null } })
    return {
      revokedRemotely,
      status: await ytSyncBuildStatus()
    }
  })
}

async function ytSyncOnClear() {
  ytSyncRevision++
  ytSyncActiveRun = null
  const { state } = await ytSyncReadSession()
  if (state?.checking) {
    await session.set({ [YT_SYNC_SESSION_KEY]: { ...state, checking: false } })
  }
}

async function ytSyncHandleMessage(message, sender) {
  ytSyncAssertTrustedSender(sender)
  switch (message?.action) {
    case 'ytSyncStatus':
      return ytSyncBuildStatus()
    case 'ytSyncImportCsv':
      return ytSyncImportCsvMessage(message)
    case 'ytSyncConnect':
      return ytSyncConnectMessage(sender)
    case 'ytSyncSelectPlaylist':
      return ytSyncSelectPlaylistMessage(message)
    case 'ytSyncCheckPlaylist':
      return ytSyncCheckPlaylistMessage(message, sender)
    case 'ytSyncDisconnect':
      return ytSyncDisconnectMessage()
    default:
      throw Error('Aksi YouTube tidak dikenal.')
  }
}
