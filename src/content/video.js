// A photo viewer often wraps the actual photo in a button. Exclude profile
// links, icons and nested posts, not the button around a large attachment.
function threadsImageLink(href) {
  if (identify(href) !== 'Threads') return
  const url = new URL(href)
  url.pathname = url.pathname.replace(/\/media(?:\/\d+)?\/?$/, '')
  return parsePost(url.href,'Threads')
}

function ownsThreadsImage(card,image,key) {
  // Threads uses the same pressable wrapper for a photo viewer and a quoted post.
  for (let node = image; node && node !== card; node = node.parentElement) {
    if (node.matches('article,[role="article"],blockquote,[hidden],[inert],[role="menu"],[data-comment-id]')) return false
    // Carousel slides can be numbered like feed entries. Require a viewer
    // for a numbered slide and reject nested post headers and foreign links.
    if (!node.matches('[data-pressable-container],[aria-posinset]')) continue
    if (node.hasAttribute('aria-posinset')) {
      const viewer = image.closest('button,[role="button"],a[href*="/media"]')
      if (!viewer || !(node.contains(viewer) || (viewer.contains(node) && card.contains(viewer)))) return false
    }
    if (node.querySelector('time,header,[data-topic],article,[role="article"]')) return false
    for (const anchor of node.querySelectorAll('a[href]')) {
      if (threadsImageLink(anchor.href)?.key !== key) return false
    }
  }
  return true
}

function postImage(card,postUrl) {
  const thread = parsePost(postUrl,'Threads')
  const photos = []
  const used = new Set()
  const selector = thread ? 'img,[style*="background-image"]' :
    'img,[role="img"][style*="background-image"],a[href*="/photo"][style*="background-image"]'
  for (const image of card.querySelectorAll(selector)) {
    if (image.closest('header,nav,aside,[role="heading"],[data-avatar]') || (!thread && image.closest('[inert]'))) continue
    if (thread ? !ownsThreadsImage(card,image,thread.key) : !ownsMedia(card,image)) continue
    const alt = image.alt || image.getAttribute('aria-label') || ''
    if (/profile (?:photo|picture)|foto profil|^avatar$|^emoji$/i.test(alt)) continue
    const anchor = image.closest('a[href]')
    const link = anchor && (thread ? threadsImageLink(anchor.href) : parsePost(anchor.href,identify(anchor.href)))
    if (anchor && (!link || isFacebookVideo(link) || (thread && link.key !== thread.key))) continue
    const sources = posterSources(null,image)
    const sets = [image.getAttribute('data-srcset'),image.srcset]
    for (const source of image.closest('picture')?.querySelectorAll('source[srcset]') || []) sets.push(source.srcset)
    for (const set of sets.filter(Boolean)) sources.push(...set.split(',').map(part=>part.trim().split(/\s+/)[0]))
    const lazy = sets.some(Boolean) || image.hasAttribute('data-src')
    const rect = image.getBoundingClientRect()
    const width = rect.width || Number(image.getAttribute('width')) || (!lazy && image.naturalWidth)
    const height = rect.height || Number(image.getAttribute('height')) || (!lazy && image.naturalHeight)
    if ((width && width < 110) || (height && height < 80)) continue
    const wrapper = thread && image.closest('[data-pressable-container]')
    const viewer = image.closest('[role="button"],button') || (wrapper && wrapper !== card && card.contains(wrapper))
    if (!width && !height && !link && !viewer && !alt && !lazy) continue
    if (!sources.length && !image.naturalWidth) continue
    const item = {hasImage:true}
    if (image.complete && image.naturalWidth >= 110 && image.naturalHeight >= 80) {
      const thumbnail = videoThumbnail(image)
      if (thumbnail) {
        item.image = thumbnail
        photoFrames.set(item,{image,src:image.currentSrc || image.src})
      }
    }
    const id = item.image || sources[0]
    if (!id || used.has(id)) continue
    used.add(id)
    photos.push(rememberImage(item,sources))
    if (photos.length === photoLimit()) break
  }
  const [cover,...extras] = photos
  if (extras.length) cover.extraPhotos = extras
  return cover || {}
}

