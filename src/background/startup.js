// Session storage survives MV3 worker suspension, but never reuses a tab ID across restarts.
const session = chrome.storage.session
const syncWindowMs = 24 * 60 * 60 * 1000

// The write queue serializes creation/cleanup. Both platforms can read in
// parallel through one document, even after the worker has gone to sleep.
async function hasReader() {
  const contexts = await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT']})
  return contexts.length > 0
}

async function ensureReader() {
  if (await hasReader()) return
  await chrome.offscreen.createDocument({
    url:'offscreen.html', reasons:['DOM_PARSER','WORKERS'],
    justification:'Baca Tersimpan dan kenali teks serta objek pada gambar secara lokal tanpa membuka tab baru.'
  })
}

async function releaseReader() {
  const runs = await session.get(syncKeys)
  if (scanBatch?.power==='battery' && scanBatch.jobs.size && !scanBatch.stopped) return
  if (readingPhoto || (photoJobs.size && !scanBatch?.paused) || syncKeys.some(key => runs[key]?.silent)) return
  if (await hasReader()) await chrome.offscreen.closeDocument()
}

// A virtualised row can appear first as a bare Reel, then render its
// source post after scrolling. Resolve that alias before counting saves
// or looking for the previous sync boundary.
function pairSavedVideos(items) {
  const owners = new Map()
  for (const item of items) {
    const post = parsePost(item.url, 'Facebook')
    if (post?.kind !== 'post') continue
    const videos = new Set((item.media || []).map(url => parsePost(url, 'Facebook'))
      .filter(isFacebookVideo).map(link => link.key))
    if (videos.size !== 1) continue
    const [key] = videos
    if (owners.has(key) && owners.get(key) !== item) owners.set(key, null)
    else owners.set(key, item)
  }
  for (const [key, owner] of owners) {
    if (owner) owner.linkedVideoKey = key
  }
  const rows = new Set()
  for (const item of items) {
    const link = parsePost(item.url, 'Facebook')
    const owner = isFacebookVideo(link) && owners.get(link.key)
    if (owner) {
      owner.video = {...item.video, ...owner.video}
      owner.title ||= item.title
      owner.savedAt ??= item.savedAt
    }
    rows.add(owner || item)
  }
  return [...rows]
}

// Saved is displayed newest first. Locate the boundary before writing any
// records, so a newly imported phone save cannot stop the rest of its batch.
function savedBoundary(items, batch, records) {
  const known = existingFacebookRecords(records).filter(record => record.facebookSaved !== false)
  const head = records[facebookSyncKey]?.head
  // A desktop save made after a phone save may now be the first known card.
  // Prefer the actual checkpoint from the last scan when it is still present.
  if (head) {
    const checkpoint = batch.findIndex((link,i)=>link.key === head || items[i].linkedVideoKey === head)
    if (checkpoint >= 0) return checkpoint
  }
  return items.findIndex((item, i) => {
    const link = batch[i]
    if (!link.key) return false
    if (records[link.key]?.removed) return true
    if (item.linkedVideoKey && known.some(record => record.key === item.linkedVideoKey && isFacebookVideo(record))) return true
    const candidate = {...link, ...mediaReferences([item.url, ...(item.media || [])])}
    if (known.some(record => related(candidate, record))) return true
    // Facebook sometimes uses a numeric ID in Saved and a pfbid in the
    // feed. A unique long caption can locate the boundary, never merge IDs.
    if (link.kind === 'post' && link.title.length >= 65 &&
        !batch.some((other,j) => j !== i && captionMatches(link.title, other.title))) {
      const sameCaption = known.filter(record => record.kind === 'post' &&
        (!item.author || !record.author || record.author === item.author) &&
        captionMatches(record.title, link.title))
      if (sameCaption.length === 1 &&
          /^fb:\d+$/.test(link.key) !== /^fb:\d+$/.test(sameCaption[0].key)) return true
    }
    // A confirmed desktop Save may still be waiting for its permalink.
    const excerpt = matchingExcerpt(records, {...candidate, author:item.author, video:item.video}, [], batch)
    return Boolean(excerpt?.nativeSave)
  })
}

