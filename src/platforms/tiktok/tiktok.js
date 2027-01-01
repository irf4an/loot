function tikTokPost(href, base) {
  if (typeof href !== 'string' || !href.trim() || !URL.canParse(href,base)) return
  const url = new URL(href,base)
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return
  if (/^(?:www\.|m\.)?tiktok\.com$/.test(url.hostname)) {
    // Short links and share parameters do not establish a post ID.
    const full = url.pathname.match(/^\/(@[\w.]*\w)\/(video|photo)\/([1-9]\d{0,31})\/?$/)
    if (full) {
      return {
        author:full[1], kind:full[2], id:full[3],
        url:'https://www.tiktok.com/' + full[1] + '/' + full[2] + '/' + full[3]
      }
    }
    const direct = url.pathname.match(/^\/(?:share\/|@\/)?(video|photo)\/([1-9]\d{0,31})\/?$/)
    if (direct) {
      return {
        author:'', kind:direct[1], id:direct[2],
        url:'https://www.tiktok.com/share/' + direct[1] + '/' + direct[2]
      }
    }
    const mobile = url.pathname.match(/^\/v\/([1-9]\d{0,31})\.html\/?$/)
    if (mobile) {
      return {
        author:'', kind:'video', id:mobile[1],
        url:'https://www.tiktok.com/share/video/' + mobile[1]
      }
    }
    return
  }
  if (/^(?:www\.|m\.)?tiktokv\.com$/.test(url.hostname)) {
    const share = url.pathname.match(/^\/share\/(video|photo)\/([1-9]\d{0,31})\/?$/)
    if (share) {
      return {
        author:'', kind:share[1], id:share[2],
        url:'https://www.tiktokv.com/share/' + share[1] + '/' + share[2] + '/'
      }
    }
  }
}

// Signed cover URLs live only until the worker has made a local thumbnail.
function tikTokCover(value) {
  if (typeof value !== 'string' || value.length > 8192 || !URL.canParse(value)) return
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.username || url.password || url.port ||
      !/^p\d+[\w-]*\.tiktokcdn(?:-us|-eu)?\.com$/.test(url.hostname) ||
      /avatar|(?:^|[/_-])avt[-_]|\/profile/i.test(url.pathname) ||
      !/\.(?:jpe?g|png|webp|avif|image)$/i.test(url.pathname)) return
  url.hash = ''
  return url.href
}

function readTikTok(href, root) {
  const post = tikTokPost(href)
  if (!post) return null
  // Keep the ID as text, including when the URL selects a slide in a photo post.
  const {author,kind,id,url} = post
  const item = {source:'TikTok',key:'tt:' + id,url,author}
  if (root?.nodeType !== 1 && (!author || root?.nodeType !== 9)) return item

  const page = root.nodeType === 9
  const base = root.baseURI === 'about:blank' ? 'https://www.tiktok.com/' : root.baseURI
  const clean = text => (text || '').replace(/\s+/g,' ').trim()
  const samePost = link => link?.id === id && (!author || link.author.toLowerCase() === author.toLowerCase())
  const meta = selector => clean(root.head?.querySelector(selector)?.getAttribute('content'))
  let detail = false
  if (page) {
    // The address and metadata can refer to different posts during navigation.
    const links = [
      root.URL === 'about:blank' ? null : root.URL,
      root.head?.querySelector('link[rel="canonical"]')?.getAttribute('href'),
      meta('meta[property="og:url"]')
    ].filter(Boolean)
    if (root.URL !== 'about:blank' && !samePost(tikTokPost(root.URL,base))) return item
    // Opening a video over For You can leave the previous canonical and OG
    // tags in place. Discard those tags but still allow the active viewer.
    detail = links.length > 0 && links.every(link => samePost(tikTokPost(link,base)))
    if (detail && kind === 'video') {
      const cover = tikTokCover(meta('meta[property="og:image"]')) || tikTokCover(meta('meta[name="twitter:image"]'))
      if (cover) item.previewUrl = cover
    }
  }

  const recommendation = '[data-e2e="recommend-list-item-container"]'
  const cards = 'article,[role="article"],[data-item-id],[data-video-id],[data-photo-id],[data-aweme-id],' + recommendation
  const browse = '[data-e2e="browse-video-desc"],[data-e2e="browse-photo-desc"]'
  const caption = browse + ',[data-e2e="video-desc"],[data-e2e="photo-desc"]'
  const ignored = 'aside,nav,blockquote,[hidden],[inert],[aria-hidden="true"],[data-e2e^="comment-"],[data-e2e*="related"]'
  function matchesCard(card, allowUnmarked) {
    let matched = false
    for (const attr of ['data-item-id','data-video-id','data-photo-id','data-aweme-id']) {
      const value = card.getAttribute(attr)
      if (value && value !== id) return false
      if (value) matched = true
    }
    const links = card.matches('a[href]') ? [card] : card.querySelectorAll('a[href]')
    for (const link of links) {
      const owner = link.closest(cards)
      if (owner && owner !== card && card.contains(owner)) continue
      if (link.closest(ignored) || link.closest(caption)) continue
      const target = tikTokPost(link.getAttribute('href'),base)
      if (!target) continue
      if (!samePost(target)) return false
      matched = true
    }
    return matched || allowUnmarked
  }

  function captionText(node) {
    if (node.nodeType === 3) return node.textContent
    if (node.nodeType !== 1 || node.matches(ignored + ',button,[role="button"],script,style,svg')) return ''
    if (node.matches('br')) return ' '
    if (node.matches('img')) return node.alt
    return Array.from(node.childNodes,captionText).join('')
  }

  if (!page && !matchesCard(root,true)) return item
  const captions = [...root.querySelectorAll(caption)].filter(node => !node.closest(ignored))
  const visible = captions.filter(node => !node.closest(recommendation))
  const inViewer = visible.filter(node => node.closest('[role="dialog"],[aria-modal="true"]'))
  const primary = new Set(inViewer.length ? inViewer : detail ? visible : [])
  const titles = new Set()
  for (const node of captions) {
    const card = node.closest(cards)
    if (page) {
      // A recommendation needs its own matching ID even on a known detail page.
      const main = primary.has(node) && (primary.size === 1 || node.matches(browse)) &&
        (detail || node.matches(browse))
      if (card ? !matchesCard(card,main) : !main) continue
    } else if (card && card !== root && root.contains(card)) continue
    const text = clean(captionText(node))
    if (text) titles.add(text)
  }
  // Never concatenate the main caption with captions from other feed items.
  if (titles.size === 1) item.title = titles.values().next().value
  else if (detail) {
    const description = meta('meta[property="og:description"]') || meta('meta[name="description"]')
    if (description && !/^TikTok(?:\s*[-|·]\s*Make Your Day)?$/i.test(description)) item.title = description
  }
  return item
}