function threadsImageVariants(media) {
  const sources = media?.image_versions2?.candidates
  if (!Array.isArray(sources)) return []
  return sources.filter(photo=>typeof photo?.url === 'string')
    .sort((a,b)=>Math.abs(a.width-512)-Math.abs(b.width-512))
    .slice(0,5).map(photo=>photo.url)
}

function isThreadsPhoto(media) {
  return media && media.media_type !== 2 && !media.video_versions?.length && !(media.video_duration>0)
}

// Only examine photo candidates on the exact post in the page's embedded
// data. Profile pictures and generic social share cards are not attachments.
function threadsPhotoSources(page,key) {
  const code = key.slice(3)
  const urls = new Set()
  for (const script of page.querySelectorAll('script[type="application/json"]')) {
    const raw = script.textContent
    if (!raw.includes(code) || !raw.includes('image_versions2')) continue
    const pending = []
    try { pending.push(JSON.parse(raw)) } catch { continue }
    while (pending.length) {
      const entry = pending.pop()
      if (!entry || typeof entry !== 'object') continue
      if (entry.code === code) {
        const media = entry.carousel_media?.[0] || entry
        if (media.media_type === 2 || media.video_versions?.length || media.video_duration > 0) continue
        const candidates = media.image_versions2?.candidates
        if (Array.isArray(candidates)) {
          for (const candidate of candidates) {
            if (typeof candidate?.url === 'string' && candidate.url.startsWith('https://')) urls.add(candidate.url)
            if (urls.size === 5) return [...urls]
          }
        }
      }
      for (const child of Object.values(entry)) if (child && typeof child === 'object') pending.push(child)
    }
  }
  return [...urls]
}

// During scans the same DOM card can be inspected many times. Only encode
// a larger copy once the photo has been selected for an actual response.
const photoFrames = new WeakMap()
function preparePhotoText(item,frame) {
  if (!frame || !item || typeof item !== 'object' || item.video) return
  const width = frame.naturalWidth || frame.width
  const height = frame.naturalHeight || frame.height
  if (Math.max(width,height) <= 512) return
  try {
    const canvas = document.createElement('canvas')
    for (const size of [1600,1024]) {
      const scale = Math.min(1,size / Math.max(width,height))
      canvas.width = Math.max(1,Math.round(width*scale))
      canvas.height = Math.max(1,Math.round(height*scale))
      canvas.getContext('2d').drawImage(frame,0,0,canvas.width,canvas.height)
      const input = canvas.toDataURL('image/webp',size===1600 ? 0.88 : 0.76)
      if (input.length <= 320000 && input !== item.image) {
        item.ocrInput = input
        break
      }
    }
  } catch { /* A readable thumbnail can still be used. */ }
}

function prepareLivePhoto(item) {
  const frame = photoFrames.get(item)
  if (!frame || !item.image || !frame.image.complete) return
  if (frame.src === (frame.image.currentSrc || frame.image.src)) preparePhotoText(item,frame.image)
}

function photoSources(item) {
  return savedPosters.get(item) || []
}

function rememberImage(item,sources) {
  if (!item.image && sources.length) {
    item.hasImage = true
    savedPosters.set(item,[...new Set(sources)].slice(0,5))
  }
  return item
}

function mergeSavedImage(item,other) {
  if (item.video || !other?.hasImage) return
  item.hasImage = true
  if (!item.image && other.image) {
    item.image = other.image
    if (photoFrames.has(other)) photoFrames.set(item,photoFrames.get(other))
  }
  rememberImage(item,[...photoSources(item),...photoSources(other)])
  if (other.extraPhotos?.length > (item.extraPhotos?.length || 0)) item.extraPhotos = other.extraPhotos
}

async function photoTextEnabled() {
  try {
    const storage = globalThis.chrome?.storage?.local
    if (!storage) return true
    const prefs = await storage.get([ocrKey,offlinePrefsKey])
    return prefs[ocrKey] !== false || prefs[offlinePrefsKey]?.photos === true
  } catch { return false }
}

