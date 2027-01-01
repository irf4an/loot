function instagramPath(href, base) {
  if (typeof href !== 'string' || !href.trim() || !URL.canParse(href,base)) return
  const url = new URL(href,base)
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return
  if (/^(?:www\.|m\.)?instagram\.com$/.test(url.hostname)) return url.pathname
}

function instagramHandle(name) {
  if (!name || !/^[\w.]{1,30}$/.test(name) || /^\.|\.\.|\.$/.test(name)) return
  // A share token or Story ID is not a post shortcode, even under /share/reel/ or /stories/p/.
  if (/^(?:accounts|direct|explore|p|reels?|share|stories|tv)$/i.test(name)) return
  return '@' + name
}

function instagramPost(href, base) {
  const match = instagramPath(href,base)?.match(/^\/(?:([\w.]+)\/)?(p|reels?)\/([\w-]+)\/?$/)
  if (!match || (match[2] === 'reels' && match[3] === 'audio')) return
  const author = instagramHandle(match[1])
  if (match[1] && !author) return
  return {id:match[3],route:match[2] === 'p' ? 'p' : 'reel',author}
}

// Older captures sometimes took the whole collaboration / verification
// line as the caption. Only recognize specific interface phrases here.
function instagramByline(text,author) {
  const match = String(text || '').trim().match(/^@?([\w.]{1,30}?)(\s*(?:sudah diverifikasi|terverifikasi|verified))? (?:dan|and) (?:(\d+) (?:lainnya|others?)|@?[\w.]{1,30})$/i)
  if (match && (match[2] || match[3] || author === '@' + match[1])) return instagramHandle(match[1])
}

// Saved tiles often have only an image credit followed by generated alt
// text. Require the dated format so ordinary "Photo by …" captions survive.
function instagramMediaCredit(text) {
  if (typeof text !== 'string') return
  const prefix = text.match(/^(?:(?:instagram )?(?:photo|video|reel|post) (?:shared )?by|(?:foto|video|reel|postingan) (?:dibagikan )?oleh)\s+/i)
  if (!prefix) return
  const credit = text.slice(prefix[0].length).match(/^(.{1,120}?)\s+(?:on|pada(?: tanggal)?)\s+(?:[a-z]{3,10} \d{1,2},?|\d{1,2} [a-z]{3,10}) \d{4}(?:\.\s*|$)(.*)$/iu)
  if (!credit) return
  const author = credit[1].trim()
  const rest = credit[2].trim()
  const generated = /^(?:may (?:be|contain)|mungkin (?:meme|gambar|berisi|foto|teks|ada|satu|ilustrasi)|bisa jadi gambar)\b/i.test(rest)
  return {author,caption:generated ? '' : rest}
}

function applyInstagramCredit(item) {
  const credit = instagramMediaCredit(item.title)
  if (!credit) return
  // A display name (possibly containing emoji) is not necessarily a handle.
  item.author ||= credit.author
  item.title = credit.caption
}

function instagramCaption(card,own,author) {
  const explicit = 'h1,figcaption,[itemprop="caption"],[data-testid="post-caption"],[data-testid="caption"]'
  const skip = 'header,button,[role="button"],[role="menu"],time,script,style,svg,[aria-hidden="true"],[hidden],[data-comment-id]'
  function text(node) {
    if (node.nodeType === 3) return node.textContent
    if (node.nodeType !== 1 || node.matches(skip)) return ''
    if (node.matches('img')) return node.alt || ''
    if (node.matches('br')) return ' '
    if (node.matches('a') && author && node.textContent.trim() === author.slice(1)) return ''
    return Array.from(node.childNodes,text).join('')
  }
  let best, score = -1
  for (const node of card.querySelectorAll(explicit + ',span[dir="auto"],div[dir="auto"],span[dir="ltr"]')) {
    if (!own(node) || node.closest(skip + ',a,form,textarea')) continue
    const direct = node.matches(explicit)
    if (!direct && (node.closest('ul,ol') || node.querySelector('video,time,section,header,div[dir],img:not([alt])'))) continue
    const raw = node.textContent.replace(/\s+/g,' ').trim()
    if (!direct && instagramByline(raw,author)) continue
    const value = text(node).replace(/\s+/g,' ').trim()
    if (!value || value === author || value === author?.slice(1)) continue
    if (direct) return value
    if (/^(?:liked by |disukai oleh |view all |lihat semua |add a comment|tambahkan komentar|original audio|audio asli|terjemahan|lihat terjemahan|see translation|follow$|ikuti$|more$|selengkapnya$|[\d.,\s]+(?: likes?| suka| comments?| komentar| jam| menit| hari|[smhdw])?$)/i.test(value)) continue
    if (node.querySelector('a') && !node.querySelector('a[href*="/tags/"]') && !value.startsWith('@') &&
        value === node.querySelector('a').textContent.trim()) continue
    // The caption often sits next to a repeated author link, below the
    // toolbar. Prefer it to short strings in the post header.
    const sibling = node.previousElementSibling
    const byAuthor = author && sibling?.textContent.trim().startsWith(author.slice(1))
    const rank = (byAuthor ? 300 : 0) + Math.min(250,value.length)
    if (rank > score) { best = value; score = rank }
  }
  return best
}