async function importFacebookSaved(run, response) {
  const items = pairSavedVideos(response.items.slice(0, savedLimit))
  const now = Date.now()
  const cutoff = now - syncWindowMs
  let added = 0
  let repaired = 0
  let older = 0
  let undated = 0
  let inferred = 0
  let checkpoint = {}
  try {
    const records = await local.get(null)
    const batch = items.map(item => ({...parsePost(item.url, 'Facebook'), title:cleanFacebookText(item.title)}))
    const boundary = run.repairOnly ? -1 : savedBoundary(items, batch, records)
    if (!run.repairOnly && run.silent && records[facebookSyncKey]?.head && boundary < 0 &&
        items.some(item => item.savedAt == null)) return {needsPage:true}
    if (!run.repairOnly && batch[0]?.key) {
      checkpoint = {head:batch[0].key, baseline:boundary === -1 && items.some(item => item.savedAt == null)}
    }
    for (let i = items.length - 1; i >= 0; i--) {
      const item = items[i]
      const link = parsePost(item.url, 'Facebook')
      if (!link) continue
      // Refresh exact matches even below the boundary. This never creates
      // a historical entry, changes a permalink or moves an older card.
      const existing = records[link.key]
      const removed = existing?.removed ? existing : records[item.linkedVideoKey]
      const resaved = removed?.removed && Number.isSafeInteger(item.savedAt) &&
        item.savedAt > removed.removedAt && item.savedAt <= now && item.savedAt >= cutoff
      if (removed?.removed && !resaved) continue
      if (!run.repairOnly && existing?.source === 'Facebook' && parsePost(existing.url, 'Facebook')?.key === link.key) {
        const details = facebookDetails([existing, item])
        const title = existing.title || cleanFacebookText(item.title)
        const preview = videoInfo(item.video)
          || (existing.video && isThumbnail(item.image) ? {thumbnail:item.image} : undefined)
        const addPreview = preview && ((preview.thumbnail && !existing.video?.thumbnail) ||
          (preview.seconds && !existing.video?.seconds))
        const addImage = !existing.video && !item.video && hasPostImage(item) &&
          (!hasPostImage(existing) || (isThumbnail(item.image) && (!existing.image ||
            (item.extraPhotos?.length || 0) > (existing.extraPhotos?.length || 0))))
        if (addPreview || addImage || existing.bookmarkIds || title !== existing.title || Object.entries(details).some(([name,value]) => value !== (existing[name] || ''))) {
          const updated = {...existing, key:link.key, ...details, title}
          if (addPreview) updated.video = {...preview,...existing.video}
          if (addImage) {
            await expandMedia(existing)
            updated.hasImage = true
            if (isThumbnail(item.image)) updated.image = item.image
          }
          if (existing.bookmarkIds) {
            delete updated.bookmarkIds
            updated.facebookSaved = true
          }
          if (addImage) inheritImageText(updated,[existing],item)
          await storeItem(updated,addImage ? item : undefined,true,addImage)
          records[link.key] = updated
        }
      }
      // Explicit dates still enforce the 24-hour limit. Without a reliable
      // date, only a position ahead of a known save can establish freshness.
      const dated = Number.isSafeInteger(item.savedAt) && item.savedAt > 0 && item.savedAt <= now
      const expired = dated && item.savedAt < cutoff
      const invalid = !dated && item.savedAt != null
      if (expired) older++
      if (expired || invalid) {
        // The age limit still prevents new imports, but old duplicate
        // cards already in the library can be repaired on a later scan.
        if (!item.linkedVideoKey || !(existing || records[item.linkedVideoKey])) {
          if (invalid) undated++
          continue
        }
      }
      const newer = i < boundary
      const repairOnly = run.repairOnly || expired || invalid || (!resaved && (boundary >= 0 ? !newer : !dated))
      const result = await saveFacebook({
        ...item, action: 'startupImport', at: dated ? item.savedAt : now - i, repairOnly,
        // Interleave dated and undated items in the order Facebook gave us.
        sortAt: newer ? now - i : undefined,
        repairCutoff: cutoff
      }, link, records, batch)
      if (!dated && result.duplicate === false) inferred++
      if (!dated && result.duplicate !== false && !result.upgraded) undated++
      if (result.upgraded) repaired++
      if (result.duplicate === false) added++
    }
  } catch {
    return {error: added + ' baru. Gagal menyimpan sisanya. Cek ruang penyimpanan.'}
  }
  return {added, repaired, count: items.length, older, undated, inferred, ...checkpoint, repairOnly: run.repairOnly}
}

