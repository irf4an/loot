(() => {
  const source = identify(location.href)
  if (!source) return

  const cardSelector = source === 'Facebook'
    ? 'article,[role="article"],[data-pagelet^="FeedUnit"],[aria-posinset]'
    : 'article,[role="article"],[data-pressable-container],[aria-posinset]'
  const captionSelector = '[data-ad-preview="message"],[data-ad-comet-preview="message"],[data-testid="post_message"],[data-ad-rendering-role="story_message"]'
  const menuSelector = '[role="menu"],[role="listbox"],[role="dialog"],[popover]'
  const rowSelector = '[role="menuitem"],[role="menuitemradio"],[role="option"],[role="button"],button'
  const actionSelector = '[aria-haspopup="menu"],[role="button"],button,[aria-expanded],[tabindex="0"]'
  const saveLabel = /^(?:un)?save(?: (?:this )?(?:post|reel|video|link|photo|thread))?$|^(?:simpan|batal(?:kan)? simpan|hapus dari (?:item )?tersimpan)(?: (?:postingan|kiriman|video|foto|reel|tautan|utas)(?: ini)?)?$/i
  const alternateLabel = /^(copy link|salin tautan|report post|laporkan postingan)$/i
  const nativeLabel = new RegExp(saveLabel.source + '|^(bookmark|saved|tersimpan|remove bookmark|remove from saved|hapus dari simpanan|hapus postingan dari tersimpan)$','i')
  const moreLabel = /(?:actions? for (?:this )?(?:post|thread|reel)|post (?:actions|options|menu)|more(?: options| actions| for this post)?|tindakan (?:untuk )?(?:postingan|kiriman|utas)|opsi (?:postingan|kiriman|lainnya)|lainnya|selengkapnya|^⋯$|^…$|^\.{3}$)/i
  const compact = text => (text || '').replace(/\s+/g, ' ').trim()
  const textOf = node => compact(node?.innerText || node?.textContent)
  const hidden = '[hidden],[aria-hidden="true"],[inert]'
  let pending
  let toastTimer

  function notify(message) {
    let toast = document.querySelector('[data-loot-toast]')
    if (!toast) {
      toast = document.createElement('div')
      toast.dataset.lootToast = ''
      toast.setAttribute('role', 'status')
      document.body.append(toast)
    }
    toast.textContent = message
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => toast.remove(), 3200)
  }

  function isPostAction(button) {
    if (button.closest('nav,[role="navigation"],[role="menu"],[role="menuitem"],[data-loot-action]')) return false
    const icon = button.querySelector('svg[aria-label],svg title,img[alt]')
    const label = button.getAttribute('aria-label') || button.title || icon?.getAttribute('aria-label') ||
      icon?.getAttribute('alt') || icon?.textContent || textOf(button)
    if (/comment|komentar|profile|profil|navigation|navigasi|see more/i.test(label)) return false
    return moreLabel.test(label) || ((!label || label === 'Menu') && button.getAttribute('aria-haspopup') === 'menu')
  }

  // A portal can put the menu anywhere in the DOM. Resolve the card from
  // the opener before the site moves focus to the menu.
  function findCard(button) {
    const card = button.closest(cardSelector)
    if (card) return card
    let header
    for (let node = button.parentElement; node && node !== document.body; node = node.parentElement) {
      if (node.matches('main,[role="main"],[role="feed"],[role="dialog"],[role="list"]')) break
      if (node.querySelectorAll('time').length > 1) break
      const captions = node.querySelectorAll(captionSelector)
      if (captions.length === 1) return node
      if (captions.length > 1 || node.querySelector(cardSelector)) break
      if (!header && [...node.querySelectorAll('a[href]')].some(a => parsePost(a.href, source))) header = node
      if (header && node.querySelector('[dir="auto"]:not(a *)')) return node
    }
    return header
  }

  function belongsToCard(node, card) {
    const owner = node.closest(cardSelector)
    const excluded = node.closest('[role="menu"],[data-loot-action],blockquote,' + hidden)
    return (!owner || owner === card) && !(excluded && card.contains(excluded))
  }

  function viewPostLink(scope, card) {
    const label = /^(?:view post|(?:lihat|buka) (?:postingan|kiriman)(?: asli)?)$/i
    for (const anchor of scope.querySelectorAll('a[href]')) {
      if (card && card.contains(anchor) && !belongsToCard(anchor, card)) continue
      if (anchor.closest(hidden + ',blockquote,[role="menu"],' + captionSelector)) continue
      const link = parsePost(anchor.href, 'Facebook')
      if (link?.kind !== 'post') continue
      if (label.test(compact(anchor.getAttribute('aria-label'))) || label.test(textOf(anchor))) return link
    }
  }

  function facebookText(card, url) {
    const ignored = 'button,[role="button"],[role="menu"],[data-loot-action],time,abbr,[data-utime],[contenteditable="true"],[role="textbox"],' + hidden
    const own = selector => [...card.querySelectorAll(selector)].filter(node => belongsToCard(node, card))
    const identity = facebookIdentity(card, url)
    const headline = cleanFacebookText(textOf(own('[data-ad-rendering-role="story_title"],[data-testid="post_title"]')[0]))
    for (const node of own(captionSelector)) {
      const copy = node.cloneNode(true)
      copy.querySelectorAll(ignored).forEach(child => child.remove())
      for (const separator of copy.querySelectorAll('br,div,p')) separator.after(' ')
      const title = cleanFacebookText(copy.textContent)
      if (title) return { ...identity, headline, title, caption: true }
    }

    // Only read individual text blocks. Viewer sidebars also contain comments,
    // navigation, a per-character timestamp and editable reply fields.
    const parts = []
    for (const node of own('[dir="auto"],p,[data-lexical-text="true"]')) {
      if (node.closest(ignored + ',a,[role="link"],[role="heading"],h2,h3,h4,form') ||
          node.querySelector(ignored + ',a,[dir="auto"],[role="article"],article,form')) continue
      const line = cleanFacebookText(textOf(node))
      if (!line || line === identity.author || line === identity.group || line === headline || line.length < 2 || parts.includes(line)) continue
      parts.push(line)
    }
    return { ...identity, headline, title: excerptText(parts.join(' ')) || headline, caption: false }
  }

  // A player can be wrapped in an aria-hidden region for accessibility.
  // Keep its metadata in scope, but never use another post, quote or comment.
  function playerNode(node, card) {
    const owner = node.closest('article,[role="article"],[data-pagelet^="FeedUnit"]')
    return (!owner || owner === card || !card.contains(owner)) && !node.closest(
      'blockquote,[hidden],[role="menu"],[data-loot-action],[data-comment-id],' + captionSelector
    )
  }

  function playerLinks(card) {
    const links = []
    const add = value => {
      if (!value || !URL.canParse(value, location.href)) return
      const link = parsePost(new URL(value, location.href).href, 'Facebook')
      if (link) links.push(link)
    }
    const group = [...card.querySelectorAll('a[href*="/groups/"]')]
      .filter(node => playerNode(node, card) && identify(node.href) === 'Facebook')
      .map(node => new URL(node.href).pathname.match(/^\/groups\/([\w.-]+)\/?$/)?.[1])
      .find(Boolean)
    const byline = [...card.querySelectorAll('h2 a[href],h3 a[href],h4 a[href],[role="heading"] a[href],[data-ad-rendering-role="profile_name"] a[href],a[href] strong')]
      .map(node => node.closest('a'))
      .find(a => playerNode(a, card) && identify(a.href) === 'Facebook' &&
        !parsePost(a.href, 'Facebook') && !a.pathname.startsWith('/groups/'))
    const selector = 'video,[data-video-id],[data-video-url],[data-permalink],[data-post-id],[data-ft],[data-store],[data-href],[itemprop="embedUrl"]'
    for (const node of [card, ...card.querySelectorAll(selector)]) {
      if (!playerNode(node, card)) continue
      const data = node.dataset
      add(data.permalink)
      add(data.videoUrl)
      add(data.href)
      if (node.matches('[itemprop="embedUrl"]')) add(node.content || node.href)
      if (node.matches('video')) add(node.currentSrc || node.src)

      let groupId = data.groupId
      let postId = data.postId
      let ownerId = data.ownerId || data.authorId
      let videoId = data.videoId
      for (const raw of [data.ft, data.store]) {
        if (!raw || raw.length > 16000) continue
        try {
          // Numeric object IDs can exceed JavaScript's safe integer range.
          const fields = JSON.parse(raw.replace(/("(?:group_id|top_level_post_id|mf_story_key|post_id|content_owner_id_new|owner_id|video_id|videoID)"\s*:\s*)(\d{16,})(?=\s*[,}])/g, '$1"$2"'))
          groupId ||= fields?.group_id
          postId ||= fields?.top_level_post_id || fields?.mf_story_key || fields?.post_id
          ownerId ||= fields?.content_owner_id_new || fields?.owner_id
          videoId ||= fields?.video_id || fields?.videoID
          add(fields?.permalink_url)
        } catch {
          // Ignore incomplete metadata while the feed is being updated.
        }
      }
      const groupPath = /^\d+$/.test(groupId) ? groupId : group
      const compound = String(postId).match(/^(\d+)_(\d+)$/)
      if (compound) {
        ownerId ||= compound[1]
        postId = compound[2]
      }
      if (/^(?:\d+|pfbid[\w-]+)$/.test(postId)) {
        if (!ownerId && byline?.pathname === '/profile.php') ownerId = new URL(byline.href).searchParams.get('id')
        if (groupPath) add('/groups/' + groupPath + '/posts/' + postId)
        else if (/^\d+$/.test(ownerId)) add('/permalink.php?story_fbid=' + postId + '&id=' + ownerId)
        else if (/^\/[\w.]+\/?$/.test(byline?.pathname) && !/\.php\/?$/.test(byline.pathname)) {
          add(byline.pathname.replace(/\/$/, '') + '/posts/' + postId)
        }
      }
      if (/^\d+$/.test(videoId)) add('/watch/?v=' + videoId)
    }
    return links
  }

  function findVideo(card, links, menuVideo) {
    const player = [...card.querySelectorAll('video')].find(node => playerNode(node, card))
    if (!player && !menuVideo && !links.some(isFacebookVideo)) return
    const cover = videoCover(card,player)
    return { player, cover }
  }

  function revealPermalink(card) {
    const content = card.querySelector(captionSelector + ',video')
    for (const anchor of card.querySelectorAll('a,[role="link"]')) {
      if (!playerNode(anchor, card) || anchor.closest('h2,h3,h4,[role="heading"]')) continue
      const href = anchor.getAttribute('href') || ''
      const time = anchor.querySelector('time,abbr,[data-utime]') || anchor.hasAttribute('data-utime') ||
        anchor.closest('[data-ad-rendering-role="story_subtitle"]') ||
        /^\d+\s*(?:h|m|d|s|j|mnt|jam|hr|hari|yg lalu|hours? ago|minutes? ago)$/i.test(textOf(anchor))
      const beforeContent = content && (anchor.compareDocumentPosition(content) & Node.DOCUMENT_POSITION_FOLLOWING)
      const placeholder = !href || href.startsWith('#') || href.startsWith('/?') ||
        /^https:\/\/(?:web\.|www\.)?facebook\.com\/(?:[?#]|$)/.test(href)
      if (!time && !(beforeContent && placeholder)) continue
      // Facebook can populate timestamp hrefs on hover. No click or navigation.
      if (window.PointerEvent) {
        for (const type of ['pointerover', 'pointerenter', 'pointermove']) {
          anchor.dispatchEvent(new PointerEvent(type, { bubbles: type !== 'pointerenter', pointerType: 'mouse' }))
        }
      }
      anchor.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, view: window }))
      anchor.dispatchEvent(new MouseEvent('mouseenter', { view: window }))
      anchor.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, view: window }))
    }
  }

  function readPost(card, menuVideo = false) {
    const links = []
    for (const anchor of card.querySelectorAll('a[href]')) {
      const link = parsePost(anchor.href, source)
      if (!link || anchor.closest(captionSelector)) continue
      if (!belongsToCard(anchor, card) && !(source === 'Facebook' && playerNode(anchor, card) &&
          (isFacebookVideo(link) || anchor.closest('[data-ad-rendering-role="story_subtitle"]')))) continue
      const timestamp = anchor.querySelector('time,abbr,[data-utime]') ||
        anchor.closest('time,abbr') || anchor.hasAttribute('data-utime')
      if (timestamp) links.unshift(link)
      else links.push(link)
    }
    const page = parsePost(location.href, source)
    if (source === 'Facebook') {
      const outsideFeed = !card.closest('[role="feed"],[data-pagelet^="FeedUnit"]')
      const viewer = outsideFeed && page?.kind === 'media'
      // In the photo viewer, View Post is frequently a sibling above the card.
      const scope = viewer ? card.closest('[role="dialog"],[aria-modal="true"]') || document : card
      const view = viewPostLink(scope, card)
      const direct = outsideFeed && page?.kind === 'post' ? page : undefined
      links.push(...playerLinks(card))
      const video = findVideo(card, viewer ? [page] : links, menuVideo)
      const media = viewer ? [page] : links.filter(link => link.kind === 'media')
      const playable = video && !viewer ? media.find(isFacebookVideo) : media[0]
      const post = view || direct || links.find(link => link.kind === 'post') ||
        links.find(link => link.kind === 'share') || playable
      return {
        ...facebookText(card, post?.url), url: post?.url, viewPost: Boolean(view), video,
        media: [...new Set(media.map(link => link.url))].slice(0, 50)
      }
    }

    const url = links[0]?.url || (document.querySelectorAll(cardSelector).length === 1 ? page?.url : undefined)
    const player = postPlayer(card)
    const video = player && {player,cover:videoCover(card,player)}
    return {...threadsPostDetails(card,url),video}
  }

  // Some Saved rows have only a caption. Inspect the original tab only
  // after the user opens it from Loot and verify the post before replying.
  async function readPostDetails(key) {
    for (const delay of [0, 300, 700, 1200, 2000]) {
      if (delay) await new Promise(resolve => setTimeout(resolve, delay))
      if (parsePost(location.href, source)?.key !== key) return
      const scope = document.querySelector('[role="dialog"]:not([aria-hidden="true"])') || document
      const cards = [...scope.querySelectorAll(cardSelector)].filter(card =>
        !card.closest(hidden + ',blockquote,[data-comment-id]') && !card.parentElement.closest(cardSelector))
      for (const card of cards) {
        const linked = [...card.querySelectorAll('a[href]')].some(a =>
          belongsToCard(a, card) && !a.closest(captionSelector) && parsePost(a.href, source)?.key === key)
        if (!linked && cards.length !== 1) continue
        const details = facebookText(card, location.href)
        if (details.author || details.group) return {...details, linked}
      }
    }
  }

  // Only the source tab opened by Loot receives this request. Recheck the
  // permalink after waiting because both sites can navigate without reloading.
  async function readVideoPreview(key) {
    const matches = ()=>parsePost(location.href,source)?.key === key
    for (const delay of [0,400,1000,2000,3200]) {
      if (delay) await new Promise(resolve=>setTimeout(resolve,delay))
      if (!matches()) return
      const scope = document.querySelector('[role="dialog"]:not([aria-hidden="true"])') ||
        document.querySelector('main,[role="main"]') || document
      const players = [...scope.querySelectorAll('video')].filter(node=>
        !node.closest('blockquote,[hidden],[data-comment-id],aside,nav,[data-pagelet*="Suggestions"]'))
      for (const player of players) {
        const card = player.closest(cardSelector) || scope
        if (card !== scope && card.parentElement?.closest(cardSelector)) continue
        const anchors = [...card.querySelectorAll('a[href]')].filter(a=>
          ownsMedia(card,a) && !a.closest(captionSelector))
        const posts = anchors.map(a=>parsePost(a.href,source)).filter(Boolean)
        const linked = posts.some(post=>post.key === key)
        const mainPlayer = players.length === 1 && !posts.some(post=>post.kind === 'post') &&
          (scope.matches?.('[role="dialog"]') || (scope !== document && scope.querySelectorAll(cardSelector).length <= 1))
        if (!linked && !mainPlayer) continue
        const video = await videoPreview(player,videoCover(card,player))
        if (!matches()) return
        if (video.thumbnail) return {url:location.href,video}
        break
      }
      if (!delay) {
        const canonical = document.querySelector('meta[property="og:url"]')?.content
        const poster = document.querySelector('meta[property="og:image"]')?.content
        if (poster && parsePost(canonical,source)?.key === key) {
          const thumbnail = await loadVideoPoster(poster,1400)
          if (thumbnail && matches()) return {url:location.href,video:{thumbnail}}
        }
      }
    }
  }
  // A detail view can omit its timestamp link. Only fall back to a unique
  // author + caption match when the tab itself has the exact post ID.
  function threadsDetailCard(link,title) {
    const scope = document.querySelector('main,[role="main"]') || document
    const candidates = []
    const author = threadsAuthor(link.url)
    for (const card of scope.querySelectorAll(cardSelector)) {
      if (card.closest(hidden + ',blockquote,aside,nav,[data-comment-id]')) continue
      const anchors = [...card.querySelectorAll('a[href]')].filter(a=>belongsToCard(a,card))
      const posts = anchors.map(a=>parsePost(a.href,'Threads')).filter(Boolean)
      if (posts.length) {
        if (posts.every(post=>post.key === link.key)) return card
        continue
      }
      if (!title || title.length < 12 || !anchors.some(a=>identify(a.href)==='Threads' &&
          a.pathname.replace(/\/$/,'') === '/'+author)) continue
      if (threadsPostDetails(card,link.url).title === title) candidates.push(card)
    }
    if (candidates.length === 1) return candidates[0]
  }

  async function readThreadsPhoto(key,title,session,initial) {
    const link = parsePost(session?.url || location.href,'Threads')
    if (!link || link.key !== key) return
    const valid = ()=>(session ? session.probe.currentPost() : parsePost(location.href,'Threads'))?.key === key
    const tried = new Set(photoSources(initial))
    let pending
    for (const delay of [0,180,500,1100,2200]) {
      if (delay) await new Promise(resolve=>setTimeout(resolve,delay))
      if (!valid()) return
      const card = session?.card || threadsDetailCard(link,title)
      if (card && postPlayer(card)) return
      const photo = card ? postImage(card,link.url) : {}
      const urls = [...photoSources(photo)]
      if (!photo.image && !delay) urls.push(...threadsPhotoSources(document,key))
      const fresh = urls.filter(url=>!tried.has(url))
      if (!photo.image && !fresh.length) continue
      for (const url of fresh) tried.add(url)
      rememberImage(photo,fresh)
      await finishPhoto(photo)
      if (!valid()) return
      pending = {url:link.url,...photo}
      if (photo.image) return pending
    }
    return pending
  }

  chrome.runtime.onMessage.addListener((message,sender,reply)=>{
    if (source === 'Threads' && message.action === 'readThreadsPhoto') {
      readThreadsPhoto(message.key,message.title).then(reply,()=>reply(null))
      return true
    }
    if (message.action !== 'readVideoPreview') return
    readVideoPreview(message.key).then(reply,()=>reply(null))
    return true
  })

  // Only follow a media link when the user opened that saved item from Loot.
  // The site may render the View Post banner after the load event.
  if (source === 'Facebook') {
    chrome.runtime.onMessage.addListener((message, sender, reply) => {
      if (message.action === 'readPostDetails') {
        readPostDetails(message.key).then(reply, () => reply(null))
        return true
      }
      if (message.action !== 'resolveMedia') return
      const page = location.href
      const media = parsePost(page, source)
      if (media?.kind !== 'media' || media.key !== message.key) return
      reply({ received: true })
      let scheduled
      const observer = new MutationObserver(() => {
        scheduled ||= setTimeout(resolve, 150)
      })
      const timeout = setTimeout(() => {
        clearTimeout(scheduled)
        observer.disconnect()
      }, 10000)
      async function resolve() {
        scheduled = undefined
        if (location.href !== page) return observer.disconnect()
        const view = viewPostLink(document.querySelector('[aria-modal="true"],[role="dialog"]:not([aria-hidden="true"])') || document)
        if (!view) return
        clearTimeout(timeout)
        observer.disconnect()
        try {
          const result = await chrome.runtime.sendMessage({ action: 'resolveMedia', url: view.url })
          if (result.error) notify(result.error)
        } finally {
          if (location.href === page) location.replace(view.url)
        }
      }
      observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['href','aria-label'] })
      resolve()
    })
  }

  function stop() {
    if (!pending) return
    clearTimeout(pending.timeout)
    clearTimeout(pending.fallbackTimer)
    pending.observer?.disconnect()
    pending.action?.remove()
    pending = undefined
  }

  function findMenuRow(node, pattern) {
    const row = node.closest(rowSelector)
    if (row && (row.closest(menuSelector) || row.matches('[role="menuitem"]') || !row.closest(cardSelector))) return row
    // Threads also uses plain flex rows containing an icon and a text label.
    const group = node.closest(menuSelector)
    for (let parent = node.parentElement; parent && parent !== group && parent !== document.body; parent = parent.parentElement) {
      if (!pattern.test(textOf(parent))) break
      if (parent.querySelector('svg,i,img')) return parent
    }
  }

  function sameCard(session) {
    return location.href === session.page && session.card.isConnected && session.card.contains(session.button)
  }

  // Take the snapshot during the native click, before the page can detach
  // the feed card or move focus into the collection chooser.
  async function capturePost(session, menuVideo) {
    if (!sameCard(session)) return
    let post = readPost(session.card, menuVideo)
    const video = post.video || session.video
    const photo = !video && postImage(session.card,post.url)
    const capture = video && videoPreview(video.player, video.cover)
    if (source === 'Facebook' && parsePost(post.url, source)?.kind !== 'post') {
      revealPermalink(session.card)
      for (const delay of [60, 160, 350, 500]) {
        await new Promise(resolve => setTimeout(resolve, delay))
        if (!sameCard(session)) break
        post = readPost(session.card, menuVideo)
        if (parsePost(post.url, source)?.kind === 'post' || (post.url && delay >= 160)) break
      }
    }
    let preview = await capture
    if (video && !preview.thumbnail && post.video?.player && post.video.player !== video.player) {
      preview = await videoPreview(post.video.player, post.video.cover)
    }

    const before = parsePost(session.url, source)
    const after = parsePost(post.url, source)
    const sameMedia = session.media?.some(url => post.media?.includes(url))
    const bannerChanged = sameMedia && session.viewPost !== post.viewPost
    const upgrade = before?.kind === 'media' && after?.kind === 'post' &&
      post.media?.some(url => parsePost(url, source)?.key === before.key)
    if (before && after && before.key !== after.key && !upgrade && !bannerChanged) return
    if (!before && session.caption && post.caption && session.title !== post.title) return
    return {
      action: 'save', url: session.viewPost ? session.url : post.url || session.url,
      video: preview,
      ...(!video && await finishPhoto(photo)),
      title: post.title || session.title, author: post.author || session.author,
      group: post.group || session.group, headline: post.headline || session.headline,
      tags: post.tags || session.tags,
      caption: post.title ? post.caption : session.caption,
      viewPost: post.viewPost || session.viewPost,
      media: [...new Set([...(session.media || []), ...(post.media || [])])]
    }
  }

  async function storePost(post) {
    if (!post) return notify('Postingan berubah. Loot tidak menyimpan salinannya.')
    const result = await chrome.runtime.sendMessage(post)
    if (result.error) return notify(result.error)
    if (result.recovering) notify('Cuplikan tersimpan. Loot mencari tautan di Tersimpan Facebook.')
    else if (result.excerpt && post.video) notify('Loot menyimpan cuplikan. Tautan video belum tersedia.')
    else if (result.upgraded) notify(post.video ? 'Tautan video ditambahkan ke Loot' : 'Tautan postingan ditambahkan ke Loot')
    else if (result.duplicate) notify('Sudah ada di Loot')
    else if (result.excerpt) notify('Cuplikan tersimpan di Loot · Tautan tidak tersedia')
    else notify('Tersimpan di Loot')
    return result
  }

  async function syncFacebook(session, control) {
    if (!sameCard(session)) return
    const confirmation = facebookSave.wait(control.row)
    const menuVideo = /\b(video|reel)\b/i.test(control.label)
    try {
      const [outcome, post] = await Promise.all([confirmation, capturePost(session, menuVideo)])
      if (outcome === 'timeout') return notify('Loot belum menerima konfirmasi simpan dari Facebook.')
      if (outcome === 'saved') await storePost(post && {...post, nativeSave: true})
    } catch {
      notify('Loot gagal menyalin postingan. Muat ulang tab Facebook.')
    }
  }

  function attachLocalAction(row, session) {
    const action = document.createElement('button')
    action.type = 'button'
    action.dataset.lootAction = ''
    if (row.closest('[role="menu"]')) action.setAttribute('role', 'menuitem')
    const style = getComputedStyle(row.querySelector('span:not([aria-hidden="true"])') || row)
    action.style.color = style.color
    action.style.fontSize = style.fontSize
    action.style.fontWeight = style.fontWeight
    action.style.fontFamily = style.fontFamily
    const height = row.getBoundingClientRect().height
    if (height >= 36 && height <= 64) action.style.minHeight = height + 'px'
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    icon.setAttribute('viewBox', '0 0 24 24')
    icon.setAttribute('aria-hidden', 'true')
    const path = document.createElementNS(icon.namespaceURI, 'path')
    path.setAttribute('d', 'M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1ZM9 10h6m-3-3v6')
    icon.append(path)
    action.append(icon, source === 'Facebook' ? 'Simpan hanya ke Loot' : 'Simpan ke Loot')
    for (const name of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) {
      action.addEventListener(name, event => event.stopPropagation())
    }
    action.addEventListener('click', async event => {
      event.preventDefault()
      event.stopPropagation()
      if (!event.isTrusted || action.disabled || pending !== session) return
      if (location.href !== session.page || !session.card.isConnected || !session.card.contains(session.button)) {
        stop()
        return notify('Postingan berubah. Buka lagi menu titik tiga.')
      }
      action.disabled = true
      try {
        const post = await capturePost(session, false)
        await storePost(post)
        if (pending === session) {
          stop()
          if (session.button.getAttribute('aria-expanded') === 'true') session.button.click()
          else if (row.isConnected) row.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
        }
      } catch {
        notify('Koneksi ke Loot terputus. Muat ulang tab lalu coba lagi.')
      } finally {
        action.disabled = false
      }
    })
    session.row = row
    session.action = action
    row.after(action)
  }

  function inspectFacebook(session, roots) {
    const selector = '[role="menu"],[role="listbox"]'
    const marker = /^(?:report post|hide post|turn on notifications for this post|laporkan (?:postingan|kiriman)|sembunyikan (?:postingan|kiriman)|aktifkan notifikasi untuk postingan ini)\b/i
    const menus = new Set()
    if (session.menu?.isConnected) menus.add(session.menu)
    for (const root of roots) {
      if (root.nodeType !== Node.ELEMENT_NODE || !root.isConnected || root.closest('[data-loot-action]')) continue
      const menu = root.closest(selector)
      if (menu) menus.add(menu)
      else for (const child of root.querySelectorAll(selector)) menus.add(child)
    }
    for (const menu of menus) {
      if (menu.contains(session.button) || menu.closest(hidden) || getComputedStyle(menu).display === 'none') {
        if (menu === session.menu) return stop()
        continue
      }
      const rows = [...menu.querySelectorAll(rowSelector + ',[role="menuitemcheckbox"]')]
        .filter(row => !row.closest('[data-loot-action],' + hidden) && row.closest(selector) === menu)
      const anchor = rows.findLast(row => [row, ...row.querySelectorAll('span')].some(node =>
        marker.test(compact(node.getAttribute('aria-label') || textOf(node)))))
      if (!anchor && session.menu !== menu) continue
      session.menu = menu
      if (!anchor || rows.some(facebookSave.hasSaveOption)) {
        clearTimeout(session.fallbackTimer)
        session.fallbackTimer = undefined
        session.action?.remove()
        return
      }
      if (session.action?.isConnected || session.fallbackTimer) return
      // Give Facebook time to populate the native menu before adding a local action.
      session.fallbackTimer = setTimeout(() => {
        session.fallbackTimer = undefined
        if (pending !== session || !sameCard(session) || !anchor.isConnected || menu.closest(hidden)) return
        if ([...menu.querySelectorAll(rowSelector + ',[role="menuitemcheckbox"]')].some(facebookSave.hasSaveOption)) return
        attachLocalAction(anchor, session)
      }, 200)
      return
    }
  }

  function inspect(session, roots) {
    if (source === 'Facebook') return inspectFacebook(session, roots)
    if (!session.button.isConnected || location.href !== session.page) return stop()
    if (session.row?.isConnected && !session.action && nativeLabel.test(threadsLabel(session.row))) return
    let alternate
    for (const root of roots) {
      if (root.nodeType !== Node.ELEMENT_NODE || !root.isConnected || root.closest('[data-loot-action],' + hidden)) continue
      if (root === document.body || root.contains(session.button)) continue
      const nodes = [root, ...root.querySelectorAll(rowSelector + ',span,[dir="auto"],div')]
      for (const node of nodes) {
        if (node.childElementCount && !node.matches(rowSelector + ',span,[dir="auto"]')) continue
        const label = compact(node.getAttribute('aria-label') || node.textContent)
        const primary = nativeLabel.test(label)
        if (!primary && !alternateLabel.test(label)) continue
        const row = findMenuRow(node, primary ? nativeLabel : alternateLabel)
        if (!row || row.contains(session.button) || row.closest(hidden) || getComputedStyle(row).display === 'none') continue
        if (!primary) {
          alternate ||= row
          continue
        }
        clearTimeout(session.fallbackTimer)
        session.fallbackTimer = undefined
        session.action?.remove()
        session.action = undefined
        session.row = row
        return
      }
    }
    if (!alternate || session.action?.isConnected || session.fallbackTimer) return
    session.fallbackTimer = setTimeout(() => {
      session.fallbackTimer = undefined
      if (pending === session && sameCard(session) && alternate.isConnected && !alternate.closest(hidden)) {
        attachLocalAction(alternate, session)
      }
    }, 200)
  }

  function threadsSession(button, card) {
    const primary = document.querySelectorAll(cardSelector).length === 1 ? card : null
    return {button, card, page:location.href, ...readPost(card), probe:threadsProbe(button, primary)}
  }

  async function syncThreads(session, row) {
    const confirmation = session.probe.select(row, session.row)
    stop()
    const player = postPlayer(session.card)
    let photo = !player && postImage(session.card,session.url)
    const video = player && videoPreview(player,videoCover(session.card,player))
    const link = await confirmation
    if (!link) return notify('Loot belum menerima konfirmasi simpan dari Threads.')
    // A lazy attachment can mount while Threads confirms the bookmark.
    if (!player && !photo.hasImage && session.probe.currentPost()?.key === link.key) {
      photo = postImage(session.card,link.url)
    }
    try {
      const result = await storePost({action:'save',url:link.url,title:session.title,tags:session.tags,
        ...(!player && await finishPhoto(photo)),video:await video})
      // Keep the confirmation immediate. A photo can mount after the
      // bookmark has already changed state and the text has been saved.
      if (!player && !photo.image && result?.photoAt != null) {
        readThreadsPhoto(link.key,session.title,session,photo).then(late=>{
          if (late) return chrome.runtime.sendMessage({action:'attachThreadsPhoto',key:link.key,at:result.photoAt,...late})
        }).catch(()=>{})
      }
    } catch {
      notify('Koneksi ke Loot terputus. Muat ulang tab Threads.')
    }
  }

  function onOpen(event) {
    if (!event.isTrusted || !(event.target instanceof Element)) return
    if (event.target.closest('[data-loot-action]')) return
    if (source === 'Threads') {
      const menuRow = pending?.row?.contains(event.target) ? pending.row : null
      const row = menuRow || threadsControlAt(event.target)
      if (row && threadsSaveControl(row)) {
        if (event.type !== 'click') return
        if (menuRow) return syncThreads(pending, row)
        const card = row.closest(cardSelector)
        if (card && !row.closest('[role="menu"],form')) return syncThreads(threadsSession(row,card),row)
      }
    }
    if (source === 'Facebook') {
      facebookSave.cancel(event)
      const control = facebookSave.control(event.target)
      if (control) {
        // Keep the opener across pointerdown -> click. Never cancel Facebook's
        // event, modify its row or dismiss the site's own menu.
        if (event.type === 'pointerdown') return
        const inMenu = control.row.closest('[role="menu"],[role="menuitem"],[role="menuitemcheckbox"]')
        const explicit = !/^(save|simpan)$/i.test(control.label)
        const owner = inMenu ? null : control.row.closest(cardSelector)
        const matchesOpener = !owner || owner === pending?.card
        if (pending && matchesOpener && (inMenu || (explicit && !control.row.closest('form')))) {
          const session = pending
          stop()
          return syncFacebook(session, control)
        }
        if (owner && event.type === 'click' && explicit && !inMenu && !control.row.closest('form')) {
          stop()
          return syncFacebook({card:owner, button:control.row, page:location.href}, control)
        }
      }
    }
    const button = event.target.closest(actionSelector)
    if (button && button === pending?.button && event.type === 'click') return
    stop()
    if (!button || !isPostAction(button)) return
    const card = findCard(button)
    if (!card) return
    const session = source === 'Threads' ? threadsSession(button,card) :
      { button, card, page: location.href, ...readPost(card) }
    if (source === 'Facebook' && !session.url) revealPermalink(card)
    session.observer = new MutationObserver(records => {
      if (session !== pending) return
      const roots = new Set()
      for (const record of records) {
        if (record.type === 'attributes') {
          if (['style', 'class'].includes(record.attributeName) && !record.target.matches(menuSelector)) continue
          roots.add(record.target)
        } else if (record.type === 'characterData') {
          if (record.target.parentElement) roots.add(record.target.parentElement)
        } else {
          for (const node of record.addedNodes) roots.add(node.parentElement && node.nodeType === Node.TEXT_NODE ? node.parentElement : node)
        }
      }
      if (roots.size) inspect(session, roots)
    })
    session.observer.observe(document.body, {
      childList: true, subtree: true, characterData: true, attributes: true,
      attributeFilter: ['hidden','aria-hidden','aria-label','open','class','style']
    })
    pending = session
    if (source === 'Facebook') {
      session.timeout = setTimeout(stop, 90000)
      return
    }
    session.timeout = setTimeout(() => {
      session.observer.disconnect()
      if (!session.row?.isConnected) stop()
    }, 6000)
  }

  document.addEventListener('pointerdown', onOpen, true)
  document.addEventListener('click', onOpen, true)
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      if (source === 'Facebook') facebookSave.cancel(event)
      stop()
    }
    if (event.key === 'Enter' || event.key === ' ') onOpen(event)
  }, true)
})()