function readInstagram(href, root) {
  const post = instagramPost(href)
  if (!post) return null
  // A carousel's img_index, tracking parameters and fragment never identify the post.
  const url = 'https://www.instagram.com/' + post.route + '/' + post.id + '/'
  const item = {source:'Instagram',key:'ig:' + post.id,url}
  if (post.author) item.author = post.author
  if (!root?.querySelector) return item

  const base = root.baseURI && root.baseURI !== 'about:blank' ? root.baseURI : 'https://www.instagram.com/'
  const clean = value => (value || '').replace(/\s+/g,' ').trim()
  const page = root.nodeType === 9
  let detail = false
  let title, author, preview
  if (page) {
    // Navigation can update the address before the old page metadata disappears.
    const meta = selector => clean(root.head?.querySelector(selector)?.getAttribute('content'))
    const links = [
      root.URL === 'about:blank' ? null : root.URL,
      root.head?.querySelector('link[rel="canonical"]')?.getAttribute('href'),
      meta('meta[property="og:url"]')
    ].filter(Boolean)
    if (links.some(link => instagramPost(link,base)?.id !== post.id)) return item
    detail = links.length > 0
    if (detail) {
      const description = meta('meta[property="og:description"]')
      title = description.match(/:\s*["“](.+)["”]\.?$/)?.[1] || meta('meta[property="og:title"]')
      author = meta('meta[name="author"]')
      preview = meta('meta[property="og:image"]')
    }
  }

  const article = 'article,[role="article"]'
  const ignored = '[hidden],[aria-hidden="true"],[inert],blockquote,aside,nav,[data-comment-id],[role="menu"]'
  const cards = page ? [...root.querySelectorAll(article)].filter(card =>
    !card.parentElement?.closest(article) && !card.closest(ignored)) : [root]
  for (const card of cards) {
    const own = node => {
      const owner = node.closest(article)
      return (!owner || owner === card || !card.contains(owner)) && !node.closest(ignored)
    }
    const id = card.getAttribute('data-shortcode')
    if (id && id !== post.id) continue
    let matched = id === post.id || (detail && cards.length === 1)
    let handle = post.author, profile, byline
    for (const node of card.querySelectorAll('span[dir="auto"]')) {
      if (!own(node) || node.closest('ul,ol,figcaption,h1')) continue
      byline = instagramByline(clean(node.textContent))
      if (byline) break
    }
    for (const link of card.querySelectorAll('a[href]')) {
      if (!own(link)) continue
      const target = link.getAttribute('href')
      const linked = instagramPost(target,base)
      if (linked) {
        matched = linked.id === post.id
        if (!matched) break
        handle ||= linked.author
      } else {
        const name = instagramHandle(instagramPath(target,base)?.match(/^\/([\w.]+)\/?$/)?.[1])
        if (!name || link.closest('figcaption,h1,ul,ol')) continue
        if (link.matches('header a,a[rel~="author"]')) handle ||= name
        else if (clean(link.textContent).replace(/(?:sudah diverifikasi|verified)$/i,'').trim() === name.slice(1)) profile ||= name
      }
    }
    if (!matched) continue
    author = handle || byline || profile || author
    title = instagramCaption(card,own,author) || title
    preview ||= [...card.querySelectorAll('video[poster]')].find(own)?.getAttribute('poster')
    break
  }

  if (title && !/^Instagram$/i.test(title)) item.title = title
  if (author) item.author = author
  // Never turn a signed CDN link into a permanent image or strip its required signature.
  if (preview && URL.canParse(preview)) {
    const image = new URL(preview)
    if (image.protocol === 'https:' && !image.username && !image.password && !image.port && !image.search &&
        /(?:^|\.)(?:cdninstagram\.com|fbcdn\.net)$/.test(image.hostname)) {
      item.previewUrl = image.origin + image.pathname
    }
  }
  return item
}