function compactPhotos(item) {
  if (!item.extraPhotos) return
  const photos = new Map()
  for (const part of imageParts(item)) {
    if (!part.image || photos.has(part.image)) continue
    photos.set(part.image,{image:part.image,...(part.ocrInput && {ocrInput:part.ocrInput})})
  }
  const [first,...extras] = photos.values()
  delete item.extraPhotos
  if (first) Object.assign(item,first)
  if (extras.length) item.extraPhotos = extras
}

async function finishPhoto(item) {
  if (!item?.hasImage) return item
  await completeSavedPreviews([item],undefined,undefined,1800)
  return item
}

// Build a small local preview from the player on the selected post.
function videoThumbnail(frame) {
  const width = frame.videoWidth || frame.naturalWidth || frame.width
  const height = frame.videoHeight || frame.naturalHeight || frame.height
  if (!width || !height) return
  const canvas = document.createElement('canvas')
  try {
    const context = canvas.getContext('2d')
    // Prefer a crisp preview, then shrink busy images to fit the same limit.
    for (const size of [512, 352, 256]) {
      const scale = Math.min(1, size / Math.max(width, height))
      canvas.width = Math.max(1, Math.round(width * scale))
      canvas.height = Math.max(1, Math.round(height * scale))
      context.drawImage(frame, 0, 0, canvas.width, canvas.height)
      for (const quality of [0.78, 0.52]) {
        const image = canvas.toDataURL('image/webp', quality)
        if (isThumbnail(image)) return image
      }
    }
  } catch {
    // A cross-origin or protected player may not allow exporting pixels.
  }
}

// Never use media belonging to a reply, quote, or another feed card.
function ownsMedia(card,node) {
  const owner = node.closest('article,[role="article"],[data-pressable-container],[data-pagelet^="FeedUnit"]')
  return (!owner || owner === card || !card.contains(owner)) &&
    !node.closest('blockquote,[hidden],[role="menu"],[data-comment-id],[data-ad-preview="message"],[data-ad-comet-preview="message"]')
}

function postPlayer(card) {
  return [...card.querySelectorAll('video')].find(node=>ownsMedia(card,node))
}

function videoCover(card,player) {
  for (const node of card.querySelectorAll('img,[style*="background-image"]')) {
    if (!ownsMedia(card,node)) continue
    const anchor = node.closest('a[href]')
    if (anchor && isFacebookVideo(parsePost(anchor.href,'Facebook'))) return node
    if (anchor && !parsePost(anchor.href,identify(anchor.href))) continue
    const wrapper = node.closest('[data-video-id],[data-video-url]') ||
      (player && node.parentElement === player.parentElement && node.naturalWidth >= 160) ||
      (player && [player.parentElement,player.parentElement?.parentElement]
        .find(parent=>parent && parent !== card && card.contains(parent) && parent.contains(node)))
    if (!wrapper) continue
    if (node.matches('img') && node.naturalWidth && (node.naturalWidth < 128 || node.naturalHeight < 72)) continue
    return node
  }
}

