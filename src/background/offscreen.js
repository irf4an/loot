// Parse only the Saved response. The downloaded document is never mounted.
function savedPayloadRows(page, source) {
  const rows = new Map()
  const connection = source === 'Threads'
    ? /^(?:(?:xdt_)?text_(?:post_)?app_)?(?:viewer_)?saved_(?:threads|posts|feed|media|items)(?:_connection)?$/i
    : /^(?:all_)?saved_(?:items|posts|stories)(?:_connection)?$/i

  function addRow(edge) {
    const item = edge?.node || edge
    if (!item) return
    if (source === 'Threads') {
      const thread = item.thread || item
      const post = thread.thread_items?.[0]?.post || thread.post || thread.media || thread
      const username = post.user?.username
      if (!/^[\w.]+$/.test(username || '') || !/^[\w-]+$/.test(post.code || '')) return
      const link = parsePost('https://www.threads.com/@' + username + '/post/' + post.code, source)
      if (!link) return
      const title = excerptText(post.caption?.text)
      const topic = post.text_post_app_info?.tag_header?.display_name
      const tags = title.match(/#[\p{L}\p{N}_]+/gu) || []
      if (typeof topic === 'string') tags.unshift(topic)
      // Only explicit save times count. taken_at is the publication date.
      const saved = edge.saved_time ?? edge.saved_at ?? item.saved_time ?? item.saved_at ??
        thread.saved_time ?? thread.saved_at ?? post.saved_time ?? post.saved_at
      const savedAt = saved != null ? parseSaveTime(String(saved),Date.now()) : undefined
      const row = {url:link.url, title, tags, savedAt}
      const media = post.carousel_media?.[0] || post
      const covers = threadsImageVariants(media)
      if (media.media_type === 2 || media.video_versions?.length || media.video_duration > 0) {
        row.video = rememberPosters({},covers)
        if (Number.isFinite(media.video_duration) && media.video_duration > 0) row.video.seconds = Math.ceil(media.video_duration)
      } else if (covers.length || media.media_type === 1) {
        row.hasImage = true
        rememberImage(row,covers)
        if (Array.isArray(post.carousel_media)) {
          const extras = post.carousel_media.slice(1).filter(isThreadsPhoto).slice(0,photoLimit()-1)
          if (extras.length) row.extraPhotos = extras.map(part=>rememberImage({},threadsImageVariants(part)))
        }
      }
      rows.set(link.key,row)
    } else {
      const story = item.target || item.story || item
      const link = parsePost(story.permalink_url || story.url || item.url, source)
      if (!link) return
      const title = excerptText(story.message?.text || item.title?.text)
      const author = cleanFacebookName(story.actors?.[0]?.name)
      const savedAt = item.saved_time ? parseSaveTime(String(item.saved_time),Date.now()) : undefined
      const row = {url:link.url, title, author, savedAt}
      const first = story.attachments?.[0]
      const children = first?.subattachments?.nodes || first?.subattachments
      const attachments = Array.isArray(children) && children.length ? children : story.attachments
      const media = attachments?.[0]?.media || story
      if (isFacebookVideo(link) || media.__typename === 'Video') {
        row.video = rememberPosters({},[media.preferred_thumbnail?.image?.uri,media.thumbnailImage?.uri,
          media.image?.uri,item.image?.uri].filter(Boolean))
      } else if (media.__typename === 'Photo' || media.__typename === 'Image') {
        row.hasImage = true
        rememberImage(row,[media.image?.uri,media.photo_image?.uri,media.viewer_image?.uri].filter(Boolean))
        if (Array.isArray(attachments)) {
          const extras = attachments.slice(1).map(part=>part?.media)
            .filter(media=>['Photo','Image'].includes(media?.__typename)).slice(0,photoLimit()-1)
          if (extras.length) row.extraPhotos = extras.map(media=>rememberImage({},
            [media.image?.uri,media.photo_image?.uri,media.viewer_image?.uri].filter(Boolean)))
        }
      }
      rows.set(link.key,row)
    }
  }

  // Only accept entries directly owned by a named Saved list. A response
  // may also include suggestions, navigation links and quoted posts.
  for (const script of page.querySelectorAll('script[type="application/json"]')) {
    const raw = script.textContent
    if (!/saved_/i.test(raw)) continue
    const pending = []
    try { pending.push(JSON.parse(raw)) } catch { continue }
    while (pending.length && rows.size < savedLimit) {
      const value = pending.pop()
      if (!value || typeof value !== 'object') continue
      for (const [field, child] of Object.entries(value)) {
        if (!child || typeof child !== 'object') continue
        if (!connection.test(field)) {
          pending.push(child)
          continue
        }
        const entries = child.edges || child.items || (source === 'Threads' && child.threads) || child
        if (!Array.isArray(entries)) continue
        for (const entry of entries.slice(0,savedLimit)) {
          addRow(entry)
          if (rows.size >= savedLimit) break
        }
        if (rows.size) return [...rows.values()]
      }
    }
  }
  return []
}

async function readSavedResponse(url, source, blocked, previewBoundary, readText) {
  const isSaved = source === 'Threads' ? isThreadsSaved : isFacebookSaved
  if (!isSaved(url)) return {needsPage:true}
  const response = await fetch(url, {
    credentials:'include', cache:'no-store', signal:AbortSignal.timeout(20000)
  })
  const login = {needsPage:true,error:'Login ke ' + source + ' di profil ini, lalu cek lagi.'}
  if (identify(response.url) === source &&
      /^\/(?:accounts\/)?(?:login|checkpoint|two_step_verification)(?:[/.]|$)/.test(new URL(response.url).pathname)) return login
  if (!response.ok || !isSaved(response.url)) return {needsPage:true}
  const page = new DOMParser().parseFromString(await response.text(),'text/html')
  if (page.querySelector('input[type="password"]')) return login
  const base = page.createElement('base')
  base.href = response.url
  page.head.prepend(base)
  const threads = source === 'Threads'
  const root = threads ? threadsSavedRoot(page) : page.querySelector('main,[role="main"]')
  const cards = root && (threads ? threadsSavedItems(root) : facebookSavedItems(root))
  let items = savedPayloadRows(page,source)
  if (cards?.size) {
    // A partially rendered page can omit the newest row or the checkpoint.
    // Prefer a complete superset, never concatenate unrelated columns.
    const payload = new Map(items.map(item=>[parsePost(item.url,source).key,item]))
    if (!threads || ![...cards.keys()].every(key=>payload.has(key))) {
      items = [...cards.values()]
    }
    items = items.map(item=>{
      const key = parsePost(item.url,source).key
      const card = cards.get(key)
      const data = payload.get(key)
      if (!card || !data) return item
      if (data.video) card.video = mergeSavedVideo(card.video,data.video)
      else mergeSavedImage(card,data)
      if (!threads) return card
      card.title ||= data.title
      card.tags = [...new Set([...card.tags,...data.tags])]
      card.savedAt ??= data.savedAt
      return card
    })
  }
  if (threads && !items.length && root && threadsSavedEmpty(root)) return {items:[],empty:true}
  if (!items.length) return {needsPage:true}
  // Keep the full list for matching, but skip repeat downloads for older saves.
  const boundary = previewBoundary ? items.findIndex(item=>parsePost(item.url,source)?.key === previewBoundary) : -1
  await completeSavedPreviews(boundary < 0 ? items : items.slice(0,boundary),blocked,readText)
  return {items}
}

// Only visit permalinks selected by the worker from existing cards.
// A profile picture, recommendation or quoted post is not a video cover.
function sourcePosters(page,source,key,photo) {
  const matches = url=>parsePost(url,source)?.key === key
  const canonical = page.querySelector('meta[property="og:url"]')?.content ||
    page.querySelector('link[rel="canonical"]')?.href
  if (canonical && !matches(canonical)) return []
  const candidates = []
  if (!photo && (canonical || page.querySelector('meta[property="og:type"][content^="video"]'))) {
    for (const tag of page.querySelectorAll('meta[property="og:image"],meta[name="twitter:image"],link[rel="image_src"]')) {
      candidates.push(tag.content || tag.href)
    }
  }
  if (photo) {
    for (const anchor of page.querySelectorAll('a[href]')) {
      if (!matches(anchor.href)) continue
      const card = anchor.closest('article,[role="article"],[data-pressable-container]')
      if (card && ownsMedia(card,anchor) && !postPlayer(card)) candidates.push(...photoSources(postImage(card,anchor.href)))
    }
    if (source === 'Threads') return [...candidates,...threadsPhotoSources(page,key)]
      .filter(src=>typeof src === 'string' && src.startsWith('https://'))
  }
  const players = photo ? [] : [...page.querySelectorAll('video')].filter(node=>!node.closest('aside,blockquote,[hidden],[data-comment-id]'))
  for (const player of players) {
    const card = player.closest('article,[role="article"],[data-pressable-container]') || page.body
    const links = [...card.querySelectorAll('a[href]')].filter(a=>ownsMedia(card,a) && parsePost(a.href,source))
    if (!links.some(a=>matches(a.href)) && !(canonical && players.length === 1 && !links.length)) continue
    candidates.push(...posterSources(player,videoCover(card,player)))
  }
  for (const script of page.querySelectorAll('script[type="application/json"]')) {
    const id = key.slice(3)
    if (!script.textContent.includes(id)) continue
    const pending = []
    try { pending.push(JSON.parse(script.textContent)) } catch { continue }
    while (pending.length) {
      const value = pending.pop()
      if (!value || typeof value !== 'object') continue
      if (source === 'Threads' && value.code === id) {
        const media = value.carousel_media?.[0] || value
        candidates.push(media.image_versions2?.candidates?.[0]?.url,media.thumbnail_url)
      } else if (source === 'Facebook' && (matches(value.permalink_url) ||
          (value.__typename === 'Video' && String(value.id) === id))) {
        const media = value.attachments?.[0]?.media || value
        candidates.push(media.preferred_thumbnail?.image?.uri,media.thumbnailImage?.uri,
          media.thumbnail_image?.uri,media.first_frame_thumbnail,media.image?.uri)
      }
      for (const child of Object.values(value)) if (child && typeof child === 'object') pending.push(child)
    }
  }
  return candidates.filter(src=>typeof src === 'string' && src.startsWith('https://'))
}

async function repairPosters(source,targets,items,blocked,readText) {
  const ready = new Map(items.map(item=>[parsePost(item.url,source)?.key,item]))
  const queue = targets.slice(0,6)
  const results = []
  const deadline = Date.now()+9000
  async function next() {
    while (queue.length && Date.now()<deadline) {
      const {key,url,photo,discover} = queue.shift()
      const link = parsePost(url,source)
      if (!link || link.key !== key) continue
      if (discover && ready.get(key)?.video) continue
      let hasImage = ready.get(key)?.hasImage
      let thumbnail = photo ? ready.get(key)?.image : ready.get(key)?.video?.thumbnail
      const pixels = {}
      if (photo && ready.get(key)?.ocrInput) pixels.ocrInput = ready.get(key).ocrInput
      if (photo && ready.get(key)?.extraPhotos) pixels.extraPhotos = ready.get(key).extraPhotos
      if (!thumbnail) {
        try {
          const response = await fetch(link.url,{credentials:'include',referrerPolicy:'no-referrer',
            signal:AbortSignal.timeout(Math.max(1,Math.min(4000,deadline-Date.now())))})
          if (response.ok && parsePost(response.url,source)?.key === key) {
            const page = new DOMParser().parseFromString(await response.text(),'text/html')
            const base = page.createElement('base')
            base.href = response.url
            page.head.prepend(base)
            if (!page.querySelector('input[type="password"]')) {
              const sources = sourcePosters(page,source,key,photo)
              if (photo && sources.length) hasImage = true
              thumbnail = await firstPoster(sources,deadline,blocked,photo,readText && photo && pixels)
            }
          }
        } catch { /* An unavailable post must not interrupt the Saved import. */ }
      }
      if (!discover || thumbnail || hasImage) results.push({key,thumbnail,hasImage,...pixels})
    }
  }
  await Promise.all([next(),next()])
  return results
}

async function readAndRepair(message) {
  const {source,url,previews,readText=true} = message
  const blocked = new Set()
  const result = await readSavedResponse(url,source,blocked,message.previewBoundary,readText).catch(()=>({needsPage:true}))
  if (previews?.length && !result.error && identify(url) === source) {
    result.previews = await repairPosters(source,previews,result.items || [],blocked,readText)
  }
  if (blocked.size) result.blocked = [...blocked]
  return result
}

let powerMonitor
async function checkPower() {
  if (!powerMonitor) {
    powerMonitor = await navigator.getBattery()
    powerMonitor.addEventListener('chargingchange',()=>{
      if (powerMonitor.charging) chrome.runtime.sendMessage({action:'powerChanged'}).catch(()=>{})
    })
  }
  // Release the OCR model while keeping the lightweight charger listener.
  if (!powerMonitor.charging) stopImageReader()
  return {charging:powerMonitor.charging}
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || sender.tab) return
  if (message.action === 'checkPower') {
    checkPower().then(reply,()=>reply({}))
    return true
  }
  if (message.action === 'readImageText') {
    readImageText(message.image,message.visionOnly,message.objects).then(reply,()=>reply({error:true}))
    return true
  }
  if (message.action === 'cancelImageText') {
    stopImageReader()
    reply({})
    return
  }
  if (message.action !== 'readSavedResponse') return
  readAndRepair(message).then(reply, () => reply({needsPage:true}))
  return true
})