// Keep covers when dropping newly added album photos is enough to fit a batch.
async function storeThreadsBatch(updates,records) {
  try {
    await local.set(updates)
  } catch (error) {
    if (!/quota/i.test(error.message)) throw error
    let trimmed = false
    for (const [key,item] of Object.entries(updates)) {
      if (!item.extraPhotos) continue
      const previous = records[key]
      if (previous?.extraPhotos) item.image = previous.image
      inheritImageText(item,[previous])
      trimmed = true
    }
    if (!trimmed) throw error
    await local.set(updates)
  }
}

// The timestamp on a Threads post is its publication date. Determine save
// order from Saved itself, never from the age of the post.
async function importThreadsSaved(run, response) {
  const records = await local.get(null)
  const prefs = records[threadsSyncKey] || {}
  const rows = new Map()
  for (const item of response.items.slice(0, savedLimit)) {
    const link = parsePost(item?.url, 'Threads')
    if (link && !rows.has(link.key)) rows.set(link.key, {...item,...link})
  }
  if (!rows.size) {
    if (response.empty && !response.items.length) return {added:0,count:0,empty:true,head:null,recent:[]}
    return {error:'Daftar Tersimpan Threads belum terbaca. Coba lagi.'}
  }
  const batch = [...rows.values()]
  // Prefer the last successful scan over a newer desktop save that could
  // otherwise hide phone saves made between the two.
  let boundary = prefs.empty ? batch.length : batch.findIndex(item => item.key === prefs.head)
  // A previously saved post may have been removed or become private.
  // Try the next known row before falling back to a desktop save.
  if (boundary < 0 && prefs.recent?.length) {
    boundary = batch.findIndex(item=>prefs.recent.includes(item.key))
  }
  if (boundary < 0) boundary = batch.findIndex(item => records[item.key]?.source === 'Threads' || records[item.key]?.removed)
  const partial = prefs.head && boundary < 0 && batch.some(item=>item.savedAt == null)
  const now = Date.now()
  const updates = {}
  let added = 0
  for (const [index,item] of batch.entries()) {
    const stored = records[item.key]
    const previous = stored?.removed ? undefined : stored
    const dated = Number.isSafeInteger(item.savedAt) && item.savedAt >= now - syncWindowMs && item.savedAt <= now
    if (!previous) {
      if (item.savedAt != null && !dated) continue
      if (stored?.removed) {
        if (!dated || item.savedAt <= stored.removedAt) continue
      } else if (boundary < 0 ? !dated : index >= boundary) continue
      added++
    }
    if (previous?.image && isThumbnail(item.image)) await expandMedia(previous)
    const record = threadsRecord(item,item.key,item.url,previous,dated ? item.savedAt : now - index)
    recoverTrashedTranscript(record,stored)
    if (previous?.title && (previous.tags || !item.title)) record.title = previous.tags ? previous.title : threadsExcerpt(previous.title)
    if (!previous) record.sortAt = now - index
    updates[item.key] = inheritImageText({...previous,...record},[previous],item)
    delete updates[item.key].bookmarkIds
  }
  if (Object.keys(updates).length) {
    try {
      await storeThreadsBatch(updates,records)
    } catch (error) {
      if (!/quota/i.test(error.message)) throw error
      // Drop only newly downloaded pixels. Keep prior previews, the video
      // duration and photo markers for a later repair.
      for (const [key,item] of Object.entries(updates)) {
        const previous = records[key]
        if (item.video?.thumbnail) {
          if (previous?.video?.thumbnail) item.video.thumbnail = previous.video.thumbnail
          else delete item.video.thumbnail
        }
        if (item.image && !previous?.image) {
          delete item.image
          if (!item.video) item.hasImage = true
        } else if (previous?.image) item.image = previous.image
        inheritImageText(item,[previous])
      }
      await local.set(updates)
    }
    for (const item of Object.values(updates)) {
      const row = rows.get(item.key)
      const previous = records[item.key]
      if (!previous?.image) await retainPostPhoto(item,row)
      if (item.image !== previous?.image || item.extraPhotos?.some(part=>
        !previous?.extraPhotos?.some(old=>old.image === part.image))) enqueuePhoto(item,row,{synced:true})
    }
  }
  const top = batch[0]
  // Without a reliable boundary, the newest visible post could also be old.
  // Offer just that post for explicit recovery, never the undated history.
  if (!added && !records[top.key] && top.savedAt == null && (!partial || !run.silent)) {
    const record = threadsRecord(top,top.key,top.url,undefined,now)
    await session.set({[threadsTopKey]:{id:run.requestId,record}})
  }
  if (partial) {
    return {added,count:batch.length,needsPage:true,
      error:(added ? added + ' baru. ' : '') + 'Penanda lama belum ditemukan di ' + batch.length + ' postingan Threads.'}
  }
  return {head:batch[0].key,recent:batch.slice(0,5).map(item=>item.key),
    empty:false,baseline:boundary < 0 && !added,added,count:batch.length}
}

