// Shared by the popup, content script and service worker.
// A native capture content script loads only its own site's link reader.
const linkPlatforms = new Map([
  ['YouTube',   {prefix:'yt:',read:globalThis.readYouTube,action:'Tonton Nanti'}],
  ['Instagram', {prefix:'ig:',read:globalThis.readInstagram,action:'Simpan'}],
  ['X',         {prefix:'x:',read:globalThis.readXPost,action:'Bookmark'}],
  ['TikTok',    {prefix:'tt:',read:globalThis.readTikTok,action:'Favorit'}]
].filter(([,platform])=>typeof platform.read === 'function'))

function nativeSaveHint(source) {
  return 'Klik ' + linkPlatforms.get(source).action + ' di ' + source + ' lewat browser ini untuk menyimpan ke Loot.'
}

function readPlatformLink(href) {
  for (const {read} of linkPlatforms.values()) {
    const post = read(href)
    if (post) return post
  }
}

// Feeds and menus often live at an address that isn't itself a permalink.
// Never infer a message sender's site from the post URL in its payload.
function nativePlatform(href) {
  if (typeof href !== 'string' || !URL.canParse(href)) return
  const url = new URL(href)
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return
  const host = url.hostname.replace(/^(?:www|m)\./,'')
  if (host === 'instagram.com') return 'Instagram'
  if (host === 'youtube.com') return 'YouTube'
  if (host === 'tiktok.com') return 'TikTok'
  if (/^(?:(?:www|m|mobile)\.)?(?:x|twitter)\.com$/.test(url.hostname)) return 'X'
}

function identify(href) {
  if (!URL.canParse(href)) return
  const url = new URL(href)
  if (url.protocol !== 'https:') return
  if (/^(www\.|m\.|web\.)?facebook\.com$/.test(url.hostname)) return 'Facebook'
  if (/^(www\.)?threads\.(com|net)$/.test(url.hostname)) return 'Threads'
  return readPlatformLink(href)?.source
}

function webTarget(href) {
  const page = parsePost(href,'Web')
  if (!page) return
  const source = identify(href)
  const post = parsePost(href,source)
  return post ? {...post,source} : {...page,source:'Web'}
}

const facebookSyncKey = 'loot:facebookSync'
const threadsSyncKey = 'loot:threadsSync'
const batteryKey = 'loot:batterySaver'
const ocrKey = 'loot:ocrEnabled'
const offlinePrefsKey = 'loot:offlinePosts'
const visionKey = 'loot:visionEnabled'
const scanStatusKey = 'loot:photoScan'
function photoLimit() { return 5 }
const threadsTopKey = 'loot:threadsTop'
const syncKeys = [facebookSyncKey, threadsSyncKey]
// Separate from the file import and optional OAuth settings on each site.
function phoneKey(source) { return 'loot:phone:' + source }
const phoneLists = new Map([
  ['Instagram','Tersimpan → Semua postingan'],
  ['TikTok','Profil → Favorit'],
  ['YouTube','Tonton Nanti'],
  ['X','Markah']
])
// Zero keeps startup sync only. Disabled platforms also skip startup.
const syncIntervals = [0,15,30,60]
function syncMinutes(prefs) {
  return syncIntervals.includes(prefs.intervalMinutes) ? prefs.intervalMinutes : 15
}
function posterDomains() { return ['fbcdn.net','cdninstagram.com'] }
const trashLifetime = 30 * 86400000

function inTrash(key, record, now = Date.now()) {
  return record?.removed && record.removedAt + trashLifetime > now && isLootItem(key, record.trash)
}

function isLootItem(key, item) {
  if (typeof key !== 'string' || key.startsWith('loot:')) return false
  if (['Facebook','Threads','Web','Lokal'].includes(item?.source)) return true
  const platform = linkPlatforms.get(item?.source)
  return Boolean(platform && key.startsWith(platform.prefix))
}
function isThreadsSaved(href) {
  return identify(href) === 'Threads' && ['/saved','/saved/'].includes(new URL(href).pathname)
}
const savedLimit = 50

function isFacebookSaved(href) {
  return identify(href) === 'Facebook' && /^\/saved\/?$/.test(new URL(href).pathname)
}

