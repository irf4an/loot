// Shared by link captures (no DOM) and readers of a single video or card.
function youTubeVideoId(url) {
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return
  const path = url.pathname.replace(/\/$/, '')
  if (url.hostname === 'youtu.be') return path.match(/^\/([\w-]{11})$/)?.[1]
  if (!/^(?:www\.|m\.|music\.)?youtube\.com$/.test(url.hostname)) return
  if (path === '/watch') {
    const ids = url.searchParams.getAll('v')
    if (ids.length === 1 && /^[\w-]{11}$/.test(ids[0])) return ids[0]
    return
  }
  // These embeds identify a playlist or a channel, even though both names fit the ID format.
  if (path === '/embed/videoseries' || path === '/embed/live_stream') return
  return path.match(/^\/(?:shorts|live|embed)\/([\w-]{11})$/)?.[1]
}

function youTubePosition(value) {
  if (!value) return
  if (/^\d+$/.test(value)) value += 's'
  const parts = value.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/i)
  if (!parts) return
  const seconds = Number(parts[1] || 0) * 3600 + Number(parts[2] || 0) * 60 + Number(parts[3] || 0)
  if (Number.isSafeInteger(seconds)) return seconds
}

// The video's ID must also match when a virtualized tile recycles its image.
function youTubeCover(src,id) {
  if (typeof src !== 'string' || !URL.canParse(src)) return
  const image = new URL(src)
  const match = image.pathname.match(/^\/vi(?:_webp)?\/([\w-]{11})\/[\w-]+\.(?:jpg|webp)$/)
  if (match?.[1] === id && !image.username && !image.password &&
      ['https://i.ytimg.com','https://img.youtube.com'].includes(image.origin)) {
    return image.origin + image.pathname
  }
}

function readYouTube(href, root) {
  if (typeof href !== 'string' || !URL.canParse(href)) return null
  const url = new URL(href)
  const id = youTubeVideoId(url)
  if (!id) return null
  const item = {source:'YouTube',key:'yt:' + id,url:'https://www.youtube.com/watch?v=' + id}
  const params = url.searchParams
  let position = youTubePosition(params.get('t')) ?? youTubePosition(params.get('start')) ??
    youTubePosition(params.get('time_continue'))
  if (position === undefined && url.hash) {
    const fragment = new URL('?' + url.hash.slice(1),url)
    position = youTubePosition(fragment.searchParams.get('t'))
  }
  if (position !== undefined) item.positionSeconds = position
  if (root?.nodeType !== 1 && root?.nodeType !== 9) return item

  const clean = text => (text || '').replace(/\s+/g,' ').trim()
  const meta = selector => root.querySelector(selector)?.getAttribute('content')
  const text = (selector,scope = root) => clean(scope.querySelector(selector)?.textContent)
  const base = root.baseURI === 'about:blank' ? 'https://www.youtube.com/' : root.baseURI
  function linkId(link) {
    if (!link || link.startsWith('#') || !URL.canParse(link,base)) return
    return youTubeVideoId(new URL(link,base))
  }
  let title, author, preview
  if (root.nodeType === 9) {
    // During in-page navigation the address, player and metadata can briefly disagree.
    const page = root.URL === 'about:blank' ? null : root.URL
    const canonical = root.querySelector('link[rel="canonical"]')?.getAttribute('href')
    const ogUrl = meta('meta[property="og:url"]')
    const videoId = meta('meta[itemprop="videoId"]')
    const player = root.querySelector('ytd-watch-flexy[video-id]:not([hidden]),ytd-reel-video-renderer[is-active][video-id]')
    const playerId = player?.getAttribute('video-id')
    const links = [page,canonical,ogUrl].filter(Boolean)
    if (!links.length && !videoId && !playerId) return item
    if (links.some(link => linkId(link) !== id) || (videoId && videoId !== id) || (playerId && playerId !== id)) return item

    const scope = player || root
    title = clean(meta('meta[property="og:title"]')) || clean(meta('meta[name="title"]')) ||
      text('ytd-watch-metadata h1,#title h1,h1.title',scope) || clean(root.title?.match(/^(.+) - YouTube$/)?.[1])
    author = clean(meta('meta[name="author"],meta[itemprop="author"]')) ||
      clean(root.querySelector('[itemprop="author"] [itemprop="name"]')?.getAttribute('content')) ||
      text('#owner #channel-name,#upload-info #channel-name,ytd-watch-metadata ytd-channel-name',scope)
    preview = meta('meta[property="og:image"]') || root.querySelector('link[itemprop="thumbnailUrl"]')?.getAttribute('href')
    const video = player?.querySelector('#movie_player:not(.ad-showing) video.html5-main-video')
    const seconds = Math.floor(video?.currentTime)
    if (position === undefined && Number.isSafeInteger(seconds) && seconds > 0) item.positionSeconds = seconds
  } else {
    // A selected card may contain both a thumbnail and a title linking to the same video.
    const cardId = root.getAttribute('video-id') || root.getAttribute('data-video-id')
    if (cardId && cardId !== id) return item
    const links = root.matches('a[href]') ? [root] : root.querySelectorAll('a[href]')
    let videoLink
    for (const link of links) {
      const linked = linkId(link.getAttribute('href'))
      if (!linked) continue
      if (linked !== id) return item
      if (!videoLink || link.matches('#video-title,#video-title-link,h3 a')) videoLink = link
    }
    if (!videoLink && !cardId) return item
    title = clean(videoLink?.getAttribute('title')) || text('#video-title,#video-title-link,h3')
    if (!title && videoLink && !videoLink.matches('#thumbnail')) title = clean(videoLink.textContent)
    author = text('#channel-name,ytd-channel-name,.yt-content-metadata-view-model__metadata-row a[href^="/@"]')
    preview = root.querySelector('img[src*="/vi/"],img[src*="/vi_webp/"]')?.getAttribute('src')
  }
  if (title) item.title = title
  if (author) item.author = author
  const cover = youTubeCover(preview,id)
  if (cover) item.previewUrl = cover
  return item
}