async function acceptThreadsTop(id) {
  const candidate = (await session.get(threadsTopKey))[threadsTopKey]
  if (!candidate || candidate.id !== id || Date.now()-candidate.record.at > 15*60000 ||
      (await session.get(threadsSyncKey))[threadsSyncKey]?.started) {
    throw Error('Daftar berubah. Klik Cek Threads lagi.')
  }
  const {record} = candidate
  const prefs = (await local.get(threadsSyncKey))[threadsSyncKey]
  if (!prefs || (await local.get(record.key))[record.key]) {
    await session.remove(threadsTopKey)
    throw Error('Postingan sudah tersimpan atau pernah dihapus.')
  }
  const now = Date.now()
  await local.set({[record.key]:{...record,at:now},
    [threadsSyncKey]:{enabled:prefs.enabled,intervalMinutes:syncMinutes(prefs),head:record.key,checkedAt:now,added:1,
      recent:[record.key,...(prefs.recent || []).filter(key=>key!==record.key)].slice(0,5)}})
  enqueuePhoto({...record,at:now},record)
  await session.remove(threadsTopKey)
  return {}
}

function createSavedSync(source, key, syncAlarm, isSaved, importBatch) {
  const loginMessage = 'Login ke ' + source + ' di profil ini, lalu cek lagi.'
  const closedMessage = 'Tab Tersimpan ditutup sebelum pengecekan selesai.'
  const movedMessage = 'Tab keluar dari Tersimpan. Klik Cek sekarang untuk mengulang.'
  const getRun = async () => (await session.get(key))[key]
  const getPrefs = async () => ({enabled:true,...(await local.get(key))[key]})
  const periodicAlarm = 'lootPeriodic' + source

  // An MV3 worker may restart between ticks. Do not push back the next check
  // every time a save wakes it up, and never reuse the one-minute timeout.
  async function reconcileSchedule() {
    const prefs = await getPrefs()
    const minutes = prefs.enabled ? syncMinutes(prefs) : 0
    const scheduled = await chrome.alarms.get(periodicAlarm)
    if (!minutes) {
      if (scheduled) await chrome.alarms.clear(periodicAlarm)
    } else if (scheduled?.periodInMinutes !== minutes) {
      await chrome.alarms.create(periodicAlarm,{delayInMinutes:minutes,periodInMinutes:minutes})
    }
  }

  function destination(tab, run) {
    if (!tab || tab.windowId !== run.windowId) return
    const url = tab.pendingUrl || tab.url
    if (isSaved(url)) return 'saved'
    if (identify(url) === source && /^\/(?:login|accounts\/login|checkpoint|two_step_verification)(?:[/.]|$)/.test(new URL(url).pathname)) return 'login'
  }

  async function cancel(close = true) {
    const run = await getRun()
    await session.remove(key)
    await chrome.alarms.clear(syncAlarm)
    if (run?.silent) await releaseReader().catch(() => {})
    if (run?.tabId == null) return
    if (run.reading && (!close || run.keepOpen)) {
      chrome.tabs.sendMessage(run.tabId, {action:'stop' + source + 'Saved'}, {frameId:0}).catch(() => {})
    }
    if (!close || run.keepOpen) return
    const tab = await chrome.tabs.get(run.tabId).catch(() => null)
    if (destination(tab, run) && !tab.active) await chrome.tabs.remove(run.tabId).catch(() => {})
  }

  async function setSyncPreference(enabled,intervalMinutes) {
    if (typeof enabled !== 'boolean' || (intervalMinutes !== undefined && !syncIntervals.includes(intervalMinutes))) {
      throw Error('Jadwal sync tidak valid.')
    }
    const prefs = await getPrefs()
    const minutes = intervalMinutes ?? syncMinutes(prefs)
    await local.set({[key]:{...prefs,enabled,intervalMinutes:minutes}})
    if (!enabled || (!minutes && (await getRun())?.periodic)) await cancel()
    await reconcileSchedule()
    return {}
  }

  async function finishSync(result, close = true) {
    try {
      const prefs = await getPrefs()
      const { enabled, head, empty, recent } = prefs
      const previews = await previewSummary(await getRun(),prefs)
      await local.set({ [key]: { enabled, intervalMinutes:syncMinutes(prefs), head, empty, ...(recent && {recent}), checkedAt: Date.now(),
        ...previews, ...result } })
    } finally {
      await cancel(close)
    }
  }

  async function openSavedTab(run, url, priorAdded = 0) {
    const tab = await chrome.tabs.create({active:false, windowId:run.windowId, url})
    try {
      await session.set({[key]:{...run, silent:false, tabId:tab.id, priorAdded}})
    } catch (error) {
      // A tab may already have been activated or navigated by its owner.
      const current = await chrome.tabs.get(tab.id).catch(()=>null)
      if (destination(current,run) === 'saved' && !current.active) await chrome.tabs.remove(tab.id).catch(()=>{})
      throw error
    }
    if (run.silent) await releaseReader().catch(()=>{})
    // Ignore the initial blank document. The real navigation triggers onUpdated.
    if (tab.status === 'complete' && destination(tab, run)) await readSavedTab(tab.id)
  }

  async function continueInBrowser(run, error, partial = {}) {
    // Only a Cek Threads click opts this particular request into a fresh tab.
    // An old user-owned Saved tab can predate the phone save.
    if (run.temporary && run.silent && source === 'Threads') {
      try {
        await openSavedTab(run, 'https://www.threads.com/saved', partial.added)
      } catch {
        await finishSync({...partial,error:'Tab sementara Threads gagal dibuka. Klik Cek Threads lagi.'})
      }
      return
    }
    const tabs = await chrome.tabs.query({windowType:'normal'}).catch(() => [])
    const eligible = tabs.filter(tab => !tab.incognito && !tab.discarded && !tab.pendingUrl && isSaved(tab.url))
    const saved = eligible.find(tab=>tab.active) || eligible[0]
    if (!saved) {
      const reason = source === 'Threads' ? 'Klik Cek Threads untuk membaca Tersimpan lewat tab sementara.' :
        'Daftar belum lengkap. Lanjutkan lewat tab Tersimpan.'
      return finishSync({...partial,needsPage:true, error:error || reason})
    }
    // An existing user tab is read-only. Never scroll, reload or close it.
    await session.set({[key]:{...run, silent:false, tabId:saved.id, windowId:saved.windowId, keepOpen:true,
      priorAdded:partial.added || 0}})
    await releaseReader().catch(() => {})
    return readSavedTab(saved.id)
  }

  async function missingPreviews(retry) {
    const records = await local.get(null)
    const discover = []
    const pending = []
    for (const item of collectionItems(records)) {
      if (item.source !== source) continue
      const link = parsePost(item.url,source)
      if (link?.key !== item.key) continue
      if (needsPreview(item,link)) {
        pending.push({key:item.key,url:item.url,at:item.at,photo:hasPostImage(item)})
        continue
      }
      // Older captures can lack even the image flag. Only inspect the most
      // recent two on a manual check, within the same six-permalink budget.
      if (source === 'Threads' && !item.video && !hasPostImage(item) && discover.length < 2) {
        discover.push({key:item.key,url:item.url,at:item.at,photo:true,discover:true})
      }
    }
    if (!pending.length) return discover
    const offset = previewOffset(records[key],retry) % pending.length
    return pending.slice(offset).concat(pending.slice(0,offset)).slice(0,6-discover.length).concat(discover)
  }

  // Keep the rotation independent of the last popup report. Older versions
  // stored the offset in the report, which gets cleared on automatic scans.
  function previewOffset(prefs,retry) {
    if (retry && prefs?.previewReport?.start != null) return prefs.previewReport.start
    return prefs?.previewOffset ?? prefs?.previewReport?.next ?? 0
  }

  async function previewSummary(run,prefs) {
    const targets = run?.previewTargets || []
    const blocked = run?.blocked || []
    const start = previewOffset(prefs,run?.retryPreviews)
    let next = start
    let checked = 0, restored = 0
    // A rendered Saved tab can still supply a thumbnail after the silent
    // request failed. Count the final stored result, never the download.
    if (targets.length) {
      const stored = await local.get(targets.map(target=>target.key))
      for (const target of targets) {
        const item = stored[target.key]
        if (item?.source !== source || item.removed || item.at !== target.at) continue
        const link = parsePost(item.url,source)
        if (link?.key !== target.key) continue
        const ready = storedPreview(item.video?.thumbnail) || storedPreview(item.image)
        if (!ready && !(target.attempted && needsPreview(item,link))) continue
        checked++
        if (ready) restored++
        else if (!target.discover) next++
      }
    }
    const summary = {}
    if (next) summary.previewOffset = next
    if (checked || blocked.length) summary.previewReport = {checked,restored,blocked,start}
    return summary
  }

  async function applyPreviews(targets,replies) {
    for (const target of targets) {
      const reply = replies.get(target.key)
      const thumbnail = reply?.thumbnail
      if (!isThumbnail(thumbnail) && !(target.discover && reply?.hasImage)) continue
      const record = (await local.get(target.key))[target.key]
      if (!record || record.removed || record.source !== source || record.at !== target.at || record.url !== target.url) continue
      if (target.discover) {
        if (record.video || hasPostImage(record)) continue
      } else if (target.photo !== hasPostImage(record) || !needsPreview(record,parsePost(record.url,source))) continue
      const update = target.photo ? {hasImage:true} : {video:{...record.video,thumbnail}}
      if (target.photo && isThumbnail(thumbnail)) update.image = thumbnail
      try {
        const updated = inheritImageText({...record,...update},[record],reply)
        await local.set({[target.key]:updated})
        if (target.photo) enqueuePhoto(updated,{...reply,image:thumbnail},{synced:true})
      } catch { /* Keep the original record if the storage quota is full. */ }
    }
  }

  async function importSaved(run, response, targets = []) {
    const current = await getRun()
    if (!current || current.requestId !== run.requestId) return
    if (targets.length || response?.blocked?.length) {
      if (targets.length) {
        const replies = new Map((response?.previews || []).map(item=>[item.key,item]))
        await applyPreviews(targets,replies)
        run.previewTargets = targets.map(({key,at,discover})=>({key,at,discover,attempted:replies.has(key)}))
      }
      run.blocked = posterDomains().filter(domain=>
        response?.blocked?.includes(domain) || current.blocked?.includes(domain))
      await session.set({[key]:{...current,previewTargets:run.previewTargets,blocked:run.blocked}})
    }
    if (run.silent && (response?.needsPage || !response)) return continueInBrowser(run, response?.error)
    if (run.tabId != null) {
      const tab = await chrome.tabs.get(run.tabId).catch(() => null)
      if (destination(tab, run) !== 'saved') return finishSync({error: tab ? movedMessage : closedMessage}, false)
    }
    if (!Array.isArray(response?.items)) return finishSync({error: response?.error || 'Daftar Tersimpan tidak merespons. Coba lagi.',
      ...(source === 'Threads' && run.keepOpen && {needsPage:true})})
    let result
    try {
      result = await importBatch(run, response)
    } catch {
      result = {error:'Gagal menyimpan hasil. Cek ruang penyimpanan.'}
    }
    if (run.silent && result.needsPage) return continueInBrowser(run,result.error,result)
    if (run.priorAdded) result.added = (result.added || 0) + run.priorAdded
    if (source === 'Threads' && run.keepOpen && !result.added && !result.error && !result.baseline) {
      result.needsPage = true
      result.existingTab = true
    }
    await finishSync(result)
  }

  async function readSavedTab(id) {
    const run = await getRun()
    if (run?.tabId !== id || run.reading) return
    const tab = await chrome.tabs.get(id).catch(() => null)
    if (tab && (tab.status !== 'complete' || tab.pendingUrl)) return
    const page = destination(tab, run)
    if (page === 'login') return finishSync({error: loginMessage})
    if (!page) return finishSync({error: tab ? movedMessage : closedMessage}, false)
    const keepOpen = Boolean(run.keepOpen || tab.active)
    await session.set({[key]: {...run, reading: true, keepOpen}})
    // Release the queue during the DOM scan so cancellation and native saves still work.
    chrome.tabs.sendMessage(id, {action: 'read' + source + 'Saved', visibleOnly:keepOpen}, {frameId: 0})
      .catch(() => ({error: source + ' belum terbaca. Cek koneksi dan izin situs.'}))
      .then(response => serialize(() => importSaved(run, response)))
  }

  async function start(automatic, repairOnly = false, mode = 'silent') {
    const run = await getRun()
    if (run?.started) return {}
    const prefs = automatic ? await getPrefs() : null
    if (automatic && (!prefs.enabled || !await sourceAccess.enabled(source))) return {}
    const periodic = mode === 'periodic'
    try {
      const windows = (await chrome.windows.getAll({windowTypes: ['normal']})).filter(w => !w.incognito)
      const win = windows.find(w => w.focused) || windows[0]
      if (!win) {
        if (repairOnly) return {}
        if (!automatic) return {error: 'Buka jendela Chrome biasa untuk mengecek ' + source + '.'}
        await session.set({[key]: {waiting:true,periodic}})
        return {}
      }
      if (source === 'Threads') await session.remove(threadsTopKey)
      const started = Date.now()
      const [active] = await chrome.tabs.query({active:true, windowId:win.id})
      const origin = source === 'Threads' ? 'https://www.threads.com' :
        identify(active?.url) === source ? new URL(active.url).origin : 'https://www.facebook.com'
      const url = origin + (source === 'Threads' ? '/saved' : '/saved/')
      const request = {started, requestId:crypto.randomUUID(), windowId:win.id, repairOnly,periodic}
      await chrome.alarms.create(syncAlarm, {when: started + 60000})
      if (mode !== 'tab') {
        const scan = {...request, silent:true, retryPreviews:mode === 'retry',
          temporary:!automatic && source === 'Threads' && mode === 'fallback'}
        await session.set({[key]:scan})
        try {
          await ensureReader()
        } catch {
          await importSaved(scan,{needsPage:true})
          return {}
        }
        const previews = !automatic && !repairOnly ? await missingPreviews(scan.retryPreviews) : []
        const imagePrefs = await local.get([ocrKey,offlinePrefsKey])
        chrome.runtime.sendMessage({action:'readSavedResponse', source, url, ...(previews.length && {previews}),
          readText:imagePrefs[ocrKey] !== false || imagePrefs[offlinePrefsKey]?.photos === true,
          ...(periodic && prefs?.head && {previewBoundary:prefs.head})})
          .catch(() => ({needsPage:true}))
          .then(response => serialize(() => importSaved(scan, response, previews)))
        return {}
      }
      await openSavedTab(request,url)
    } catch {
      await finishSync({error: 'Gagal membuka Tersimpan. Coba lagi.'})
    }
    return {}
  }

  const ensureSchedule = ()=>serialize(reconcileSchedule).catch(()=>console.warn('Jadwal sync ' + source + ' belum tersedia.'))
  ensureSchedule()
  chrome.runtime.onInstalled.addListener(ensureSchedule)
  chrome.runtime.onStartup.addListener(async()=>{
    await ensureSchedule()
    await serialize(()=>start(true))
  })
  chrome.windows.onCreated.addListener(win => {
    if (win.type === 'normal' && !win.incognito) return serialize(async () => {
      const run = await getRun()
      if (run?.waiting) await start(true,false,run.periodic ? 'periodic' : 'silent')
    })
  })
  chrome.alarms.onAlarm.addListener(alarm => {
    if (alarm.name === periodicAlarm) return serialize(async()=>{
      const prefs = await getPrefs()
      const minutes = syncMinutes(prefs)
      if (!prefs.enabled || !minutes || minutes !== alarm.periodInMinutes) return
      // A delayed alarm may arrive immediately after startup or a manual check.
      const elapsed = Date.now() - prefs.checkedAt
      if (!prefs.repairOnly && elapsed >= 0 && elapsed < 60000) return
      // A suspended worker may have missed the one-minute timeout.
      const run = await getRun()
      if (run?.started && Date.now() - run.started >= 60000) await cancel(false)
      await start(true,false,'periodic')
    })
    if (alarm.name === syncAlarm) return serialize(async () => {
      const run = await getRun()
      if (run?.started && alarm.scheduledTime >= run.started + 60000) {
        await finishSync({error: source + ' terlalu lama dimuat. Coba lagi.'})
      }
    })
  })
  chrome.tabs.onUpdated.addListener((id, change) => {
    if (change.status === 'complete') return serialize(() => readSavedTab(id))
  })
  chrome.tabs.onRemoved.addListener(id => serialize(async () => {
    if ((await getRun())?.tabId === id) await finishSync({error: closedMessage}, false)
  }))
  chrome.tabs.onActivated.addListener(({tabId}) => serialize(async () => {
    const run = await getRun()
    if (run?.tabId !== tabId) return
    await session.set({[key]: {...run, keepOpen:true}})
    if (run.reading) chrome.tabs.sendMessage(tabId, {action:'pauseSavedScroll'}, {frameId:0}).catch(() => {})
  }))

  return {start, cancel, reconcileSchedule, setSyncPreference, getPrefs, getRun}
}

const facebookSync = createSavedSync('Facebook', facebookSyncKey, 'facebookSavedTimeout', isFacebookSaved, importFacebookSaved)
const threadsSync = createSavedSync('Threads', threadsSyncKey, 'threadsSavedTimeout', isThreadsSaved, importThreadsSaved)