const fastThreadsPost = /^https:\/\/(?:www\.)?threads\.(?:com|net)(\/@[\w.]+\/post\/([\w-]+))\/?$/
const fastFacebookPost = /^https:\/\/(?:(?:www|m|web)\.)?facebook\.com(\/(?:groups\/[\w.-]+\/(?:posts|permalink)|[\w.-]+\/posts|posts)\/([\w-]+))\/?$/

function parsePost(href, source) {
  if (typeof href === 'string') {
    if (source === 'Threads') {
      const match = fastThreadsPost.exec(href)
      if (match) return { key: 'th:' + match[2], url: 'https://www.threads.com' + match[1], kind: 'post' }
    } else if (source === 'Facebook') {
      const match = fastFacebookPost.exec(href)
      if (match && !match[1].includes('/.')) {
        return { key: 'fb:' + match[2], url: 'https://www.facebook.com' + match[1], kind: 'post', parentKey: undefined }
      }
    }
  }
  if (source === 'Web') {
    if (typeof href !== 'string' || !URL.canParse(href)) return
    const url = new URL(href)
    if (!['http:','https:'].includes(url.protocol) || url.username || url.password) return
    return {key:'web:' + url.href, url:url.href, kind:'page'}
  }
  if (source !== 'Facebook' && source !== 'Threads') return linkPlatforms.get(source)?.read(href) || undefined
  if (identify(href) !== source) return
  const url = new URL(href)
  const path = url.pathname.replace(/\/+$/, '')
  const param = key => {
    const value = url.searchParams.get(key)
    return value && /^[\w-]+$/.test(value) ? value : null
  }

  if (source === 'Threads') {
    const match = path.match(/^\/@[\w.]+\/post\/([\w-]+)$/)
    if (match) return { key: 'th:' + match[1], url: 'https://www.threads.com' + path, kind: 'post' }
    return
  }

  let suffix = path
  let kind = 'post'
  let key = path.match(/^\/(?:groups\/[\w.-]+\/(?:posts|permalink)|[\w.-]+\/posts|posts)\/([\w-]+)$/)?.[1]
  let parentKey
  const groupPost = param('multi_permalinks') || param('post_id') || param('story_fbid')
  if (/^\/groups\/[\w.-]+$/.test(path) && groupPost) {
    key = groupPost
    suffix += '/posts/' + key
  } else if ((path === '' || path === '/profile.php') && param('story_fbid') && /^\d+$/.test(param('id'))) {
    key = param('story_fbid')
    suffix = '/permalink.php?story_fbid=' + key + '&id=' + param('id')
  } else if (/^\/(story|permalink)\.php$/.test(path) && param('story_fbid')) {
    key = param('story_fbid')
    suffix += '?story_fbid=' + key
    if (param('id')) suffix += '&id=' + param('id')
  } else if (/^\/share\/[prv]\/[\w-]+$/.test(path)) {
    kind = 'share'
    key = path.split('/').pop()
  } else if (!key) {
    kind = 'media'
    key = path.match(/^\/(?:reels?|(?:(?:groups\/)?[\w.-]+\/)?videos(?:\/[^/]+)?|[\w.-]+\/photos(?:\/[^/]+)?)\/([\w-]+)$/)?.[1]
    if (/^\/(?:watch(?:\/live)?|video\.php)$/.test(path) && param('v')) {
      key = param('v')
      suffix = '/watch/?v=' + key
    } else if (/^\/watch\/\d+$/.test(path)) {
      key = path.split('/').pop()
      suffix = '/watch/?v=' + key
    } else if (/^\/photo(\.php)?$/.test(path) && param('fbid')) {
      key = param('fbid')
      suffix += '?fbid=' + key
    }
    // A post-specific set connects gallery images. Album IDs (set=a.*) do not.
    const set = url.searchParams.get('set')?.match(/^(?:pcb|gm)\.(\d+)$/)
    if (set) {
      parentKey = 'fb:' + set[1]
      suffix += (suffix.includes('?') ? '&' : '?') + 'set=' + set[0]
    }
  }
  if (key) return { key: 'fb:' + key, url: 'https://www.facebook.com' + suffix, kind, parentKey }
}

