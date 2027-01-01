// One job per unique thumbnail, shared by native saves and manual scans.
// OCR never persists its input. OFF-03 separately handles opt-in photo archives.
const photoJobs = new Map()
let readingPhoto
let scanBatch
let coolingDown = false
const imagePauseMs = 750
const idleAccess = {permissions:['idle']}
const idleSeconds = 60

async function waitForIdle() {
  if (!chrome.permissions || !await chrome.permissions.contains(idleAccess)) return false
  try {
    return (await chrome.idle.queryState(idleSeconds)) !== 'idle'
  } catch {
    // A grant may have been revoked while the query was in flight.
    return chrome.permissions.contains(idleAccess)
  }
}

async function scanPower() {
  if ((await local.get(batteryKey))[batteryKey]!==true) return
  try {
    await ensureReader()
    const result=await chrome.runtime.sendMessage({action:'checkPower'})
    if (result?.charging===true) return
    if (result?.charging===false) return 'battery'
  } catch {}
  return 'unknown'
}

function resumeWaitingScan() {
  if (scanBatch?.jobs.size) return serialize(readNextPhoto)
}

function watchIdle() {
  if (!chrome.idle) return
  chrome.idle.onStateChanged.addListener(resumeWaitingScan)
}

// Only progress survives worker suspension. Rebuild from still-incomplete cards.
async function restoreWaitingScan() {
  const progress=(await session.get(scanStatusKey))[scanStatusKey]
  if (progress?.running && progress.paused && !scanBatch) await startImageScan(progress)
}

function inheritImageText(record, previous, captured) {
  const old = previous.filter(Boolean).flatMap(imageParts)
  const matched = old.find(part=>part.image === record.image)
  const sameCover = previous.find(item=>item && item.image === record.image)
  // A later sync can see only the mounted slides of the same album.
  const incoming = Array.isArray(captured?.extraPhotos) ? captured.extraPhotos : []
  const extras = sameCover?.extraPhotos?.length > incoming.length ? sameCover.extraPhotos : incoming
  delete record.extraPhotos
  delete record.ocrText
  delete record.visualLabels
  if (record.video || !storedPreview(record.image)) return record
  const seen = new Set([record.image])
  for (const part of extras || []) {
    if (seen.size >= photoLimit()) break
    // Only the previous record may supply a reference. Incoming posts supply pixels.
    if (!(extras===sameCover?.extraPhotos ? storedPreview(part?.image) : isThumbnail(part?.image)) || seen.has(part.image)) continue
    seen.add(part.image)
    record.extraPhotos ||= []
    record.extraPhotos.push({image:part.image})
  }
  for (const part of imageParts(record)) {
    const known = part === record ? matched : old.find(item=>item.image === part.image)
    if (typeof known?.ocrText === 'string') part.ocrText = known.ocrText
    if (known?.visualLabels) part.visualLabels = known.visualLabels
  }
  return record
}

function enqueuePhoto(record,captured,{manualOptions,synced=false}={}) {
  const manual = Boolean(manualOptions)
  if (!chrome.offscreen || !captured || record.video || isFacebookVideo(parsePost(record.url,record.source))) return
  const inputs = imageParts(captured)
  const wasEmpty = !photoJobs.size
  for (const part of imageParts(record)) {
    if (!needsImageAnalysis(part,manualOptions || {text:true,objects:true})) continue
    const image = part.image
    const pixels = inputs.find(candidate=>candidate?.image === image)
    if (!pixels) continue
    let job = photoJobs.get(image)
    if (!job) {
      const input = record.snapshot || pixels.ocrInput
      job = {image,input:isPhotoInput(input) || isMediaRef(record.snapshot) ? input : image,targets:new Map(),text:false,objects:false}
      photoJobs.set(image,job)
    }
    if (part.ocrText === undefined) job.text = true
    if (!part.visualLabels) job.objects = true
    const priority = manual ? 2 : synced ? 1 : 0
    const existing = job.targets.get(record.key)
    if (!existing || existing.at!==record.at || priority<existing.priority) {
      job.targets.set(record.key,{at:record.at,manual,priority})
    }
    if (manual) scanBatch.jobs.add(job)
  }
  if (!manual && !readingPhoto && photoJobs.size && (wasEmpty || scanBatch?.paused)) serialize(readNextPhoto)
}

function scanStatus() {
  if (!scanBatch) return {running:false,total:0,done:0,failed:0}
  const {total,failed,jobs,stopped}=scanBatch
  return {running:!stopped && jobs.size>0,paused:Boolean(scanBatch.paused && !stopped && jobs.size),
    power:scanBatch.power,total,done:total-jobs.size,failed,stopped:Boolean(stopped)}
}

async function publishScan() {
  const state = scanStatus()
  await session.set({[scanStatusKey]:state}).catch(()=>{})
  return state
}

async function startImageScan(previous) {
  if (scanStatus().running) return scanStatus()
  const records = await local.get(null)
  const options = imageOptions(records)
  if ((!options.text && !options.objects) || !chrome.offscreen) throw Error('Aktifkan analisis gambar terlebih dahulu.')
  scanBatch = {jobs:new Set(),failed:0,total:0,paused:await waitForIdle()}
  for (const item of collectionItems(records)) enqueuePhoto(item,item,{manualOptions:options})
  scanBatch.total = scanBatch.jobs.size + (previous ? previous.done-previous.failed : 0)
  if (scanBatch.jobs.size) serialize(readNextPhoto)
  return publishScan()
}

