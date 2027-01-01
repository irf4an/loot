// Injected in the isolated top frame. Discovery and list reading share
// the same evidence for the signed-in profile, including after an account change.
async function readPhoneList(source, expected, temporary, mode='list') {
  let href = location.href
  if (href !== expected) return mode==='discover' ? undefined : {href,changed:true}
  const clean = value=>String(value || '').replace(/[\u200b-\u200f\ufeff]/g,'').replace(/\s+/g,' ').trim().slice(0,480)
  const shown = node=>node && !node.closest('[hidden],[aria-hidden=true],[inert],[role=dialog]') &&
    (!node.checkVisibility || node.checkVisibility({visibilityProperty:true}))
  const visible = node=>shown(node) && !node.closest('aside')
  const text = (node,selector)=>clean(node.querySelector(selector)?.textContent)
  const first = (node,selector)=>[...node.querySelectorAll(selector)].find(visible)
  const label = node=>clean(node.getAttribute('aria-label') || node.textContent.trim() ||
    node.querySelector('[aria-label]')?.getAttribute('aria-label') || node.querySelector('img[alt]')?.alt)
  const profile = source==='Instagram' ? /^\/[\w.]{1,30}\/?$/ : /^\/@[\w.]{1,40}\/?$/
  const nav = '[data-e2e="nav-profile"],[data-e2e="profile-icon"],[data-e2e="nav-profile-link"],[data-e2e="side-nav-profile"]'
  const posts = 'article,[role=article],[data-e2e="user-post-item"],[data-e2e="recommend-list-item-container"]'
  const profileName = /^(profil|profile|view profile|lihat profil|my profile|profil saya)$/i
  function profilePath() {
    if (profile.test(location.pathname)) {
      if (source==='Instagram' && document.querySelector('a[href^="/accounts/edit"]')) return location.pathname
      if (source==='TikTok') {
        const edit = '[data-e2e="edit-profile-entrance"],[data-e2e="edit-profile"]'
        if (first(document,edit) || [...document.querySelectorAll('button,[role=button],span,p')].some(node=>
          !node.closest(posts) && /^(edit profile|edit profil|sunting profil|ubah profil)$/i.test(label(node)) &&
          visible(node))) return location.pathname
      }
    }
    for (const link of document.querySelectorAll('a[href]')) {
      if (link.origin!==location.origin || !profile.test(link.pathname) || link.closest(posts) || !shown(link)) continue
      if (link.closest(nav) || link.querySelector(nav) ||
          ((!link.closest('main,[role=main]') || link.closest('nav,[role=navigation],aside')) &&
            profileName.test(label(link)))) {
        return link.pathname
      }
    }
  }

  const favorites = '[data-e2e="user-favorite-item-list"],[data-e2e="user-collect-item-list"],'+
    '[data-e2e="user-favorites-item-list"],[data-e2e="user-collection-item-list"]'
  const grid = '[data-e2e="user-post-item-list"],[data-e2e="user-video-list"],[class*="DivVideoFeed"]'
  const ttLinks = 'a[href*="/video/"],a[href*="/photo/"]'
  const active = node=>node && (node.matches('[aria-selected=true],[aria-current=true],[aria-current=page],[aria-pressed=true],[data-state=active],[data-active=true],.active') ||
    /(?:-|^|\s)(?:Selected|Active)(?:Tab)?\b/.test(node.className))
  const favoriteName = /^(?:favou?rites?|favorit)$/i
  function favoriteTab() {
    const known = first(document,'[data-e2e="favorites-tab"],[data-e2e="favorite-tab"],[data-e2e="collect-tab"],'+
      '[data-e2e="user-favorite-tab"],[data-e2e="user-tab-favorite"],[data-e2e="user-tab-collect"]')
    if (known) return known
    // TikTok also renders the four profile tabs as plain text and SVGs,
    // with no ARIA roles or stable classes. Require the adjacent profile tabs.
    for (const node of document.querySelectorAll('[role=tab],button,[role=button],span,p,div')) {
      if (node.childElementCount>4 || node.matches('[role=tablist]') || !favoriteName.test(label(node)) ||
          node.querySelector('[role=tab],button,[role=button]') ||
          node.closest(posts+',aside,a[href*="/video/"],a[href*="/photo/"]') || !visible(node)) continue
      if (node.closest('[role=tab],[role=tablist],[data-e2e="user-tab"],[class*="Tab"]')) return node
      let row = node.parentElement
      for (let depth=0; row && depth<3 && !row.matches('body,main'); depth++,row=row.parentElement) {
        const names = [...row.children].map(label)
        if (names.some(name=>/^videos?$/i.test(name)) &&
            names.some(name=>/^(postingan ulang|reposts?|disukai|liked)$/i.test(name))) return node
      }
    }
  }
  const card = '[data-e2e="user-post-item"],[data-e2e="user-collect-item"],[data-e2e="user-favorite-item"]'
  const emptyList = /^(?:no (?:videos|favou?rites)|belum ada (?:video|favorit)|tidak ada (?:video|favorit))\b/i
  function favoritePanel() {
    // TikTok can mount a blank Favorites container while Videos is active.
    // Its presence alone must not prevent selecting the real tab.
    return [...document.querySelectorAll(favorites)].find(node=>visible(node) &&
      (first(node,ttLinks+','+card) || emptyList.test(clean(node.textContent))))
  }
  const manual = source==='TikTok' && (mode==='activeProfile' || mode==='manualProfile')
  let takenOver = false
  function watchTakeover() {
    const controller = new AbortController()
    const takeOver = ()=>{ takenOver = true }
    const options = {capture:true,signal:controller.signal}
    for (const event of ['pointerdown','keydown','wheel','touchstart','visibilitychange']) {
      document.addEventListener(event,takeOver,options)
    }
    return ()=>controller.abort()
  }
  if (mode==='discover') {
    const stop = temporary && source==='TikTok' && watchTakeover()
    try { return await discoverProfile() } finally { if (stop) stop() }
  }
  async function discoverProfile() {
    const until = Date.now()+9000
    let opened = false
    do {
      if (takenOver) return {takenOver:true}
      const path = profilePath()
      if (path) {
        // A list already on screen may predate a phone save. Let the worker
        // load a fresh copy without reloading or navigating this tab.
        if (source==='TikTok' && !temporary && profile.test(location.pathname)) {
          const tab = favoriteTab()
          const panel = favoritePanel()
          const favoritesOpen = Boolean(panel || active(tab) ||
            active(tab?.closest('[role=tab],button,[role=button]')))
          const top = favoritesOpen && [...(panel || document).querySelectorAll(ttLinks)].find(link=>
            (panel || tab?.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING) && visible(link))
          return {path,favoritesOpen,firstUrl:top?.href}
        }
        return {path}
      }
      if (!temporary || source!=='TikTok' && !document.hidden) return
      // Some signed-in sidebars expose only a button. Never navigate a
      // user's existing tab or follow a profile control inside a post.
      if (source==='TikTok' && !opened) {
        const button = [...document.querySelectorAll(nav+',button,[role=button],[role=link]')].find(node=>
          node.closest(nav+',nav,aside,[role=navigation]') && !node.closest(posts+',a[href],[disabled],[aria-disabled=true]') &&
          profileName.test(label(node)) && shown(node))
        if (button) {
          opened = true
          button.click()
        }
      }
      await new Promise(resolve=>setTimeout(resolve,400))
    } while (Date.now()<until && (location.href===href ||
      opened && location.origin===new URL(href).origin && profile.test(location.pathname)))
    return
  }

  const unrelated = 'nav,[role=navigation],[data-e2e*="recommend" i],[class*="Recommend"],[class*="Suggested"],[role=feed]'
  const follows = (tab,node)=>!tab || Boolean(tab.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING)
  const rendered = new WeakMap()
  const validId = id=>typeof id==='string' && /^[1-9]\d{14,20}$/.test(id)
  async function tileVideo(tile) {
    const id = tile.getAttribute('data-video-id') || tile.getAttribute('data-item-id') || tile.dataset.id
    if (validId(id)) return {id}
    if (!manual || !globalThis.chrome?.runtime?.sendMessage || takenOver) return
    // Reuse the same single-card resolver as the native Favorite button.
    // Resolve once per rendered tile, never the whole feed or app state.
    const pic = tile.querySelector('img')
    const previous = rendered.get(tile)
    if (previous && previous.pic===pic && (previous.item || Date.now()<previous.retryAt)) return previous.item
    const marker = crypto.randomUUID()
    tile.dataset.lootTiktokTarget = marker
    try {
      const item = await chrome.runtime.sendMessage({action:'tikTokTarget',marker})
      if (tile.isConnected && tile.querySelector('img')===pic && tile.dataset.lootTiktokTarget===marker) {
        const video = validId(item?.id) ? item : undefined
        rendered.set(tile,{pic,item:video,retryAt:Date.now()+2000})
        return video
      }
    } catch { /* A late permalink can still make this tile readable. */ }
    finally {
      if (tile.dataset.lootTiktokTarget===marker) delete tile.dataset.lootTiktokTarget
    }
  }
  async function profileRows(control,root,selected) {
    // TikTok can replace the entire grid on a tab change. Follow DOM order
    // even when the new list mixes normal links and clickable thumbnails.
    const scope = root || control?.closest('main,[role=main]') || document
    const items = [], seen = new Set()
    let firstRow, missing = false
    for (const node of scope.querySelectorAll(':is('+ttLinks+','+card+')')) {
      if ((!root && !follows(control,node)) || node.closest(unrelated)) continue
      const media = node.querySelector('img,video')
      if (!visible(node) && !visible(media)) continue
      const link = node.matches(ttLinks)
      if (!link && (node.closest(ttLinks) || node.querySelector(ttLinks+','+card))) continue
      if (!root && !node.closest(grid+','+card+',[role=tabpanel]') && !media) continue
      let url, video
      if (link) {
        if (!/^https:\/\/(?:(?:www|m)\.)?tiktok\.com\/(?:@[\w.]*\/|share\/)?(?:video|photo)\/[1-9]\d*\/?(?:[?#]|$)/i.test(node.href)) continue
        url = node.href
      } else {
        if (!media || !root && !selected) continue
        video = await tileVideo(node)
        if (!video) { missing = true; break }
        const name = typeof video.author==='string' && /^[\w.]{1,40}$/.test(video.author) ? '@'+video.author : 'share'
        url = 'https://www.tiktok.com/'+name+'/video/'+video.id
      }
      if (seen.has(url) || url.length>2048) continue
      seen.add(url)
      firstRow ||= media || node
      const previewUrl = media?.poster || media?.currentSrc || media?.src || video?.covers?.[0]
      items.push({url,title:clean(video?.title || media?.alt || node.title || node.getAttribute('aria-label')),
        previewUrl:previewUrl?.length<=8192 ? previewUrl : undefined})
      if (items.length===50) break
    }
    const list = root || first(scope,grid)
    const empty = !items.length && !missing && list && emptyList.test(clean(list.textContent))
    const head = items.length ? new URL(items[0].url).pathname : empty ? 'empty' : undefined
    return {items,firstRow,empty:Boolean(empty),head,missing}
  }

  // The secondary Video selector belongs to Favorites only when paired
  // with Collections below the profile tabs. Never click the uploads tab.
  function videoChoice(control) {
    const scope = control.closest('main,[role=main]') || document
    for (const row of scope.querySelectorAll('[role=tablist],[data-e2e*="favorite" i],[class*="Tab"]')) {
      if (row.contains(control) || !follows(control,row) || row.closest(unrelated) || !visible(row)) continue
      const choices = [...row.querySelectorAll('[role=tab],button,[role=button],p,span')].filter(visible)
      if (choices.some(node=>/^(koleksi|collections?)$/i.test(label(node)))) {
        return choices.find(node=>/^(videos?|semua video|all videos)$/i.test(label(node)))
      }
    }
  }

  takenOver = !(temporary && document.hidden || manual && !document.hidden)
  let clicks = 0, retryAt = 0, oldFirst, reason, choseVideos = false
  const actionable = control=>!takenOver && (manual || document.hidden) &&
    !control.closest('a[href],[disabled],[aria-disabled=true]')
  async function favoriteRows() {
    reason = 'profile'
    const account = location.pathname.replace(/\/$/,'').toLowerCase()
    if (!profile.test(account) || profilePath()?.replace(/\/$/,'').toLowerCase()!==account) return
    const dedicated = favoritePanel()
    const tab = favoriteTab()
    if (!tab && !dedicated) { reason = 'tab'; return }
    const control = tab?.closest('[role=tab],button,[role=button]') || tab
    const selected = active(control) || active(tab)
    const off = control?.matches('[aria-selected=false],[aria-pressed=false],[data-state=inactive],[data-active=false]')
    const strip = control?.closest('[role=tablist]') || control?.parentElement
    const otherActive = strip && [...strip.children].some(child=>!child.contains(control) && active(child))
    const panelId = control?.getAttribute('aria-controls')
    const panel = panelId && document.getElementById(panelId)
    const root = selected && visible(panel) ? panel : !off && !otherActive && dedicated
    const videos = control && (selected || root || clicks && !off && !otherActive) && videoChoice(control)
    if (videos && !active(videos) && (videos.getAttribute('aria-selected')==='false' ||
        videos.matches('[data-state=inactive],[data-active=false]'))) {
      reason = 'videos'
      if (!choseVideos && actionable(videos)) {
        choseVideos = true
        videos.click()
      }
      return
    }
    const rows = await profileRows(control,root,selected || active(videos))
    if (location.href!==href) return
    const current = rows.head
    const changed = oldFirst && current && oldFirst!==current
    reason = 'list'
    if (root || selected || active(videos)) {
      // The underline can move before the uploads have been replaced.
      if (!clicks || !oldFirst || changed || root && oldFirst==='empty') return rows
      if (current===oldFirst) reason = 'stale'
      return
    }
    const creator = current?.match(/^\/(@[\w.]+)\/(?:video|photo)\/\d+/)?.[1]
    const switched = oldFirst && oldFirst!=='empty' ? changed : creator && '/'+creator.toLowerCase()!==account
    if (clicks && switched && current!=='empty' && !takenOver && !off && !otherActive) return rows
    reason = 'switch'
    // Give a slowly hydrated profile a final attempt after the initial load.
    if (!control || !actionable(control) || clicks>=3 || Date.now()<retryAt) return
    if (!clicks) oldFirst = current
    clicks++
    retryAt = Date.now()+(clicks===1 ? 1600 : 4000)
    control.click()
  }
  async function snapshot() {
    const items = [], seen = new Set()
    let partial = false
    const add = (link,title,media,author,video=false)=>{
      if (!link || seen.has(link.href) || link.href.length>2048 || !visible(link)) return
      seen.add(link.href)
      const previewUrl = media?.poster || media?.currentSrc || media?.src
      items.push({url:link.href,title:clean(title),author:clean(author),video,
        previewUrl:previewUrl?.length<=8192 ? previewUrl : undefined})
    }
    let scope
    if (source==='YouTube') {
      scope = first(document,'ytd-playlist-video-list-renderer,ytm-playlist-video-list-renderer')
      if (!scope) return
      const rows = scope.querySelectorAll('ytd-playlist-video-renderer,ytm-playlist-video-renderer')
      partial = rows.length>500 || Boolean(first(scope,'ytd-continuation-item-renderer,ytm-continuation-item-renderer'))
      for (const row of rows) {
        const link = first(row,'a#video-title[href],h3 a[href]') || first(row,'a[href*="/watch?"],a[href*="/shorts/"]')
        if (!link) continue
        const list = new URL(link.href).searchParams.get('list')
        if (list && list!=='WL') continue
        add(link,link.title || text(row,'#video-title,h3') || link.textContent,row.querySelector('img'),
          text(row,'#channel-name,ytd-channel-name,a[href^="/@"]'),true)
        if (items.length>=500) break
      }
    } else if (source==='X') {
      scope = first(document,'[data-testid="primaryColumn"]') || first(document,'main,[role=main]')
      if (!scope || window.scrollY>120) return
      for (const row of scope.querySelectorAll('article,[data-testid="tweet"]')) {
        if (row.parentElement?.closest('article,[data-testid="tweet"],blockquote,[data-testid*="quote" i]')) continue
        const time = [...row.querySelectorAll('a[href*="/status/"] time')].find(t=>
          !t.closest('blockquote,[data-testid*="quote" i],[data-testid="tweetText"],div[role=link]'))
        const link = time?.closest('a[href]')
        if (!link) continue
        const own = selector=>[...row.querySelectorAll(selector)].find(node=>
          !node.closest('blockquote,[data-testid*="quote" i],div[role=link]'))
        const media = own('video[poster],[data-testid="tweetPhoto"] img,img[src*="pbs.twimg.com/media/"]')
        add(link,own('[data-testid="tweetText"],[data-testid="noteTweet"]')?.textContent || media?.alt,
          media,'',Boolean(own('video,[data-testid="videoPlayer"]')))
        if (items.length>=50) break
      }
    } else {
      if (source==='TikTok') {
        const rows = await favoriteRows()
        if (!rows) return
        if (rows.missing) { reason = 'links'; return }
        // Switching tabs may scroll away only the header, leaving the first
        // video in view. A genuinely scrolled list cannot set a checkpoint.
        if (window.scrollY>120 && (!manual && !temporary || rows.firstRow?.getBoundingClientRect().bottom<0)) {
          reason = 'position'
          return
        }
        if (rows.items.length || rows.empty) return {href,items:rows.items,empty:rows.empty,partial:false}
        return
      }
      scope = first(document,'main,[role=main]')
      if (!scope || window.scrollY>120) return
      for (const link of scope.querySelectorAll('a[href*="/p/"],a[href*="/reel/"],a[href*="/reels/"]')) {
        const img = link.querySelector('img')
        if (!img && !link.querySelector('video')) continue
        add(link,img?.alt || link.title || link.getAttribute('aria-label'),img || link.querySelector('video'))
        if (items.length>=50) break
      }
    }
    const empty = !items.length && /(?:no (?:saved posts|bookmarks|favorites|videos)|belum ada (?:postingan tersimpan|markah|favorit|video)|playlist ini kosong|playlist is empty|save posts for later|save posts to read later)/i.test(clean(scope.textContent))
    if (items.length || empty) return {href,items,empty,partial}
  }

  // Wait for hydration and two stable snapshots. Never scroll or reload.
  const deadline = Date.now() + (manual ? 20000 : 12000)
  let previous
  const stop = watchTakeover()
  try {
    do {
      if (location.href !== href) {
        // A profile can update the query or hash when switching tabs.
        const before = new URL(href)
        if (!clicks || takenOver || location.origin!==before.origin || location.pathname!==before.pathname) {
          return {href,changed:true}
        }
        href = location.href
        previous = undefined
      }
      const result = await snapshot()
      if (result) {
        const signature = result.items.map(item=>item.url).join('\n')
        if (previous===signature) {
          if (mode==='manualProfile' && temporary && !takenOver && !document.hidden) result.returnFocus = true
          return result
        }
        previous = signature
      } else previous = undefined
      await new Promise(resolve=>setTimeout(resolve,450))
    } while (Date.now()<deadline)
    return {href,unreadable:true,reason}
  } finally {
    stop()
  }
}
