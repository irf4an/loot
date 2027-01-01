// Service worker only. Never persist a remote URL. Image decoding runs
// outside the collection's write queue and never delays a native save.
const previewJobs = new Map()
const waitingPreviews = []
let activePreviews = 0

function previewMissing(item) {
  return item && !item.removed && !storedPreview(item.image) && !storedPreview(item.video?.thumbnail)
}

async function downloadPreview(url,clip) {
  const controller = new AbortController()
  const timer = setTimeout(()=>controller.abort(),4500)
  const limit = 3 * 1024 * 1024
  try {
    const response = await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',
      redirect:'error',signal:controller.signal})
    const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
    if (!response.ok || !/^image\/(?:jpeg|png|webp|avif)$/.test(type) ||
        Number(response.headers.get('content-length')) > limit) return
    const stream = response.body.getReader()
    const chunks = []
    let bytes = 0
    while (true) {
      const {done,value} = await stream.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > limit) return
      chunks.push(value)
    }
    const bitmap = await createImageBitmap(new Blob(chunks,{type}))
    try {
      // Ignore tiny placeholder images and avoid processing large originals.
      if (bitmap.width < 120 || bitmap.height < 90 || bitmap.width * bitmap.height > 12000000) return
      if (clip) {
        if (bitmap.width!==clip.width || bitmap.height!==clip.height) return
        return await readWebImage(null,null,false,bitmap)
      }
      const thumbnail = await readWebImage(null,null,false,bitmap,true)
      if (isThumbnail(thumbnail)) return thumbnail
    } finally { bitmap.close() }
  } catch {
    // Expired images, offline operation and decoding errors leave the card intact.
  } finally {
    clearTimeout(timer)
    controller.abort()
  }
}

async function fillNativePreview(job) {
  const {key,at,source,urls,video} = job
  const matches = item=>previewMissing(item) && item.at === at && item.source === source &&
    parsePost(item.url,source)?.key === key
  if (!matches((await local.get(key))[key])) return
  let thumbnail = job.pixels
  if (!thumbnail) {
    for (const url of urls) {
      thumbnail = await downloadPreview(url) || job.pixels
      if (thumbnail) break
    }
  }
  if (!thumbnail) return
  await serialize(async()=>{
    // Re-read after the fetch so late results can't undo edits or Trash.
    const item = (await local.get(key))[key]
    if (!matches(item)) return
    addNativePreview(item,{thumbnail,video,hasImage:!video})
    await local.set({[key]:item})
  })
}

function runPreviewJobs() {
  while (activePreviews < 2 && waitingPreviews.length) {
    const job = waitingPreviews.shift()
    activePreviews++
    fillNativePreview(job).catch(()=>{}).finally(()=>{
      activePreviews--
      previewJobs.delete(job.key)
      runPreviewJobs()
    })
  }
}

function queueNativePreview(item,observed,thumbnail) {
  if (!previewMissing(item)) return
  const {source,key,at} = item
  const running = previewJobs.get(key)
  if (running && (source !== 'TikTok' || running.at !== at || running.pixels)) return
  if (!['YouTube','X','TikTok','Instagram'].includes(source)) return
  if (parsePost(item.url,source)?.key !== key) return
  let job
  if (isThumbnail(thumbnail)) {
    job = {key,source,at,video:Boolean(item.video),pixels:thumbnail}
  } else if (source === 'YouTube') {
    const id = key.slice(3)
    const base = 'https://i.ytimg.com/vi/' + id + '/'
    const seen = youTubeCover(observed,id)
    const urls = new Set([seen,base+'hqdefault.jpg',base+'mqdefault.jpg'].filter(Boolean))
    job = {key,source,at,video:true,urls}
  } else if (source === 'X') {
    const poster = xPostPreview(observed)
    if (!poster) return
    job = {key,source,at,video:poster.video,urls:[poster.url]}
  } else if (source === 'Instagram') {
    if (typeof observed !== 'string' || observed.length > 8192 || !URL.canParse(observed)) return
    const url = new URL(observed)
    if (url.protocol !== 'https:' || url.port || url.username || url.password ||
        !posterDomains().some(domain=>url.hostname.endsWith('.'+domain))) return
    job = {key,source,at,video:Boolean(item.video),urls:[url.href]}
  } else {
    const urls = new Set((Array.isArray(observed) ? observed.slice(0,3) : [observed]).map(tikTokCover).filter(Boolean))
    if (!urls.size || !item.video || tikTokPost(item.url)?.kind !== 'video') return
    job = {key,source,at,video:true,urls}
  }
  if (running) {
    // A matching component can yield a fresh URL while the first poster
    // is still downloading. Extend the same job instead of racing writes.
    if (job.pixels) running.pixels = job.pixels
    else for (const url of job.urls) if (running.urls.size < 3) running.urls.add(url)
    return
  }
  previewJobs.set(key,job)
  waitingPreviews.push(job)
  runPreviewJobs()
}