function threadsAuthor(url, link) {
  const post = link !== undefined ? link : parsePost(url, 'Threads')
  return post ? post.url.slice(24, post.url.indexOf('/post/')) : ''
}

function threadsExcerpt(text) {
  return excerptText(text).replace(/^\d+\s*(?:jam|menit|detik|hari|hours?|minutes?|days?|h|m|s|d|j)(?: yang lalu| lalu| ago)?(?:\s+|$)/i, '')
}

function isFacebookVideo(link) {
  return link?.kind === 'media' && /\/(?:watch|videos|reels?)\//.test(link.url) ||
    link?.kind === 'share' && /\/share\/[rv]\//.test(link.url)
}

// On Saved, the author link can read "Ada's post" instead of the caption.
function facebookSourceAuthor(text) {
  const label = cleanFacebookText(text)
  const match = label.match(/^(.{1,100})[’']s (?:post|reel|video)$/i) ||
    label.match(/^(?:postingan|kiriman) (?:oleh )?(.{1,100})$/i)
  return match ? cleanFacebookName(match[1]) : ''
}

function isMediaRef(value) {
  return typeof value==='string' && /^loot-img:\d{1,6}:\d{1,6}:[a-f0-9]{64}$/.test(value)
}

function storedPreview(value) {
  return isThumbnail(value) || (isMediaRef(value) && Number(value.split(':')[1])<=24000)
}

function hasPostImage(item) {
  return !item.video && (item.hasImage === true || storedPreview(item.image))
}

function needsPreview(item,link) {
  return needsVideoPreview(item,link) || (hasPostImage(item) && !storedPreview(item.image))
}

function needsVideoPreview(item,link) {
  return Boolean((item.video || isFacebookVideo(link)) && !storedPreview(item.video?.thumbnail) && !storedPreview(item.image))
}

function missingNativeCaption(item) {
  if (!item.title || item.title === excerptText(item.url) ||
      (item.key && /^https:\/\//.test(item.title) && parsePost(item.title,item.source)?.key === item.key)) return true
  return item.source === 'Instagram' && (Boolean(instagramByline(item.title,item.author)) ||
    instagramMediaCredit(item.title)?.caption === '')
}

function sourceAction(item,link) {
  if (item.source==='Web' && link?.key===item.key && Number.isSafeInteger(item.positionSeconds)) return 'openTimedWeb'
  if (link && item.source === 'TikTok' && tikTokPost(item.url)?.kind === 'video' &&
      (missingNativeCaption(item) || (!storedPreview(item.image) && !storedPreview(item.video?.thumbnail)))) return 'openNativePost'
  if (link && item.source === 'X' &&
      !storedPreview(item.image) && !storedPreview(item.video?.thumbnail)) return 'openNativePost'
  if (link && (item.source === 'Instagram' || item.source === 'X') &&
      (missingNativeCaption(item) || !item.author)) return 'openNativePost'
  if (!link || (item.source !== 'Facebook' && item.source !== 'Threads')) return
  if (item.source === 'Facebook') {
    if (link.kind === 'media') return 'openMedia'
    if (link.kind === 'post' && (!item.author || (facebookGroupId(link.url) && !item.group))) return 'openPost'
  }
  if (needsVideoPreview(item,link)) return 'openVideo'
  if (item.source === 'Threads' && !item.video && !storedPreview(item.image)) return 'openPhoto'
}

// Invoked in an isolated top frame on an explicit save or card open.
// With no offset, report the single visible player. On return, allow the
// player to mount after load but never start playback or seek through an ad.
async function readPlayback(expected,id,resume) {
  const until = Date.now() + 8000
  do {
    if (location.href!==expected || document.hidden) return
    const candidates = [...document.querySelectorAll('video')].filter(video=>{
      if (video.closest('[hidden],.ad-showing,.ad-interrupting') || video.srcObject) return false
      const owner = video.closest('ytd-watch-flexy[video-id],ytd-reel-video-renderer[video-id]')
      if (id && owner && owner.getAttribute('video-id')!==id) return false
      const rect = video.getBoundingClientRect()
      return rect.width>0 && rect.height>0 && (resume!=null ||
        rect.top<innerHeight && rect.bottom>0 && rect.left<innerWidth && rect.right>0)
    })
    if (candidates.length>1) return
    const video = candidates[0]
    if (video?.readyState>=1 && Number.isFinite(video.duration) && video.duration>0) {
      if (resume==null) return Math.floor(video.currentTime)
      if (resume<video.duration) video.currentTime = resume
      return
    }
    if (resume==null) return
    await new Promise(resolve=>setTimeout(resolve,300))
  } while (Date.now()<until)
}

// Keep the first thumbnail and its OCR in the original fields for old saves.
function imageParts(item) {
  return Array.isArray(item.extraPhotos) ? [item,...item.extraPhotos.slice(0,photoLimit()-1).filter(Boolean)] : [item]
}

function imageText(item) {
  return Array.isArray(item.extraPhotos) ? imageParts(item).map(part=>part.ocrText || '').join('\n\n') : (item.ocrText || '')
}

function imageLabels(item) {
  if (!Array.isArray(item.extraPhotos)) {
    const labels = item.visualLabels
    if (!labels?.length) return []
    return labels.length > 1 ? [...new Set(labels)] : labels
  }
  return [...new Set(imageParts(item).flatMap(part=>part.visualLabels || []))]
}

function isPhotoInput(input) {
  return typeof input === 'string' && input.length <= 320000 &&
    /^data:image\/(jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(input)
}

function validVisualLabels(labels) {
  return Array.isArray(labels) && labels.length <= 3 && labels.every(label=>
    typeof label === 'string' && label.length > 0 && label.length <= 80)
}

function imageOptions(records) {
  return {text:records[ocrKey]!==false,objects:records[visionKey]===true}
}

function needsImageAnalysis(part,{text,objects}) {
  return storedPreview(part.image) && ((text && typeof part.ocrText !== 'string') ||
    (objects && !Array.isArray(part.visualLabels)))
}

function isThumbnail(value) {
  return typeof value === 'string' && value.length <= 24000 &&
    /^data:image\/(?:jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)
}

function excerptText(text) {
  const line = String(text || '').replace(/\s+/g, ' ').trim()
  if (line.length <= 280) return line
  const end = line.lastIndexOf(' ', 279)
  return line.slice(0, end >= 220 ? end : 279).trimEnd() + '…'
}

const fbNameSuffixRe = /(?:\s*[·•|]\s*|\s+)(?:follow(?:ing)?|ikuti|mengikuti|join(?:ed)?|gabung|bergabung)$/i
const fbNameTailRe = /\s*[·•]\s*$/
const fbNameNoiseRe = /^(?:follow(?:ing)?|ikuti|mengikuti|join(?:ed)?|gabung|bergabung|public group|private group|grup publik|grup privat|facebook|postingan|post|saved|tersimpan)$/i
const fbInvisibleRe = /[\u200b-\u200f\ufeff]/g
const fbSpacesRe = /\s+/g
const fbBannerRe = /^(?:this (?:photo|video) is from a post|(?:foto|video) ini (?:berasal )?dari (?:sebuah )?(?:postingan|kiriman))\.?\s*/i
const fbViewPostRe = /^(?:view post|(?:lihat|buka) (?:postingan|kiriman))\b\s*/i
const fbScrambledRe = /(?:^|\s)(?:[a-z0-9]\s+){8,}[a-z0-9].*$/i
const fbCommentsRe = /\s*[·•]?\s*(?:comments?\s+no comments yet|komentar\s+belum ada komentar|no comments yet|belum ada komentar)\b.*$/i
const fbSeeMoreRe = /(?:\s*\.{3}|\s*…)?\s+(?:see more|lihat selengkapnya|selengkapnya)$/i
const fbViewerAgeRe = /\s+\d+\s*(?:[hmsjd]|hours? ago|minutes? ago|jam yang lalu)$/i
const fbNoiseRe = /^(?:view post|lihat postingan|comments?|komentar|write a comment[….]*|be the first to comment|tulis komentar[….]*|like|suka|share|bagikan|see more|selengkapnya|\d+\s*(?:[hmsjd]|hours? ago|minutes? ago|jam yang lalu))$/i

function cleanFacebookName(raw) {
  if (!raw) return ''
  const name = cleanFacebookText(raw)
    .replace(fbNameSuffixRe, '')
    .replace(fbNameTailRe, '').trim()
  if (fbNameNoiseRe.test(name)) return ''
  return name.slice(0, 150)
}

function facebookGroupId(href) {
  if (typeof href !== 'string' || !href.includes('/groups/')) return ''
  if (identify(href) !== 'Facebook') return ''
  return new URL(href).pathname.match(/^\/groups\/([\w.-]+)(?:\/|$)/)?.[1] || ''
}

// Older versions could store the whole viewer, including the scrambled timestamp.
function cleanFacebookText(raw) {
  if (!raw) return ''
  let text = String(raw).replace(fbInvisibleRe, '').replace(fbSpacesRe, ' ').trim()
  const fromViewer = fbBannerRe.test(text)
  text = text.replace(fbBannerRe, '')
    .replace(fbViewPostRe, '')
    .replace(fbScrambledRe, '')
    .replace(fbCommentsRe, '')
    .replace(fbSeeMoreRe, '…')
    .replace(fbNameTailRe, '').trim()
  if (fromViewer) text = text.replace(fbViewerAgeRe, '')
  if (fbNoiseRe.test(text)) return ''
  return excerptText(text)
}

function platformVideo(link) {
  return link.source === 'YouTube' ||
    (link.source === 'TikTok' && link.url.includes('/video/')) ||
    (link.source === 'Instagram' && link.url.includes('/reel/'))
}

// Keep channel metadata in the search index, but use a single line of
// information for the video in both the popup and collection.
function cardHeading(item) {
  if (item.customTitle) {
    if (item.source === 'YouTube') return {title:item.customTitle}
    if (item.source === 'Web' || item.source === 'Lokal') return {...item,headline:'',title:item.customTitle}
    // A social post's title often contains its entire caption.
    return {...item,headline:item.customTitle,title:item.title === item.headline ? '' : item.title}
  }
  if (item.source !== 'YouTube') return item
  return {title:missingNativeCaption(item) ? item.headline || 'Video YouTube' : item.title}
}

function normalizeCollectionItem(key, item, groups, link) {
  if (linkPlatforms.has(item.source)) {
    const card = {...item,key}
    const post = link || parsePost(item.url,item.source)
    if (post?.key === key) {
      card.author ||= post.author || ''
      if (item.source === 'Instagram') applyInstagramCredit(card)
      if ((item.source === 'Instagram' || item.source === 'X') && missingNativeCaption(card)) {
        if (item.source === 'Instagram') card.author ||= instagramByline(item.title)
        card.title = ''
      }
      if (platformVideo(post)) card.video ||= {}
      else if (post.source === 'TikTok' && post.url.includes('/photo/')) card.hasImage = true
    }
    return card
  }
  if (item.source === 'Threads') return {...item, key, author:threadsAuthor(item.url, link), title:item.tags ? item.title : threadsExcerpt(item.title)}
  if (item.source !== 'Facebook') return {...item, key}
  const group = cleanFacebookName(item.group) || (groups?.size ? groups.get(facebookGroupId(item.url)) : undefined)
  const author = cleanFacebookName(item.author)
  return {...item, key, group, author:author === group ? '' : author, title:cleanFacebookText(item.title)}
}

function collectionItems(saved) {
  const groups = new Map()
  for (const item of Object.values(saved)) {
    const id = item?.url ? facebookGroupId(item.url) : ''
    if (id && item.group) {
      const name = cleanFacebookName(item.group)
      if (name) groups.set(id, name)
    }
  }
  return Object.entries(saved).filter(([key,item]) => isLootItem(key,item))
    .map(([key, item]) => normalizeCollectionItem(key, item, groups))
    .sort((a, b) => (b.sortAt ?? b.at) - (a.sortAt ?? a.at))
}

function matchesQuery(item, query) {
  return [item.customTitle, item.title, item.headline, item.description, item.author, item.group, item.quote, item.note, imageText(item), ...imageLabels(item), ...(item.tags || []), ...(item.topics || []), item.source, item.url, item.video ? 'video' : hasPostImage(item) ? 'gambar foto' : ''].join(' ').toLowerCase().includes(query)
}
