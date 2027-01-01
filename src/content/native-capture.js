// Observe the site's own save gesture in the top frame. No feed scan on load,
// injected controls, or reads of the user's saved list.
;(() => {
  const source = nativePlatform(location.href)
  const reader = linkPlatforms.get(source)?.read
  if (!reader || window.top !== window || chrome.extension?.inIncognitoContext) return

  const article = 'article,[role="article"]'
  const controls = 'button,[role="button"],[role="menuitem"],[role="menuitemcheckbox"],[role="checkbox"],input[type="checkbox"]'
  const ignored = '[hidden],[inert],[aria-hidden="true"],[data-comment-id],blockquote,[contenteditable="true"]'
  const notices = '[role="status"],[role="alert"],[aria-live="polite"],[aria-live="assertive"],' +
    '[data-testid="toast"],[data-e2e="toast"],yt-notification-action-renderer,tp-yt-paper-toast,' +
    'yt-notification-action-view-model,yt-notification-text-renderer,yt-snackbar-view-model,yt-toast-view-model,' +
    'ytd-notification-action-renderer,ytd-notification-action-renderer #text,yt-notification-action-renderer #text,' +
    'yt-notification-action-view-model .yt-core-attributed-string'
  const favorite = source === 'TikTok' && ['favorite','collect','bookmark'].flatMap(name=>
    ['icon','button','count'].flatMap(part=>['','browse-'].map(prefix=>
      '[data-e2e="' + prefix + name + '-' + part + '"]'))).concat('[data-e2e="video-favorite"]',
        '[data-e2e="browse-collect"]','[data-e2e="browse-favorite"]','[data-e2e="browse-bookmark"]').join(',')
  const tikTokTile = article + ',[data-e2e="recommend-list-item-container"],[id^="one-column-item-"]'
  const tikTokIds = '[data-item-id],[data-video-id],[data-photo-id],[data-aweme-id],[data-e2e-vid]'
  const tikTokBrowse = '[data-e2e="browse-video"],[data-e2e="browse-video-container"],[data-e2e="browse-video-desc"]'
  const tikTokSecondary = 'aside,nav,[data-e2e^="comment-"],[data-e2e*="related"],[data-e2e="recommend-list-item-container"],[id^="one-column-item-"]'
  const ytRow = 'ytd-menu-service-item-renderer,ytd-toggle-menu-service-item-renderer,' +
    'ytd-playlist-add-to-option-renderer,yt-list-item-view-model,ytd-thumbnail-overlay-toggle-button-renderer'
  const bookmark = '[data-testid="bookmark"],[data-testid="removeBookmark"]'
  const clean = value => (value || '').replace(/\s+/g,' ').trim()
  function label(node) {
    const row = source === 'YouTube' && node.matches(ytRow)
    const option = row ? node.querySelector('#label,yt-formatted-string,.yt-list-item-view-model__title') : node.labels?.[0]
    const accessible = row && node.querySelector('button[aria-label],[role="menuitem"][aria-label]')?.getAttribute('aria-label')
    return clean(node.getAttribute('aria-label') || option?.textContent || accessible || node.querySelector('svg[aria-label]')?.getAttribute('aria-label') ||
      node.getAttribute('title') || node.querySelector('svg title')?.textContent || node.textContent)
  }
  function pressed(node) {
    const box = node.matches('[aria-checked],[aria-pressed],input[type="checkbox"]') ? node :
      node.querySelector('[aria-checked],[aria-pressed],input[type="checkbox"]')
    if (box?.matches('input')) return box.checked
    const value = box?.getAttribute('aria-checked') ?? box?.getAttribute('aria-pressed')
    if (value === 'true' || value === 'false') return value === 'true'
    if (node.matches('[checked],[toggled],[is-toggled],[data-state="checked"],[data-state="on"]') ||
        node.querySelector('tp-yt-paper-checkbox[checked],yt-checkbox-renderer[checked]')) return true
  }

  // A recognized inverse action means the item was already saved. Only use
  // these inverse labels as confirmation within the original control's slot.
  const sites = {
    Instagram: {
      cards: article + ',[data-shortcode]',
      skip: '[role="menu"],aside,nav,figcaption,[itemprop="caption"]',
      save: /^(?:save|simpan)(?: post| postingan)?$/i,
      remove: /^(?:remove|unsave|saved|remove from saved|tersimpan|disimpan|batal(?:kan)? simpan(?:an)?|hapus(?: dari (?:item )?tersimpan)?)$/i,
      success: /^(?:saved|tersimpan|disimpan|post saved|postingan disimpan)(?:[.!]|$| to | ke )/i,
      media: 'video,img[src],img[srcset]'
    },
    X: {
      cards: article + ',[data-testid="tweet"]',
      skip: '[data-testid="tweetText"],[data-testid*="quote" i],[role="link"]:not(a),[data-testid="reply"]',
      save: /^(?:bookmark(?: post| tweet)?|markah(?:i)?|tambah(?:kan)? ke markah)$/i,
      remove: /^(?:remove (?:post from )?bookmarks?|remove from bookmarks|hapus (?:dari )?markah|bookmarked)$/i,
      success: /^(?:added to (?:your )?bookmarks|post added to (?:your )?bookmarks|ditambahkan ke markah|postingan ditambahkan ke markah)\b/i,
      media: 'video,[data-testid="tweetPhoto"] img,a[href*="/photo/"] img,img[src*="pbs.twimg.com/"],' +
        '[data-testid="videoPlayer"] img,[data-testid="videoComponent"] img,[style*="pbs.twimg.com/"]'
    },
    YouTube: {
      cards: 'ytd-rich-item-renderer,ytd-rich-grid-media,ytd-video-renderer,ytd-compact-video-renderer,' +
        'ytd-grid-video-renderer,ytd-playlist-video-renderer,ytd-playlist-panel-video-renderer,' +
        'ytd-reel-video-renderer,yt-lockup-view-model,.yt-lockup-view-model,ytm-video-with-context-renderer,ytm-compact-video-renderer',
      skip: '#description,ytd-comment-thread-renderer',
      save: /^(?:(?:save|add)(?: video)? to )?watch later$|^(?:(?:simpan|tambahkan)(?: video)? ke )?tonton nanti$/i,
      remove: /^(?:remove from watch later|saved to watch later|hapus dari tonton nanti|disimpan ke tonton nanti)$/i,
      success: /^(?:video )?(?:(?:added|saved) to (?:the )?["“]?watch later|(?:(?:telah|berhasil) )?(?:ditambahkan|disimpan) (?:ke|di) ["“]?tonton nanti)["”]?(?:[.!]? *(?:undo|urungkan|view|lihat|buka))?[.!]?$/i,
      media: 'img[src*="/vi/"],img[src*="/vi_webp/"]'
    },
    TikTok: {
      cards: tikTokTile + ',' + tikTokIds + ',[data-e2e="feed-video-container"]',
      skip: '[data-e2e^="comment-"],[data-e2e$="-desc"],[data-e2e*="related"],aside,nav',
      save: /^(?:(?:(?:add|save) (?:video |post )?to (?:your )?)?favou?rites?|(?:(?:tambahkan|simpan)(?: video| postingan)? ke )?favorit)$/i,
      remove: /^(?:(?:remove (?:video |post )?from|added to) (?:your )?favou?rites?|unfavou?rite|favou?rited|hapus(?: video| postingan)? dari favorit|ditambahkan ke favorit|batal(?:kan)? favorit)$/i,
      success: /^(?:(?:video |post )?(?:added|saved) to (?:your )?favou?rites?|(?:video |postingan )?(?:ditambahkan|disimpan) (?:ke|di) favorit)(?:\b|(?=kelola|manage))/i,
      media: 'video,[data-e2e*="photo"] img,[data-e2e*="video"] img'
    }
  }
  const site = sites[source]
  const actions = source === 'YouTube' ? controls + ',' + ytRow + ',tp-yt-paper-checkbox,yt-icon-button,[aria-haspopup="menu"]' :
    source === 'X' ? controls + ',' + bookmark : controls
  function tikTokFeed() {
    return source === 'TikTok' && /^\/(?:(?:foryou|following|friends)\/?)?$/.test(location.pathname)
  }
  function controlFor(node) {
    if (source === 'X') return node.closest(bookmark) || node.closest(controls)
    if (source === 'YouTube') {
      const row = node.closest(ytRow)
      if (row) return row
    }
    const control = node.closest(actions)
    if (source !== 'TikTok' || control) return control
    const marked = node.closest(favorite + ',[data-e2e="undefined-icon"]')
    if (!tikTokFeed() && !reader(location.href)?.url.includes('/video/')) return marked
    if (marked) return marked.closest('svg[aria-hidden="true"]')?.parentElement || marked
    // Both players can put an aria-hidden SVG inside an unlabelled
    // span, with the counter outside it and no button role at all.
    let part = node.closest('svg')?.parentElement || node
    for (let depth=0; part && depth<3; depth++,part=part.parentElement) {
      if (part.matches('body,main,article,aside,nav') || part.childElementCount > 4) break
      if (part.querySelector('svg') && !part.closest('[aria-hidden="true"]')) return part
    }
  }
  function possibleFavoriteAction(button) {
    if (source !== 'TikTok' || (!tikTokFeed() && !reader(location.href)?.url.includes('/video/')) ||
        button.closest(site.skip + ',a[href],input,textarea,[role="menu"]')) return false
    const reactions = '[data-e2e*="like-"],[data-e2e*="comment-"],[data-e2e*="share-"]'
    if (button.closest(reactions) || button.querySelector(reactions)) return false
    // Avoid treating unlabeled player controls (mute, next, etc.) as
    // pending saves that could consume the following Favorite's toast.
    const name = label(button)
    if (tikTokFeed() && !name && !button.closest('[data-e2e="undefined-icon"]') &&
        !button.querySelector('[data-e2e="undefined-icon"]') && !/^\d/.test(clean(button.parentElement?.textContent))) return false
    return Boolean(button.querySelector('svg') && (!name || /^\d[\d.,]*\s*(?:[kmb]|rb|jt)?$/i.test(name) ||
      /(?:favorit|favourite|bookmark|collect)/i.test(name)))
  }
  // Some TikTok layouts expose the bookmark state only through the SVG
  // fill. Read it on the named Favorite control, never on other reactions.
  function yellowBookmark(button) {
    const svg = button.matches('svg') ? button : button.querySelector('svg')
    if (!svg) return false
    const shape = svg.querySelector('path:not([fill="none"]),use') || svg
    const style = getComputedStyle(shape)
    const declared = shape.style.fill || shape.getAttribute('fill') || svg.style.fill || svg.getAttribute('fill')
    return [style.fill,declared,/^currentcolor$/i.test(declared) && style.color].some(color=>{
      if (!color) return false
      if (/^#(?:face15|ffcc00|ffc300|ffd000|ffcf00)$/i.test(color)) return true
      const rgb = color.match(/^rgba?\((\d+)[, ]+(\d+)[, ]+(\d+)/)
      return rgb && +rgb[1] >= 235 && +rgb[2] >= 175 && +rgb[2] < 235 && +rgb[3] < 90
    })
  }
  function favoriteButton(button,name) {
    if (button.matches(favorite) || button.querySelector(favorite)) return true
    // Some layouts leave only the bookmark icon unnamed and wrap each
    // button separately. Never infer Favorite from a count or color alone.
    const unnamed = '[data-e2e="undefined-icon"]'
    const marked = button.matches(unnamed) || button.querySelector(unnamed)
    if (!marked && (!/^\d[\d.,]*\s*(?:[kmb]|rb|jt)?$/i.test(name) || !button.querySelector('svg'))) return false
    let bar = button.parentElement
    for (let depth=0; bar && depth<3; depth++,bar=bar.parentElement) {
      if (bar.matches('main,body,[role="feed"]')) break
      const comment = bar.querySelector('[data-e2e$="comment-icon"],[data-e2e$="comment-count"]')
      const like = bar.querySelector('[data-e2e$="like-icon"],[data-e2e$="like-count"]')
      const share = bar.querySelector('[data-e2e$="share-icon"],[data-e2e$="share-count"]')
      if (comment && like) {
        const before = (a,b)=>(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
        if (!before(like,comment) || !before(comment,button) || (share && !before(button,share))) return false
        if (marked) return bar.querySelectorAll(unnamed).length === 1
        // Without an explicit marker only consider the single icon in
        // the comment-to-share slot. A stable save signal is still required.
        if (!share || button.contains(share)) return false
        const between = [...bar.querySelectorAll(controls)].filter(node=>
          before(comment,node) && before(node,share) && !node.contains(share))
        return between.length === 1 && between[0] === button
      }
      if (bar.matches(tikTokTile)) break
    }
    return false
  }
  function state(button) {
    let name = label(button)
    if (source === 'TikTok') {
      if (button.closest('[data-e2e^="comment-"],[data-comment-id]')) return
      name = name.replace(/[.,: ]+\d[\d.,]*\s*(?:[kmb]|rb|jt)?(?: (?:saves?|favou?rites?|simpanan|favorit))?$/i,'')
    }
    if (site.remove.test(name) || (source === 'X' && button.dataset.testid === 'removeBookmark')) return 'saved'
    const save = site.save.test(name) || (source === 'X' && button.dataset.testid === 'bookmark') ||
      (source === 'TikTok' && favoriteButton(button,name))
    if (save) {
      const active = pressed(button) || (source === 'TikTok' && yellowBookmark(button))
      return active ? 'saved' : 'save'
    }
  }

  function belongs(node,card) {
    if (node.closest(ignored + ',' + site.skip)) return false
    if (source === 'TikTok') {
      const tile = node.closest(tikTokTile)
      return card.contains(node) && (!tile || tile === card)
    }
    // A YouTube tile can put its menu next to the inner lockup. cardPost
    // checks all video IDs in that tile and rejects conflicting ones.
    return source === 'YouTube' ? card.contains(node) : node.closest(site.cards) === card
  }
  function xMedia(card,post) {
    let media, poster
    for (const node of card.querySelectorAll(site.media)) {
      // A visual poster can be aria-hidden beneath a labeled media wrapper.
      const wrapper = node.closest('[data-testid="videoPlayer"],[data-testid="videoComponent"],[data-testid="tweetPhoto"]')
      if (!belongs(wrapper || node,card) || node.closest('[data-testid*="Avatar"],header,blockquote,[data-testid="tweetText"]')) continue
      const link = node.closest('a[href*="/status/"]')
      if (link && reader(link.href)?.key !== post.key) continue
      const player = node.matches('video')
      const backdrop = node.style.backgroundImage.match(/^url\(["']?(.+?)["']?\)$/)?.[1]
      const image = [node.poster,node.getAttribute('data-poster'),node.currentSrc,node.src,
        node.getAttribute('data-src'),backdrop].map(xPostPreview).find(Boolean)
      if (player && node.readyState >= 2 && node.videoWidth) media = node
      if (!image) continue
      if (!poster || (image.video && !poster.video)) {
        poster = image
        if (node.matches('img') && !media?.matches('video')) media = node
      }
    }
    return {media,poster}
  }
  function markedUrl(card) {
    if (source === 'Instagram' && /^[\w-]+$/.test(card.dataset.shortcode || '')) return '/p/' + card.dataset.shortcode + '/'
    if (source === 'X') {
      const id = card.dataset.tweetId || card.dataset.statusId
      if (/^\d+$/.test(id || '')) return '/i/status/' + id
    }
    if (source === 'YouTube') {
      const id = card.getAttribute('video-id') || card.dataset.videoId
      if (/^[\w-]{11}$/.test(id || '')) return '/watch?v=' + id
    }
    if (source === 'TikTok') {
      const id = card.dataset.photoId || card.dataset.videoId || card.dataset.itemId || card.dataset.awemeId ||
        card.getAttribute('data-e2e-vid')?.match(/^\d{15,21}$/)?.[0] ||
        card.id.match(/^(?:one-column-item-|column-item-video-container-)(\d{15,21})$/)?.[1]
      if (/^\d+$/.test(id || '')) return '/share/' + (card.dataset.photoId ? 'photo/' : 'video/') + id
    }
  }
  function cardPost(card) {
    let post
    const marked = markedUrl(card)
    if (marked) post = reader(new URL(marked,location.href).href)
    for (const link of card.querySelectorAll('a[href]')) {
      if (!belongs(link,card) || !/^[^#?]/.test(link.getAttribute('href').trim())) continue
      let found = reader(link.href)
      // A single-post view can omit the timestamp permalink even when
      // replies are present. Require independent proof from its own counter.
      if (!found && source === 'X' && /\/status\/\d+\/analytics\/?$/.test(link.pathname)) {
        const detail = reader(location.href)
        const status = reader(link.origin + link.pathname.replace(/\/analytics\/?$/,''))
        if (detail && status?.key === detail.key) found = detail
      }
      if (!found) continue
      if (post && post.key !== found.key) return null
      if (!post?.author || found.author) post = found
    }
    if (source === 'TikTok') {
      // In the For You feed, the player and the action bar can be siblings.
      // Only use explicit media IDs owned by this card, never a feed index.
      for (const player of card.querySelectorAll(tikTokIds + ',[id^="xgwrapper-"],[id^="column-item-video-container-"]')) {
        if (!belongs(player,card)) continue
        const id = player.querySelector('video') && player.id.match(/^xgwrapper-(?:\d{1,5}-)?(\d{15,21})(?:-\d{1,5})?$/)?.[1]
        const path = markedUrl(player) || (id && '/share/video/' + id)
        const media = path && reader(new URL(path,location.href).href)
        if (!media) continue
        if (post && post.key !== media.key) return null
        if (!post?.author) post = media
      }
    }
    const detail = reader(location.href)
    if (post && !post.author && detail?.key === post.key) return detail
    return post
  }
  function tikTokCard(button) {
    // Prefer an explicit post boundary over wrappers around just the player.
    const tile = button.closest(tikTokTile) || button.closest(site.cards)
    if (tile || reader(location.href)) return tile
    // A compact feed may only mark the video, with the actions alongside
    // it. Stop at the first player, never search the page or a neighboring tile.
    let root = button.parentElement
    for (let depth=0; root && depth<10; depth++,root=root.parentElement) {
      if (root.matches('main,body,[role="feed"]') || root.querySelector(tikTokTile)) break
      const players = root.querySelectorAll('video')
      if (!players.length) continue
      if (players.length === 1) return root
      break
    }
  }
  function tikTokPlayer(card,key,button) {
    const viewer = '[role="dialog"],[aria-modal="true"]'
    const dialog = button?.closest(viewer)
    const matching = new Set()
    const players = [...(card || document).querySelectorAll('video')].filter(node=>{
      if (node.closest(ignored + ',' + site.skip)) return false
      if (dialog && !dialog.contains(node)) return false
      if (key) {
        const owner = node.closest(tikTokIds)
        const path = owner && markedUrl(owner)
        const id = node.closest('[id^="xgwrapper-"]')?.id.match(/^xgwrapper-(?:\d{1,5}-)?(\d{15,21})(?:-\d{1,5})?$/)?.[1]
        if ((path && reader(new URL(path,location.href).href)?.key !== key) || (id && 'tt:'+id !== key)) return false
        if (path || id) matching.add(node)
      }
      if (card) return belongs(node,card)
      if (node.closest('[data-e2e="recommend-list-item-container"],[data-e2e*="related"]')) return false
      const tile = node.closest(tikTokTile)
      const own = tile ? cardPost(tile) : undefined
      if (own === null || (own && own.key !== key)) return false
      const link = node.closest('a[href*="/video/"]')
      return !link || reader(link.href)?.key === key
    })
    if (players.length === 1) return players[0]
    if (!card || (key && reader(location.href)?.key === key)) {
      const exact = players.filter(node=>matching.has(node))
      if (exact.length === 1) return exact[0]
      const inViewer = players.filter(node=>node.closest(viewer))
      if (inViewer.length === 1) return inViewer[0]
      const primary = players.filter(node=>node.closest('[data-e2e="browse-video"],[data-e2e="browse-video-container"]'))
      if (primary.length === 1) return primary[0]
      // Detail navigation may retain inactive players for adjacent videos.
      // Only use a playing frame in the viewport of the current viewer.
      const active = (inViewer.length ? inViewer : primary.length ? primary : players).filter(node=>{
        if (node.paused || node.readyState < 2) return false
        const rect = node.getBoundingClientRect()
        return rect.width >= 120 && rect.height >= 90 && rect.bottom > 0 && rect.top < innerHeight &&
          rect.right > 0 && rect.left < innerWidth && getComputedStyle(node).visibility === 'visible'
      })
      if (active.length === 1) return active[0]
    }
  }
  function tikTokSelection(data,card,button) {
    // An unscoped feed toolbar can still identify its own item through
    // the clicked component. Never borrow a player from elsewhere on the page.
    const media = card || data.key ? tikTokPlayer(card,data.key,button) : undefined
    const selection = {data,card,media,button,src:media?.currentSrc || media?.src,page:location.href}
    if (card && data.key && reader(location.href)?.key === data.key) {
      const detail = reader(location.href,document)
      data.previewUrl ||= detail.previewUrl
      data.title ||= detail.title
    }
    return selection
  }
  function tikTokDetail(button,card,post,detail) {
    // The detail viewer can be mounted above an entire feed. Only the
    // primary toolbar can use the address bar in lieu of its own permalink.
    if (!post && button.closest('nav,[data-e2e^="comment-"]')) return
    const ambiguous = !post && (button.closest(tikTokSecondary) || (card && !card.querySelector('video,' + tikTokBrowse) &&
        !button.closest('[role="dialog"],[aria-modal="true"]') &&
        !button.matches('[data-e2e^="browse-"]') && !button.querySelector('[data-e2e^="browse-"]')))
    const data = reader(detail.url,card || document)
    const selection = tikTokSelection(data,card,button)
    selection.detailUrl = detail.url
    // Some viewers reuse a recommendation tile. It needs independent
    // confirmation that the Favorited item is the one in the address bar.
    selection.verifyDetail = Boolean(ambiguous)
    return selection
  }
  function sameTikTokVideo({card,media,src,page}) {
    return (!page || location.href === page) && (!card || card.isConnected) && (!media || (media.isConnected && (!card || card.contains(media)) &&
      (!src || (media.currentSrc || media.src) === src)))
  }
  function tikTokPoster(media) {
    if (!media) return
    const wrapper = media.closest('[id^="xgwrapper-"],.xgplayer,[data-e2e="feed-video-container"],[data-e2e="browse-video"],[data-e2e="browse-video-container"]')
    const cover = wrapper?.querySelector('.xgplayer-poster,xg-poster,[data-e2e="video-cover"]')
    const image = cover?.matches('img') ? cover : cover?.querySelector('img')
    const style = cover && (cover.style.backgroundImage || getComputedStyle(cover).backgroundImage)
    const background = style?.match(/^url\(["']?(.+?)["']?\)$/)?.[1]
    return [media.poster,media.getAttribute('data-poster'),image?.currentSrc,image?.src,image?.getAttribute('data-src'),
      cover?.getAttribute('data-src'),background]
      .map(tikTokCover).find(Boolean)
  }
  // Only observe new resource timings for this click. TikTok's own Favorite
  // action can carry an exact post ID even on a feed with no permalink.
  // No request interception, history lookup, headers, bodies or URL logging.
  function observeFavorite(start,early) {
    if (typeof PerformanceObserver !== 'function') return
    const signal = {id:early?.id,conflict:early?.conflict}
    let observer, timer, finish
    signal.ready = new Promise(resolve=>{ finish = resolve })
    signal.close = ()=>{
      read(observer?.takeRecords?.() || [])
      observer?.disconnect()
      clearTimeout(timer)
      finish()
    }
    function read(entries) {
      for (const entry of entries) {
        if (entry.startTime < start || !['fetch','xmlhttprequest'].includes(entry.initiatorType) ||
            !/^https:\/\/(?:www\.|m\.)?tiktok\.com\/api\/item\/collect\/?\?/.test(entry.name)) continue
        const params = new URL(entry.name).searchParams
        const id = params.get('itemId')
        if (!/^[1-9]\d{14,20}$/.test(id || '')) continue
        if ((entry.responseStatus && Math.floor(entry.responseStatus/100) !== 2) ||
            params.get('action') !== '1' || params.getAll('action').length !== 1 ||
            params.getAll('itemId').length !== 1 || (signal.id && signal.id !== id)) {
          signal.conflict = true
        } else signal.id = id
        finish()
      }
    }
    try {
      observer = new PerformanceObserver(list=>read(list.getEntries()))
      observer.observe({type:'resource'})
      timer = setTimeout(signal.close,Math.max(0,4500-(performance.now()-start)))
      return signal
    } catch { signal.close() }
  }
  function withTikTokAuthor(post,card) {
    if (!card || post.author) return post
    const author = '[rel~="author"],[data-e2e="video-author-uniqueid"],[data-e2e="browse-username"],[data-e2e="video-author-avatar"]'
    const authors = [...card.querySelectorAll('a[href*="/@"]')].filter(link=>
      belongs(link,card) && nativePlatform(link.href) === 'TikTok' &&
      (link.closest(author) || link.querySelector(author)) && /^\/@[\w.]+\/?$/.test(link.pathname))
    const handles = new Set(authors.map(link=>link.pathname.replace(/\/$/,'')))
    if (handles.size !== 1) return post
    const url = post.url.replace('/share/',[...handles][0] + '/')
    return reader(url,card) || post
  }
  async function renderedVideo(node) {
    if (!node?.isConnected) return
    const marker = crypto.randomUUID()
    node.dataset.lootTiktokTarget = marker
    try {
      const item = await chrome.runtime.sendMessage({action:'tikTokTarget',marker})
      if (typeof item?.id !== 'string' || !/^[1-9]\d{14,20}$/.test(item.id)) return
      const name = typeof item.author === 'string' && /^[\w.]{1,64}$/.test(item.author) ? '@'+item.author : 'share'
      const post = reader('https://www.tiktok.com/'+name+'/video/'+item.id)
      if (!post) return
      if (typeof item.title === 'string') post.title = excerptText(item.title)
      const covers = Array.isArray(item.covers) ? item.covers.slice(0,3) : [item.cover]
      post.covers = covers.map(tikTokCover).filter(Boolean)
      post.previewUrl = post.covers[0]
      return post
    } catch { /* UI-only data is optional for a known permalink. */ }
    finally {
      if (node.dataset.lootTiktokTarget === marker) delete node.dataset.lootTiktokTarget
    }
  }
  function selectedPost(button) {
    const card = source === 'TikTok' ? tikTokCard(button) : button.closest(site.cards)
    let post = card ? cardPost(card) : undefined
    if (post === null) return
    if (source === 'TikTok') {
      const detail = reader(location.href)
      if (detail?.url.includes('/video/') && (!post || post.key === detail.key)) {
        return tikTokDetail(button,card,post,detail)
      }
    }
    if (!post) {
      if (tikTokFeed()) {
        return tikTokSelection({},card,button)
      }
      // A recommendation, reply or virtualized feed item must never inherit
      // the URL of the video/post currently open behind it.
      if (card && (source === 'YouTube' || card.matches('[data-e2e="recommend-list-item-container"]') ||
          document.querySelectorAll(site.cards).length !== 1)) return
      post = reader(location.href)
      if (!post) return
      if (source === 'YouTube') {
        const player = button.closest('ytd-watch-flexy[video-id]')
        if (player && post.key !== 'yt:' + player.getAttribute('video-id')) return
      }
    }
    const useDetail = source === 'Instagram' && card && !card.dataset.shortcode &&
      reader(location.href)?.key === post.key && document.querySelectorAll(site.cards).length === 1
    const data = reader(post.url,useDetail ? document : (card || document))
    data.author ||= post.author
    if (post.positionSeconds != null) data.positionSeconds = post.positionSeconds
    if (source === 'TikTok') Object.assign(data,withTikTokAuthor(data,card))
    const selection = {data,card}
    if (source === 'TikTok' && data.url.includes('/video/')) return tikTokSelection(data,card,button)
    if (!card) return selection
    try {
      if (source === 'X') Object.assign(selection,xMedia(card,data))
      else selection.media = [...card.querySelectorAll(site.media)].find(node =>
        belongs(node,card) && !node.closest('header,[data-testid="UserAvatar-Container"]') &&
        (source !== 'YouTube' || youTubeCover(node.currentSrc || node.src,data.key.slice(3))) &&
        (node.matches('video') || (node.naturalWidth >= 120 && node.naturalHeight >= 90 &&
          !/profile picture|foto profil/i.test(node.alt))))
    } catch { /* A missing player or poster must not discard the permalink. */ }
    return selection
  }

  // Favorite confirmations may be a short-lived portal with no live region.
  // Inspect only new messages during this gesture, never old page text.
  function observeFavoriteNotice() {
    const result = {}
    const blocked = ignored + ',' + site.skip + ',script,style,textarea,[role="feed"]'
    function inspect(node) {
      const element = node.nodeType === Node.TEXT_NODE ? node.parentElement : node
      if (!element || element.nodeType !== Node.ELEMENT_NODE) return
      const raw = node.textContent
      if (!raw || raw.length > 180) return
      const text = clean(raw).replace(/^[✓✔]\s*/,'')
      if (element.closest(blocked)) return
      if (/^(?:dihapus dari favorit|removed from (?:your )?favou?rites?|gagal menambahkan|failed to save)/i.test(text)) {
        result.cancelled = true
        return
      }
      if (!site.success.test(text) || element.querySelector(site.skip)) return
      // Adjacent spans produce "FavoritKelola" without a separating space.
      const rest = text.replace(site.success,'')
      if (!/^[.!]?\s*(?:kelola|manage)?\s*[›>]?$/i.test(rest)) return
      if (element.closest(notices + ',[class*="toast" i]') || /kelola|manage/i.test(rest) ||
          /^(kelola|manage)$/i.test(clean(element.nextElementSibling?.textContent))) result.added = true
    }
    function read(records) {
      for (const record of records) {
        if (record.type === 'characterData') inspect(record.target)
        else for (const node of record.addedNodes) inspect(node)
      }
    }
    const observer = new MutationObserver(read)
    observer.observe(document.body,{childList:true,characterData:true,subtree:true})
    result.read = ()=>read(observer.takeRecords())
    result.close = ()=>observer.disconnect()
    return result
  }
  function notifications() {
    const result = new Map()
    for (const node of document.querySelectorAll(notices)) {
      if (node.closest(ignored) || node.matches('[role="feed"],main')) continue
      const text = node.textContent
      const announcement = source === 'YouTube' && clean(node.getAttribute('aria-label'))
      if (announcement && site.success.test(announcement)) result.set(node,announcement)
      else if (text.length <= 220) result.set(node,clean(text))
      // Rich YouTube snackbars also contain the title, thumbnail, and actions.
      if (source === 'YouTube' && node.matches('yt-snackbar-view-model,yt-toast-view-model,yt-notification-action-view-model,yt-notification-action-renderer,ytd-notification-action-renderer,tp-yt-paper-toast')) {
        for (const part of node.querySelectorAll('#text,.yt-core-attributed-string,[role="status"]')) {
          if (!part.closest(ignored + ',button,[role="button"]')) result.set(part,clean(part.textContent))
        }
      }
    }
    return result
  }
  function captureData({data,card,media,poster,detailUrl}) {
    const message = {action:'nativePlatformSave',key:data.key,url:data.url,
      title:excerptText(data.title),author:excerptText(data.author),positionSeconds:data.positionSeconds}
    if (source === 'TikTok' && data.url?.includes('/video/')) {
      message.video = true
      if (detailUrl) message.detail = true
      try {
        if (media) message.thumbnail = videoThumbnail(media)
        if (!message.thumbnail) message.previewUrl = tikTokPoster(media) || data.previewUrl
      } catch { /* The confirmed permalink can be saved without pixels. */ }
      return message
    }
    if (source === 'X') poster ||= xPostPreview(data.previewUrl)
    if (poster || (media && belongs(media,card))) {
      message.video = Boolean(poster?.video || media?.matches('video') || source === 'YouTube')
      message.hasImage = !message.video
      if (media && belongs(media,card) && (media.matches('video') || media.naturalWidth >= 120)) {
        try { message.thumbnail = videoThumbnail(media) } catch { /* Keep the confirmed save. */ }
      }
      if (!message.thumbnail && poster) message.previewUrl = poster.url
    }
    if (!message.thumbnail && source === 'YouTube') message.previewUrl = data.previewUrl
    return message
  }
  // Keep just the last step in this tab. No URLs, IDs or page text are
  // recorded for diagnostics, even when the worker cannot be reached.
  let last = {stage:'ready',at:null}
  // Keep the clicked control available to the worker's post-save read
  // without holding a detached player or the rest of the feed in memory.
  let detailButton
  function begin(stage) {
    const attempt = last = {stage,at:Date.now()}
    return next=>{ attempt.stage = next }
  }
  async function send(selection,report) {
    report('sending')
    try {
      const {data,button} = selection
      const message = captureData(selection)
      if (message.detail && button) detailButton = {key:data.key,ref:new WeakRef(button)}
      if (source === 'TikTok' && !selection.detailUrl && !selection.lookedUp && message.video && !message.thumbnail && !message.previewUrl) {
        const post = await renderedVideo(button || selection.media)
        if (post?.key === data.key) message.previewUrl = post.previewUrl
      }
      const reply = await chrome.runtime.sendMessage(message)
      report(reply?.key === message.key ? 'saved' : 'failed')
    } catch { report('failed') }
  }

  function readTikTokDetails(key,reply) {
    const post = reader(location.href)
    if (!post?.url.includes('/video/') || post.key !== key) return reply(null)
    const {url} = post
    const button = detailButton?.key === key ? detailButton.ref.deref() : undefined
    detailButton = undefined
    const started = Date.now()
    const covers = new Set()
    let caption, checked = false
    async function read() {
      if (reader(location.href)?.url !== url) return reply(null)
      const data = reader(url,document)
      const media = tikTokPlayer(null,key,button?.isConnected ? button : undefined)
      const result = captureData({data,media})
      if (result.previewUrl) covers.add(result.previewUrl)
      if (data.previewUrl) covers.add(data.previewUrl)
      // A detached toolbar can expose the post while the player is a
      // cross-origin video without a poster, or the reverse. Never borrow
      // another post's text or cover, even during an in-page navigation.
      const expired = Date.now()-started >= 4000
      if ((!checked || expired) && (!result.thumbnail || !result.title)) {
        checked = true
        for (const node of [button,media]) {
          if (!node?.isConnected) continue
          const post = await renderedVideo(node)
          if (reader(location.href)?.url !== url) return reply(null)
          if (post?.key !== key) continue
          caption ||= post.title
          for (const cover of post.covers) covers.add(cover)
          if ((caption || result.title) && (post.previewUrl || result.thumbnail)) break
        }
      }
      result.title ||= caption
      if (!result.thumbnail && !covers.size && !expired) return setTimeout(attempt,350)
      result.covers = [...covers].slice(0,3)
      reply(result)
    }
    function attempt() { read().catch(()=>reply(null)) }
    attempt()
  }

  if (source === 'Instagram' || source === 'X' || source === 'YouTube' || source === 'TikTok') {
    chrome.runtime.onMessage.addListener((message,sender,reply)=>{
      if (sender.id !== chrome.runtime.id) return
      if (message.action === 'nativeCaptureReady') return reply(source)
      if (message.action === 'nativeCaptureStatus') return reply({source,...last})
      if (!['Instagram','X','TikTok'].includes(source) || message.action !== 'readNativeDetails') return
      if (source === 'TikTok') {
        readTikTokDetails(message.key,reply)
        return true
      }
      // An SPA can finish rendering the main post after the load event.
      const started = Date.now()
      function read() {
        if (reader(location.href)?.key !== message.key) return reply(null)
        const data = reader(location.href,document)
        const cards = [...document.querySelectorAll(site.cards)]
        const card = cards.find(node=>cardPost(node)?.key === data.key) ||
          (cards.length === 1 && cardPost(cards[0]) === undefined ? cards[0] : null)
        const selection = card && selectedPost(card)
        const missingMedia = source === 'X' && !data.previewUrl && !selection?.poster && !selection?.media
        if ((!data.title || !data.author || missingMedia) && Date.now()-started < 4000) return setTimeout(read,350)
        reply(captureData({data,card,media:selection?.media,poster:selection?.poster}))
      }
      read()
      return true
    })
  }

  const pending = new Map()
  let menu
  function watch(button,selection,toastOnly,press) {
    const provisional = source === 'TikTok' && toastOnly
    // An unnamed reaction is not a Favorite attempt until TikTok says so.
    let report = provisional ? ()=>{} : begin('waiting')
    const {data} = selection
    let {card} = selection
    const url = location.href
    const started = Date.now()
    const before = provisional ? null : notifications()
    const inCard = card?.contains(button)
    const cell = source === 'X' && inCard && card.closest('[data-testid="cellInnerDiv"]')
    const otherControls = !toastOnly && inCard && new Set([...card.querySelectorAll(actions)].filter(node=>node !== button && state(node)))
    const parent = button.parentElement
    const slot = [...parent.children].indexOf(button)
    const intent = {button,card,readToast:true,provisional}
    if (selection.detailUrl && pending.has(data.key)) {
      const previous = pending.get(data.key)
      if (provisional && !previous.provisional) return
      previous.close()
      pending.delete(data.key)
    }
    // An unqualified toast cannot distinguish two rapid saves. Their own
    // button transitions can still confirm both independently.
    for (const other of pending.values()) {
      other.readToast = intent.readToast = false
      other.notice?.close()
      // A tab-wide timing can't identify which of two overlapping clicks won.
      if (other.signal) {
        other.signal.close()
        other.signal.id = undefined
      }
    }
    if (source === 'TikTok' && (!data.key || selection.verifyDetail) && !pending.size) {
      intent.signal = observeFavorite(press?.time ?? performance.now(),press?.signal)
    }
    if ((selection.detailUrl || tikTokFeed()) && intent.readToast) intent.notice = observeFavoriteNotice()
    intent.close = ()=>{
      intent.signal?.close()
      intent.notice?.close()
    }
    const intentKey = data.key || button
    pending.set(intentKey,intent)
    function cancel(reason) {
      intent.close()
      report(reason)
      pending.delete(intentKey)
    }
    async function finishFavorite(current) {
      const {signal} = intent
      report('identifying')
      // The toolbar can live outside the component that holds the item.
      const post = await renderedVideo(current) || await renderedVideo(selection.media)
      if (!post && signal && !signal.id && !signal.conflict && !(card && cardPost(card))) await signal.ready
      if (pending.get(intentKey) !== intent) return
      intent.notice?.read()
      intent.close()
      if (intent.notice?.cancelled) return cancel('cancelled')
      if (!sameTikTokVideo(selection) || (current && !current.isConnected)) return cancel('changed')
      if (current && state(current) === 'save' && (toggled || !positiveToast)) return cancel('cancelled')
      const latest = card ? cardPost(card) : undefined
      const observed = signal?.id && reader('https://www.tiktok.com/share/video/' + signal.id)
      const matches = [latest,post,observed].filter(Boolean)
      if (signal?.conflict || latest === null || new Set(matches.map(item=>item.key)).size > 1) return cancel('changed')
      if (!matches.length) return cancel('noVideoId')
      const target = withTikTokAuthor(matches.find(item=>item.author) || matches[0],card)
      Object.assign(data,target)
      data.title = post?.title || reader(target.url,card)?.title
      data.previewUrl = post?.previewUrl
      selection.lookedUp = true
      pending.delete(intentKey)
      send(selection,report)
    }
    let changedAt, positiveToast = false, toggled = false
    function check() {
      if (pending.get(intentKey) !== intent) return
      if (selection.detailUrl ? reader(location.href)?.url !== selection.detailUrl : location.href !== url) return cancel('changed')
      if (Date.now()-started > 4500) return cancel(selection.verifyDetail && toggled ? 'missing' : 'timeout')
      // X sometimes replaces the complete tweet during the toggle, not
      // just the button. Never accept the next tweet in a recycled cell.
      if (cell?.isConnected && !card.isConnected) {
        const replacement = cell.querySelector(site.cards)
        if (replacement) {
          const post = cardPost(replacement)
          if (post === null || (post && post.key !== data.key)) return cancel('changed')
          if (post) selection.card = card = replacement
        }
      }
      let current = button.isConnected ? button : parent.isConnected && parent.children[slot]
      if (otherControls && otherControls.has(current)) current = null
      if (!current && inCard && !toastOnly && card.isConnected && !otherControls.size) {
        // Some sites replace the whole toolbar, including the old slot.
        const buttons = [...card.querySelectorAll(actions)].filter(node=>belongs(node,card) && state(node))
        if (buttons.length === 1) current = buttons[0]
      }
      const next = !toastOnly && current && (current === button || current.matches(actions)) && state(current)
      if (intent.readToast && intent.notice) {
        intent.notice.read()
        if (intent.notice.cancelled || press?.notice?.cancelled) return cancel('cancelled')
        if (intent.notice.added || press?.notice?.added) positiveToast = true
      }
      if (intent.readToast && before) {
        for (const [node,text] of notifications()) {
          if (before.get(node) === text) continue
          if (site.success.test(text)) positiveToast = true
          if (/^(?:removed from|dihapus dari|couldn.t save|failed to save|gagal menyimpan|gagal menambahkan)\b/i.test(text)) {
            return cancel('cancelled')
          }
        }
      }
      if (next === 'saved') toggled = true
      if (toggled && next === 'save') return cancel('cancelled')
      if (next === 'saved' || positiveToast) {
        if (provisional && changedAt == null) report = begin('waiting')
        changedAt ??= Date.now()
        if (Date.now()-changedAt >= 300) {
          if (selection.detailUrl) {
            if (selection.verifyDetail) {
              const signal = intent.signal
              if (!signal) return cancel('missing')
              if (signal.conflict || (signal.id && 'tt:' + signal.id !== data.key)) return cancel('changed')
              if (!signal.id) return setTimeout(check,120)
            }
            // A quality change, a new blob URL or a remounted player does
            // not change a confirmed permalink. Never use the old frame.
            selection.media = !card || card.isConnected ? tikTokPlayer(card,data.key,button) : undefined
          } else if (source === 'TikTok' && !sameTikTokVideo(selection)) return cancel('changed')
          if (card?.isConnected) {
            const latest = cardPost(card)
            if (latest === null || (data.key && (latest || reader(location.href))?.key !== data.key)) return cancel('changed')
          }
          if (source === 'TikTok' && !data.key) {
            finishFavorite(current).catch(()=>{ if (pending.get(intentKey) === intent) cancel('failed') })
            return
          }
          intent.close()
          pending.delete(intentKey)
          // Captions may mount between the original click and confirmation.
          if (source === 'Instagram' || source === 'X') {
            const updated = selectedPost(card?.isConnected ? card : button)
            if (updated?.data.key === data.key) {
              data.title = updated.data.title || data.title
              data.author ||= updated.data.author
              selection.media = updated.media || selection.media
              selection.poster = updated.poster || selection.poster
            }
          }
          send(selection,report)
          return
        }
      } else changedAt = undefined
      setTimeout(check,120)
    }
    setTimeout(check,60)
  }

  // Some controls toggle on pointerup. Keep the original direction, but
  // still require a trusted click on that control and a positive result.
  let pressedAction
  function releasePress() {
    const press = pressedAction
    pressedAction = undefined
    if (press?.notice) {
      clearTimeout(press.timer)
      press.notice.read()
      press.notice.close()
      press.signal?.close()
    }
    return press
  }
  if (source === 'X' || source === 'YouTube' || source === 'TikTok') {
    document.addEventListener('pointerdown',event=>{
      releasePress()
      if (!event.isTrusted || event.button !== 0 || !(event.target instanceof Element)) return
      const button = controlFor(event.target)
      if (!button || button.closest(ignored + ',[disabled],[aria-disabled="true"]')) return
      const action = state(button) || (possibleFavoriteAction(button) && 'confirm')
      if (!action) return
      pressedAction = {button,action,at:Date.now(),time:performance.now()}
      if (source === 'TikTok' && action !== 'saved' && (tikTokFeed() || reader(location.href)?.url.includes('/video/'))) {
        if (tikTokFeed()) {
          pressedAction.feed = location.href
          // The site can finish its own action on pointerup, before click.
          // Only transfer the ID to a trusted click on the same control.
          if (!pending.size) pressedAction.signal = observeFavorite(pressedAction.time)
        } else pressedAction.detail = reader(location.href).url
        pressedAction.notice = observeFavoriteNotice()
        pressedAction.timer = setTimeout(releasePress,1500)
      }
    },true)
    document.addEventListener('pointercancel',releasePress,true)
  }
  document.addEventListener('click',event=>{
    if (!event.isTrusted || event.button !== 0 || !(event.target instanceof Element)) return
    const press = releasePress()
    const button = controlFor(event.target)
    if (!button || button.closest(ignored + ',[disabled],[aria-disabled="true"]')) return
    const samePress = press?.button === button && Date.now()-press.at < 1500
    if (samePress && press.detail && reader(location.href)?.url !== press.detail) return
    if (samePress && press.feed && location.href !== press.feed) return
    let action = samePress ? press.action : state(button) || (possibleFavoriteAction(button) && 'confirm')
    // The browser toggles a native checkbox before dispatching click. A
    // canceled event reverts it before the delayed confirmation check.
    if (source === 'YouTube' && action && event.target.matches('input[type="checkbox"]')) {
      action = event.target.checked ? 'save' : 'saved'
    }
    for (const [key,intent] of pending) {
      if (intent.button === button || (action === 'saved' && intent.card?.contains(button))) {
        intent.close()
        pending.delete(key)
      }
    }
    if (action === 'saved') begin('cancelled')
    let selection
    if (source === 'YouTube') {
      // YouTube renders the overflow menu and playlist dialog outside the
      // originating video card. Keep just that click's context across both.
      const name = label(button)
      const open = /^(?:more(?: actions| options)?|action menu|lainnya|tindakan lainnya|opsi lainnya|menu (?:tindakan|lainnya))(?:$| for | untuk )/i.test(name) ||
        button.closest('ytd-menu-renderer,[aria-haspopup="menu"],[aria-haspopup="true"],.yt-lockup-metadata-view-model__menu-button')
      const saveMenu = /^(?:save|simpan)(?: video)?(?: to (?:a )?playlist| ke playlist)?(?:…|\.{3})?$/i.test(name)
      const detached = !button.closest(site.cards) && button.closest(
        '[role="dialog"],[role="menu"],[role="menuitem"],[role="menuitemcheckbox"],ytd-popup-container,' +
        'ytd-menu-popup-renderer,ytd-add-to-playlist-renderer,' + ytRow)
      if (menu && (menu.url !== location.href || Date.now()-menu.at > 20000)) menu = undefined
      if (detached) selection = menu?.selection
      if (!action && !saveMenu && (!open || detached)) {
        if (!detached) menu = undefined
        return
      }
      if (!detached) {
        menu = undefined
        selection = selectedPost(button)
      }
      if (!selection) {
        if (action === 'save' || saveMenu || open) begin('missing')
        return
      }
      pending.delete(selection.data.key)
      if (action === 'saved') return
      if (!action) {
        const context = {url:location.href,at:Date.now(),selection}
        menu = context
        begin('menu')
        setTimeout(()=>{ if (menu === context) menu = undefined },20000)
        if (saveMenu) watch(button,selection,true)
        return
      }
    }
    if (action !== 'save' && action !== 'confirm') return
    selection ||= selectedPost(button)
    if (action === 'confirm' && !selection?.detailUrl && !tikTokFeed()) return
    if (selection) watch(button,selection,action === 'confirm',samePress ? press : undefined)
    else begin('missing')
  },true)
  window.addEventListener('pagehide',()=>{
    menu = undefined
    detailButton = undefined
    releasePress()
    for (const intent of pending.values()) intent.close()
    pending.clear()
  })
})()