async function stopImageScan(all=false) {
  if (scanBatch) scanBatch.stopped = true
  for (const [image,job] of photoJobs) {
    for (const [key,target] of job.targets) if (all || target.manual) job.targets.delete(key)
    if (!job.targets.size) photoJobs.delete(image)
  }
  if (readingPhoto && !photoJobs.has(readingPhoto.job.image)) {
    readingPhoto = undefined
    await chrome.runtime.sendMessage({action:'cancelImageText'}).catch(()=>{})
    await readNextPhoto()
  }
  const result = await publishScan()
  scanBatch = undefined
  if (!photoJobs.size) await releaseReader().catch(()=>{})
  return result
}

async function setAnalysisEnabled(key,enabled) {
  if (typeof enabled !== 'boolean') throw Error('Pengaturan gambar tidak valid.')
  await local.set({[key]:enabled})
  if (!enabled) {
    const options = imageOptions(await local.get([ocrKey,visionKey]))
    if (!options.text && !options.objects) await stopImageScan(true)
    else if (readingPhoto?.[key===ocrKey?'text':'objects']) {
      readingPhoto = undefined
      await chrome.runtime.sendMessage({action:'cancelImageText'}).catch(()=>{})
      await readNextPhoto()
    }
  }
  return {}
}

async function readNextPhoto() {
  if (readingPhoto || coolingDown) return
  try {
    if (!photoJobs.size) return await releaseReader()
    const options = imageOptions(await local.get([ocrKey,visionKey]))
    // Select after the pause. A foreground save can overtake pending backfill.
    let job
    let best = Infinity
    let skipped = false
    for (const candidate of photoJobs.values()) {
      if (!(candidate.text && options.text || candidate.objects && options.objects)) {
        photoJobs.delete(candidate.image)
        if (scanBatch?.jobs.delete(candidate)) {
          scanBatch.total--
          skipped = true
        }
        continue
      }
      for (const {priority} of candidate.targets.values()) {
        if (priority<best) {
          job = candidate
          best = priority
        }
      }
      if (best===0) break
    }
    if (skipped) await publishScan()
    if (!photoJobs.size) return await releaseReader()
    if (best===2 && scanBatch) {
      const active=await waitForIdle()
      const power=active ? undefined : await scanPower()
      const paused=active || Boolean(power)
      if (scanBatch.paused!==paused || scanBatch.power!==power) {
        scanBatch.power=power
        scanBatch.paused=paused
        await publishScan()
      }
      if (paused) return releaseReader().catch(()=>{})
    }
    await ensureReader()
    const task = {job,text:options.text && job.text,objects:options.objects && job.objects,options}
    readingPhoto = task
    readMedia(job.input).then(image=>chrome.runtime.sendMessage({action:'readImageText',image,visionOnly:!task.text,objects:task.objects}))
      .catch(()=>null)
      .then(result=>serialize(()=>finishPhotoText(task,result)))
  } catch {
    readingPhoto = undefined
    photoJobs.clear()
    if (scanBatch?.jobs.size) {
      scanBatch.failed += scanBatch.jobs.size
      scanBatch.jobs.clear()
      await publishScan()
    }
    await releaseReader().catch(()=>{})
  }
}

async function finishPhotoText(task,result) {
  if (task !== readingPhoto) return
  const {job,options}=task
  // A new save can join an in-flight, labels-only backfill for the same pixels.
  if ((!task.text && options.text && job.text) || (!task.objects && options.objects && job.objects)) {
    readingPhoto = undefined
    return readNextPhoto()
  }
  photoJobs.delete(job.image)
  readingPhoto = undefined
  let failed = false
  try {
    const records = await local.get([...job.targets.keys()])
    const ref = local.migrate && !isMediaRef(job.image) ? await mediaKey(job.image) : job.image
    for (const [key,{at}] of job.targets) {
      const item = records[key]
      if (!isLootItem(key,item) || item.removed || item.video || item.at !== at) continue
      const part = imageParts(item).find(photo=>photo.image === job.image || photo.image === ref)
      if (!part) continue
      if (task.text && part.ocrText === undefined && typeof result?.text === 'string') {
        part.ocrText = result.text.replace(/[\u0000-\u001f\s]+/g,' ').trim().slice(0,4000)
      }
      if (task.objects && !part.visualLabels && validVisualLabels(result?.visualLabels)) part.visualLabels = result.visualLabels
      if (needsImageAnalysis(part,options)) failed = true
      if (part.ocrText !== undefined || part.visualLabels) {
        await local.set({[key]:item}).catch(()=>{failed=true})
      }
    }
  } catch { failed = true }
  finally {
    if (scanBatch?.jobs.delete(job)) {
      if (failed) scanBatch.failed++
      await publishScan()
    }
    if (!photoJobs.size) await readNextPhoto()
    else {
      // Keep the shared storage write queue free for saves, edits and cancellation.
      coolingDown = true
      setTimeout(()=>{
        coolingDown = false
        serialize(readNextPhoto)
      },imagePauseMs)
    }
  }
}

async function contentDigest(value) {
  const hash = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
}

async function screenshotKey(snapshot) {
  return 'shot:' + await contentDigest(snapshot)
}

async function importScreenshot({image,snapshot}) {
  if (!isThumbnail(image) || !isPhotoInput(snapshot)) throw Error('Gambar tidak valid.')
  const key = await screenshotKey(snapshot)
  const previous = (await local.get(key))[key]
  if (isLootItem(key,previous)) return {duplicate:true}
  const item = {key,source:'Lokal',url:'',title:'Tangkapan layar',at:Date.now(),image,snapshot,hasImage:true}
  await local.set({[key]:item})
  enqueuePhoto(item,item)
  return {key}
}
