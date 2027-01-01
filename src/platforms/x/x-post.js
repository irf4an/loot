// Status IDs exceed Number.MAX_SAFE_INTEGER. Keep them as strings throughout.
function xPostStatus(href, base) {
  if (typeof href !== 'string' || !URL.canParse(href, base)) return
  const url = new URL(href, base)
  if (url.protocol !== 'https:' || url.username || url.password || url.port ||
      !/^(?:(?:www|mobile|m)\.)?(?:x|twitter)\.com$/.test(url.hostname)) return
  const match = url.pathname.match(/^\/(i\/web|\w{1,15})\/status\/([1-9]\d{0,19})(?:\/(?:photo|video)\/[1-9]\d*)?\/?$/)
  if (!match) return
  const handle = match[1] === 'i' || match[1] === 'i/web' ? '' : match[1]
  return {id:match[2], handle}
}

// A status ID is not a media ID. Use only a photo or poster actually seen
// in the post. Rebuild the URL without signatures, tracking or large sizes.
function xPostPreview(src) {
  if (typeof src !== 'string' || src.length > 2048 || !URL.canParse(src)) return
  const url = new URL(src)
  if (url.origin !== 'https://pbs.twimg.com' || url.username || url.password) return
  const path = url.pathname
  const video = /^\/(?:(?:ext_tw|amplify)_video_thumb\/\d+\/(?:pu\/)?img|tweet_video_thumb)\/[\w-]+(?:\.(?:jpe?g|png|webp))?$/i.test(path)
  if (!video && !/^\/media\/[\w-]+(?:\.(?:jpe?g|png|webp))?$/i.test(path)) return
  const safe = new URL(path,url.origin)
  const format = url.searchParams.get('format')
  if (/^(?:jpg|jpeg|png|webp)$/.test(format)) safe.searchParams.set('format',format)
  safe.searchParams.set('name','small')
  return {url:safe.href,video}
}

function readXPost(href, root) {
  const post = xPostStatus(href)
  if (!post) return null
  const item = {
    source:'X', key:'x:' + post.id,
    url:'https://x.com/' + (post.handle || 'i') + '/status/' + post.id
  }
  if (post.handle) item.author = '@' + post.handle
  if (root?.nodeType !== 1 && root?.nodeType !== 9) return item

  const articles = 'article,[role="article"],[data-testid="tweet"]'
  const ignored = 'blockquote,[data-testid*="quote" i],[data-testid="reply"],[role="link"]:not(a),' +
    '[hidden],[aria-hidden="true"],[inert]'
  const message = '[data-testid="tweetText"],[data-testid="postText"],[data-testid="noteTweet"],[data-testid="twitterArticleRichTextView"]'
  const base = root.baseURI === 'about:blank' ? item.url : root.baseURI
  let cards = [root]
  let single = true
  if (root.nodeType === 9) {
    // A detail page can still show the previous conversation during navigation.
    const links = [
      root.URL === 'about:blank' ? null : root.URL,
      root.head?.querySelector('link[rel="canonical"]')?.getAttribute('href'),
      root.head?.querySelector('meta[property="og:url"]')?.getAttribute('content')
    ].filter(Boolean)
    if (links.some(link => xPostStatus(link, base)?.id !== post.id)) return item
    if (links.length > 1) {
      const cover = xPostPreview(root.head?.querySelector('meta[property="og:image"]')?.content)
      if (cover) item.previewUrl = cover.url
    }
    cards = [...root.querySelectorAll(articles)].filter(card =>
      !card.parentElement?.closest(articles) && !card.closest(ignored))
    // Without a permalink, only an explicit selection or a lone detail post is identifiable.
    single = links.length > 0 && cards.length === 1
  } else if (root.closest(ignored)) {
    return item
  }

  for (const card of cards) {
    const own = node => {
      const owner = node.closest(articles)
      return (!owner || owner === card || !card.contains(owner)) && !node.closest(ignored)
    }
    let id = card.getAttribute('data-tweet-id') || card.getAttribute('data-status-id')
    if (id && id !== post.id) continue

    // A link in the caption or a quoted card does not identify the enclosing post.
    let linkedHandle
    for (const link of card.querySelectorAll('a[href*="/status/"]')) {
      if (!own(link) || link.closest(message) || link.querySelector(message)) continue
      const status = xPostStatus(link.getAttribute('href'), base)
      if (!status) continue
      id = status.id
      if (id !== post.id) break
      linkedHandle ||= status.handle
    }
    if (id ? id !== post.id : !single) continue

    const field = selector => [...card.querySelectorAll(selector)].find(node => own(node) && !node.closest('a'))
    const author = textOf(field('[data-testid="User-Name"]'))
    const handle = linkedHandle || author.match(/@(\w{1,15})\b/)?.[1] || post.handle
    if (!id && post.handle && handle.toLowerCase() !== post.handle.toLowerCase()) continue
    if (handle) item.author = '@' + handle
    else if (author) item.author = author
    // A linked note can wrap the text. A quote, reply or another tweet
    // inside the same timeline container must not supply this tweet's text.
    const primary = [...card.querySelectorAll(message)].find(own)
    const localized = [...card.querySelectorAll('div[lang],span[lang][dir]')].find(node =>
      own(node) && !node.closest('a,button,time,[role="button"],[role="group"],[data-testid="User-Name"],[data-testid="socialContext"]') &&
      !node.querySelector(articles + ',time,[data-testid="User-Name"]') && textOf(node))
    const title = textOf(primary) || textOf(localized) || textOf(field('[data-testid="card.layoutLarge.detail"],[data-testid="card.layoutSmall.detail"]'))
    if (title) item.title = title
    else {
      const descriptions = [...card.querySelectorAll('[data-testid="tweetPhoto"] img[alt],a[href*="/photo/"] img[alt]')]
        .filter(own).map(image=>image.alt.trim()).filter(alt=>alt && !/^(?:image|photo|gambar|foto|media)$/i.test(alt))
      if (descriptions.length) item.title = descriptions.join(' · ')
    }
    break
  }
  if (!item.title && root.nodeType === 9 && xPostStatus(root.URL)?.id === post.id) {
    const description = root.head?.querySelector('meta[property="og:description"]')?.content?.trim()
    if (description && !/^https?:\/\/\S+$/.test(description)) item.title = description
  }
  return item

  // Preserve inline links and emoji without collecting controls or nested posts.
  function textOf(node) {
    if (!node) return ''
    const skip = [articles, ignored, 'time,button,[role="button"],svg,script,style'].join(',')
    function read(child) {
      if (child.nodeType === 3) return child.textContent
      if (child.nodeType !== 1 || child.matches(skip)) return ''
      if (child.matches('br')) return ' '
      if (child.matches('img')) return child.getAttribute('alt') || ''
      return Array.from(child.childNodes, read).join('')
    }
    return Array.from(node.childNodes, read).join('').replace(/\s+/g, ' ').trim()
  }
}