function posterSources(player,cover) {
  const background = cover?.style?.backgroundImage?.match(/^url\(["']?(.+?)["']?\)$/)?.[1]
  return [player?.poster,player?.getAttribute?.('data-poster'),cover?.currentSrc,cover?.src,
    cover?.getAttribute?.('data-src'),background].filter(Boolean)
}

async function loadVideoPoster(src,timeout,blocked,photo=false,ocrTarget) {
  if (typeof src !== 'string' || !URL.canParse(src)) return
  const url = new URL(src)
  const cdn = url.protocol === 'https:' && !url.port && !url.username && !url.password &&
    posterDomains().find(domain=>url.hostname === domain || url.hostname.endsWith('.'+domain))
  const local = url.protocol === 'https:' && url.origin === location.origin
  if (!cdn && !local && !/^data:image\/(?:jpeg|webp|png);base64,/i.test(src)) return
  let response
  try {
    response = await fetch(src,{credentials:'omit',mode:'cors',referrerPolicy:'no-referrer',
      redirect:'error',signal:AbortSignal.timeout(timeout)})
    const limit = 5 * 1024 * 1024
    if (!response.ok || Number(response.headers?.get('content-length')) > limit) return
    const blob = await response.blob()
    if (blob.size > limit || !/^image\/(jpeg|png|webp|avif)$/i.test(blob.type)) return
    const frame = await createImageBitmap(blob)
    try {
      if (photo && (frame.width < 110 || frame.height < 80)) return
      const thumbnail = videoThumbnail(frame)
      if (thumbnail && ocrTarget) preparePhotoText(ocrTarget,frame)
      return thumbnail
    } finally { frame.close() }
  } catch (error) {
    if (cdn && !response && error.name === 'TypeError') blocked?.add(cdn)
    // Expired covers, CORS or network errors must never prevent a save.
  }
}

async function firstPoster(sources,deadline,blocked,photo=false,ocrTarget) {
  for (const src of new Set(sources)) {
    const remaining = deadline - Date.now()
    if (remaining <= 0) break
    const image = await loadVideoPoster(src,Math.min(1400,remaining),blocked,photo,ocrTarget)
    if (image) return image
  }
}

function localVideo(player,cover) {
  const video = {}
  if (player && Number.isFinite(player.duration) && player.duration > 0) video.seconds = Math.ceil(player.duration)
  let image = player?.readyState >= 2 && videoThumbnail(player)
  if (!image && cover?.complete) image = videoThumbnail(cover)
  if (image) video.thumbnail = image
  return video
}

async function videoPreview(player, cover) {
  const video = localVideo(player,cover)
  if (video.thumbnail) return video
  const image = await firstPoster(posterSources(player,cover),Date.now()+1800)
  if (image) return {...video,thumbnail:image}
  if (player && player.readyState < 2 && player.networkState === 2) {
    await new Promise(resolve => {
      const timer = setTimeout(done, 650)
      function done() {
        clearTimeout(timer)
        player.removeEventListener('loadeddata', done)
        resolve()
      }
      player.addEventListener('loadeddata', done)
    })
  }
  return {...video,...localVideo(player,cover)}
}

// Keep temporary CDN URLs out of sync messages and the local collection.
// Collect candidates during scans and only fetch after the list settles.
const savedPosters = new WeakMap()
function rememberPosters(video,sources) {
  if (!video.thumbnail && sources.length) savedPosters.set(video,[...new Set(sources)].slice(0,5))
  return video
}

function mergeSavedVideo(latest,previous) {
  if (!latest || !previous) return latest || previous
  const sources = [...(savedPosters.get(latest) || []),...(savedPosters.get(previous) || [])]
  return rememberPosters({...previous,...latest},sources)
}

function savedVideo(card,player,previous) {
  const cover = videoCover(card,player)
  const video = rememberPosters(localVideo(player,cover),posterSources(player,cover))
  return mergeSavedVideo(video,previous)
}

async function completeSavedPreviews(items,blocked,readText,budget=3500) {
  readText ??= await photoTextEnabled()
  // Covers get priority so one carousel cannot consume the whole scan budget.
  const parts = items.concat(items.flatMap(item=>item.video ? [] : item.extraPhotos || []))
  if (readText) for (const part of parts) prepareLivePhoto(part)
  const pending = parts.filter(item=>!item.video?.thumbnail && !item.image && savedPosters.has(item.video || item))
  const deadline = Date.now()+budget
  async function next() {
    while (pending.length && Date.now()<deadline) {
      const item = pending.shift()
      const image = await firstPoster(savedPosters.get(item.video || item),deadline,blocked,!item.video,
        readText && !item.video && item)
      if (image && item.video) item.video.thumbnail = image
      else if (image) item.image = image
    }
  }
  await Promise.all(Array.from({length:Math.min(4,pending.length)},next))
  for (const item of items) compactPhotos(item)
  return items
}
