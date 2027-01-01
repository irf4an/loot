// Only the service worker requests a scan, and only for its own Saved tab.
const saveLabelPattern = /^(?:(?:you )?saved|anda simpan|disimpan|tersimpan)(?=\b|\d)\s*/i
const saveMonths = [
  'jan january januari', 'feb february februari', 'mar march maret', 'apr april',
  'may mei', 'jun june juni', 'jul july juli', 'aug august agu agt agustus',
  'sep sept september', 'oct october okt oktober', 'nov november', 'dec december des desember'
]

// Only call this for a Save label or an explicit saved-time attribute.
// Keep local calendar dates in local time, including across New Year.
function parseSaveTime(value, now) {
  const text = (value || '').trim().toLowerCase().replace(/\s+/g, ' ')
    .replace(saveLabelPattern, '').replace(/^(?:on |pada (?:tanggal )?|tanggal |[·•:]\s*)/, '')
  if (/^(?:\d{10}|\d{13})$/.test(text)) return Number(text) * (text.length === 10 ? 1000 : 1)
  if (/^\d{4}-\d\d-\d\d[t ]\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:z|[+-]\d\d:?\d\d)?$/.test(text)) {
    const ms = Date.parse(text)
    if (Number.isFinite(ms)) return ms
  }
  if (/^(just now|baru saja|barusan)$/.test(text)) return now
  const relative = text.match(/^(\d+)\s*(seconds?|secs?|s|detik|dtk|minutes?|mins?|m|menit|mnt|hours?|hrs?|h|jam|j|days?|d|hari|weeks?|w|minggu)(?: ago| yang lalu| lalu)?$/)
  if (relative) {
    const unit = relative[2]
    const seconds = /^(w|minggu)/.test(unit) ? 604800
      : /^(?:d|days?|hari)$/.test(unit) ? 86400
      : /^(h|j)/.test(unit) ? 3600
      : /^m/.test(unit) ? 60 : 1
    return now - Number(relative[1]) * seconds * 1000
  }

  const time = text.match(/(?:,? (?:at |pukul |jam )?)(\d{1,2})[:.](\d\d)(?:\s*(am|pm))?$/)
  let hour = Number(time?.[1] || 0)
  const minute = Number(time?.[2] || 0)
  if (hour > 23 || minute > 59 || (time?.[3] && (hour < 1 || hour > 12))) return
  if (time?.[3]) hour = hour % 12 + (time[3] === 'pm' ? 12 : 0)
  const date = time ? text.slice(0, time.index) : text
  const today = new Date(now)
  if (/^(today|hari ini|yesterday|kemarin)$/.test(date)) {
    if (/^(yesterday|kemarin)$/.test(date)) {
      if (!time) return
      today.setDate(today.getDate() - 1)
    }
    return today.setHours(hour, minute, 0, 0)
  }
  const iso = date.match(/^(\d{4})-(\d\d)-(\d\d)$/)
  const named = date.match(/^(?:(\d{1,2}) ([a-z]+)|([a-z]+) (\d{1,2}))(?:,? (\d{4}))?$/)
  if (!iso && !named) return
  const month = iso ? Number(iso[2]) - 1 : saveMonths.findIndex(names => names.split(' ').includes(named[2] || named[3]))
  const day = Number(iso?.[3] || named?.[1] || named?.[4])
  const year = Number(iso?.[1] || named?.[5] || today.getFullYear())
  const result = new Date(year, month, day, hour, minute)
  if (result.getMonth() !== month || result.getDate() !== day) return
  if (!iso && !named[5] && result > now && month > today.getMonth()) result.setFullYear(year - 1)
  return result.getTime()
}

function facebookSavedTime(card, now) {
  const explicit = '[data-saved-at],[data-saved-time],[data-testid="saved_time"]'
  const excluded = '[hidden],[aria-hidden="true"],[data-ad-preview="message"],[data-ad-comet-preview="message"],[data-ad-rendering-role="story_message"],h2,h3,h4,[role="heading"],blockquote'
  const nodes = [card, ...card.querySelectorAll(explicit + ',time,abbr,[aria-label],[title],span,div,small,p')]
  for (const node of nodes) {
    if (node.closest(excluded)) continue
    const marked = node.matches(explicit)
    const labels = [node.getAttribute('aria-label'), node.getAttribute('title'), node.textContent.trim()]
    const label = labels.find(value => value && value.length <= 160 && saveLabelPattern.test(value))
    // A generic time element on a post can be its publication time.
    if (!marked && (!label || node.querySelector('a[href]') ||
        (node.closest('a[href]') && !node.matches('time,abbr,[data-utime]')))) continue
    const stamp = node.matches('time,abbr,[data-utime]') ? node : node.querySelector('time,abbr,[data-utime]')
    if (stamp && stamp !== node && (stamp.closest(excluded) ||
        node.querySelectorAll('time,abbr,[data-utime]').length > 1)) continue
    const parts = label?.split(/\s*[·•]\s*/)
    const suffix = label?.replace(saveLabelPattern, '').trim()
    const values = [node.dataset.savedAt, node.dataset.savedTime, stamp?.getAttribute('datetime'),
      stamp?.dataset.utime, stamp?.title, stamp?.getAttribute('aria-label'), stamp?.textContent,
      label, parts?.length > 1 && parts.at(-1), ...(marked || suffix === '' ? labels : [])]
    for (const value of values) {
      if (!value) continue
      const ms = parseSaveTime(value, now)
      if (ms != null) return ms
    }
  }
}

const savedCards = 'article,[role="article"],[role="listitem"],li,[data-testid="saved_item"]'

// A plain-div row can link its thumbnail and caption to a Reel, then link
// "Saved from [author's post]" to a different ID. Require the source line
// inside the same wrapper. Row order or matching captions alone are unsafe.
function savedWrapper(node) {
  const keys = new Set()
  let video = false
  let source = false
  for (const anchor of node.querySelectorAll('a[href]')) {
    const link = parsePost(anchor.href, 'Facebook')
    if (!link) continue
    keys.add(link.key)
    if (keys.size > 2) return false
    if (isFacebookVideo(link)) video = true
    if (link.kind !== 'post') continue
    const label = (anchor.innerText || anchor.textContent || anchor.getAttribute('aria-label') || '').trim()
    if (facebookSourceAuthor(label) || /^(view post|lihat postingan|buka postingan)$/i.test(label)) source = true
    for (let parent = anchor.parentElement; parent && parent !== node; parent = parent.parentElement) {
      if (/^(?:saved from|disimpan dari)\s/i.test(parent.textContent.trim())) {
        source = true
        break
      }
    }
  }
  if (keys.size <= 1) return true
  if (!video || !source || node.querySelector(savedCards)) return false
  // Separate plain rows can also share a list wrapper. Do not join two
  // independently timestamped saves or two independent action menus.
  const times = '[data-saved-at],[data-saved-time],[data-testid="saved_time"],time,[data-utime]'
  const menus = '[aria-haspopup="menu"],[aria-label="More options" i],[aria-label="Opsi lainnya" i]'
  return node.querySelectorAll(times).length < 2 && node.querySelectorAll(menus).length < 2
}

function savedCard(anchor, root, wrappers) {
  let card = anchor
  for (let node = anchor.parentElement; node && node !== root; node = node.parentElement) {
    if (node.matches('nav,main,[role="list"],[role="feed"],[role="main"]')) break
    if (!wrappers.has(node)) wrappers.set(node, savedWrapper(node))
    if (!wrappers.get(node)) break
    card = node
  }
  return card
}

function facebookSavedItems(root) {
  const now = Date.now()
  const ignored = 'nav,aside,[role="navigation"],[role="complementary"],[role="dialog"],[hidden],[aria-hidden="true"],[data-pagelet*="Suggestions"]'
  const wrappers = new WeakMap()
  const rows = new Map()
  for (const anchor of root.querySelectorAll('a[href]')) {
    if (anchor.closest(ignored)) continue
    const link = parsePost(anchor.href, 'Facebook')
    if (!link) continue
    const card = anchor.closest(savedCards) || savedCard(anchor, root, wrappers)
    if (!root.contains(card)) continue
    if (!rows.has(card)) rows.set(card, [])
    rows.get(card).push({ anchor, link })
  }

  const items = new Map()
  for (const [card, entries] of rows) {
    const { link } = entries.find(entry => entry.link.kind === 'post') || entries[0]
    const identity = facebookIdentity(card, link.url, true)
    const videoLink = entries.some(entry => isFacebookVideo(entry.link))
    const sourceAuthor = videoLink && entries.filter(entry => entry.link.kind === 'post')
      .map(({anchor}) => facebookSourceAuthor(anchor.textContent)).find(Boolean)
    const author = identity.author || sourceAuthor || ''
    const group = identity.group
    const caption = card.querySelector('[data-ad-preview="message"],[data-ad-comet-preview="message"],[data-ad-rendering-role="story_message"]')
    const heading = [...card.querySelectorAll('h2,h3,h4,[role="heading"],[data-ad-rendering-role="story_title"]')]
      .find(node => !node.querySelector('a[href]') || entries.some(entry => node.contains(entry.anchor)))
    const usable = text => text && (!author || (cleanFacebookName(text) !== author && facebookSourceAuthor(text) !== author)) && (!group || cleanFacebookName(text) !== group) &&
      !/^(?:view post|view video|watch video|open|buka|tonton video|lihat video|lihat postingan|saved from .+|disimpan dari .+)$/i.test(text)
    const headline = cleanFacebookText(heading?.textContent)
    const labels = entries.map(({anchor}) => anchor.innerText || anchor.textContent || anchor.getAttribute('aria-label'))
    const alt = cleanFacebookText(entries.map(({anchor}) => anchor.querySelector('img[alt]')?.alt).find(Boolean))
    const title = cleanFacebookText(caption?.innerText || caption?.textContent) || [headline, ...labels]
      .map(cleanFacebookText)
      .filter(usable)
      .sort((a, b) => b.length - a.length)[0] || (usable(alt) ? alt : '')
    const media = entries.filter(entry => entry.link.kind === 'media' || isFacebookVideo(entry.link)).map(entry => entry.link.url)
    const item = items.get(link.key) || { url: link.url, title: '', media: [] }
    item.savedAt ??= facebookSavedTime(card, now)
    item.author ||= author
    item.group ||= group
    if (usable(headline) && headline.length <= 110 && (!title.startsWith(headline) || title === headline)) item.headline ||= headline
    if (title.length > item.title.length) item.title = title
    item.media = [...new Set([...item.media, ...media])]
    const player = postPlayer(card)
    if (videoLink || player) item.video = savedVideo(card,player,item.video)
    if (!item.video && !item.image) mergeSavedImage(item,postImage(card))
    items.set(link.key, item)
    if (items.size >= savedLimit) break
  }
  return items
}

function threadsSavedItems(root) {
  const items = new Map()
  const cards = new Map()
  for (const anchor of root.querySelectorAll('a[href*="/post/"]')) {
    if (anchor.closest('nav,aside,blockquote,[role="navigation"],[role="dialog"],[role="menu"],[hidden],[inert],[aria-hidden="true"]')) continue
    const link = parsePost(anchor.href, 'Threads')
    if (!link) continue
    let card = anchor.closest(threadsCards)
    const timestamp = Boolean(anchor.querySelector('time') || anchor.closest('time'))
    if (!card && timestamp) {
      // Unlabelled rows still expose their permalink on the timestamp.
      for (let node = anchor.parentElement; node && node !== root; node = node.parentElement) {
        if (node.querySelectorAll('a[href*="/post/"] time').length > 1) break
        // Static HTML may contain the profile, text and timestamp before
        // the action bar is rendered. Require the profile to match the post.
        const profile = new URL(link.url).pathname.split('/post/')[0]
        const hasOwner = [...node.querySelectorAll('a[href*="/@"]')].some(a=>
          identify(a.href) === 'Threads' && a.pathname.replace(/\/$/,'') === profile)
        if ((node.querySelector('button,[role="button"]') || hasOwner) && node.querySelector('[dir="auto"]')) {
          card = node
          break
        }
      }
    }
    if (!card || !root.contains(card)) continue
    const current = cards.get(card)
    if (!current || (timestamp && !current.timestamp)) cards.set(card,{link,timestamp})
    else if (timestamp === current.timestamp && current.link.key !== link.key) current.ambiguous = true
  }
  for (const [card,{link,ambiguous}] of cards) {
    if (ambiguous || items.has(link.key)) continue
    // A quoted card may expose its own permalink and author.
    let nested = false
    for (let p = card.parentElement; p && p !== root; p = p.parentElement) {
      if (cards.has(p)) { nested = true; break }
    }
    if (nested) continue
    const item = threadsPostDetails(card,link.url)
    const player = postPlayer(card)
    if (player) item.video = savedVideo(card,player)
    else mergeSavedImage(item,postImage(card,link.url))
    const saved = card.dataset.savedAt || card.dataset.savedTime
    if (saved) item.savedAt = parseSaveTime(saved, Date.now())
    items.set(link.key,item)
    if (items.size >= savedLimit) break
  }
  return items
}

function threadsSavedRoot(page = document) {
  const roots = [...page.querySelectorAll('main,[role="main"]')].filter(el => !el.closest('[hidden],[aria-hidden="true"]'))
  const root = roots.length === 1 ? roots[0] : page.body
  if (!root) return
  // Only use a Saved column in multi-column layouts. Never scan a nearby feed.
  const columns = [...root.querySelectorAll('[role="feed"],[role="region"],section,main,[role="main"]')]
    .filter(el => !el.closest('[hidden],[aria-hidden="true"],nav,aside,' + threadsCards))
  const saved = columns.reverse().find(el => el.querySelectorAll('[role="feed"]').length <= 1 &&
    /^(saved(?: posts)?|tersimpan|disimpan|postingan tersimpan)$/i.test(
      (el.getAttribute('aria-label') || el.querySelector('h1,h2,[role="heading"]')?.textContent || '').trim()))
  if (saved) return saved
  if (roots.length > 1 || columns.filter(el => el.matches('[role="feed"]')).length > 1 ||
      columns.filter(el => el.matches('section,[role="region"]') && el.querySelector('a[href*="/post/"]') &&
        !el.parentElement.closest('section,[role="region"]')).length > 1) return
  if (root === page.body && !root.querySelector('h1,[role="heading"],[role="feed"],[data-pressable-container]')) return
  const heading = root.querySelector('h1,[role="heading"]')
  if (/^(for you|following|untuk anda|mengikuti|home|beranda)$/i.test(heading?.textContent.trim())) return
  return root
}

function threadsSavedEmpty(root) {
  if (root.querySelector('a[href*="/post/"],[aria-busy="true"],[role="progressbar"]')) return false
  return /(?:no saved (?:threads|posts)|haven.t saved (?:anything|any posts)|nothing saved|belum (?:ada (?:utas|postingan) (?:yang )?(?:di|ter)simpan|menyimpan apa pun))/i.test(root.textContent)
}

async function collectSaved(scan, source, isSaved) {
  const threads = source === 'Threads'
  let items = new Map()
  const start = Date.now()
  let previousCount = 0
  let unchanged = 0
  let empty = false
  while (Date.now() - start < 15000) {
    if (!isSaved(location.href)) throw Error('Halaman Tersimpan berubah.')
    if (scan.stopped) throw Error('Pengecekan dibatalkan.')
    if (document.querySelector('form[action*="/login"] input[type="password"],input[name="pass"]') ||
        (threads && document.querySelector('input[type="password"]'))) {
      throw Error('Login ke ' + source + ' di profil ini, lalu cek lagi.')
    }
    const root = threads ? threadsSavedRoot() : document.querySelector('[role="main"],main')
    if (root) {
      const visible = threads ? threadsSavedItems(root) : facebookSavedItems(root)
      for (const [key,item] of visible) {
        const prior = items.get(key)?.video
        if (prior) item.video = mergeSavedVideo(item.video,prior)
        else mergeSavedImage(item,items.get(key))
      }
      // New rows may render above the first batch. Preserve their DOM order
      // until scrolling starts, then append rows from the virtualised list.
      if (!scan.scrolled && visible.size) {
        for (const [key, item] of visible) item.savedAt ??= items.get(key)?.savedAt
        items = visible
      }
      for (const [key, item] of visible) {
        if (items.size >= savedLimit) break
        item.savedAt ??= items.get(key)?.savedAt
        items.set(key, item)
      }
      empty = /(?:you (?:haven.t|have not) saved (?:any|anything)|no saved items|nothing saved|belum ada (?:item|postingan) (?:yang )?disimpan|tidak ada item tersimpan|belum menyimpan apa pun)/i.test(root.textContent)
      if (threads) empty = !items.size && threadsSavedEmpty(root)
      if (items.size >= savedLimit || (empty && !items.size && Date.now() - start > 1500)) break
      if (items.size) {
        unchanged = previousCount === items.size ? unchanged + 1 : 0
        previousCount = items.size
        const busy = root.querySelector('[aria-busy="true"],[role="progressbar"]')
        if (unchanged >= 3 && !busy) break
        // Some layouts scroll the main column and others the window.
        let scroll = root
        while (scroll && !(scroll.scrollHeight > scroll.clientHeight && /auto|scroll/.test(getComputedStyle(scroll).overflowY))) {
          scroll = threads ? scroll.parentElement : null
        }
        scroll ||= document.scrollingElement
        if (scroll && !scan.visibleOnly && scroll.scrollHeight > scroll.clientHeight) {
          // Let the first screen settle before moving down the list.
          if (unchanged >= 1 || scan.scrolled) {
            scroll.scrollTop = scroll.scrollHeight
            scan.scrolled = true
          }
        }
      }
    }
    await new Promise(resolve => setTimeout(resolve, 750))
  }
  if (scan.stopped || !isSaved(location.href)) throw Error('Pengecekan dibatalkan.')
  if (!items.size && !empty) throw Error('Daftar Tersimpan belum terbaca. Periksa ' + source + ' lalu cek lagi.')
  const blocked = new Set()
  const ready = await completeSavedPreviews([...items.values()],blocked)
  if (scan.stopped || !isSaved(location.href)) throw Error('Pengecekan dibatalkan.')
  return {items:ready,empty:!items.size && empty,...(blocked.size && {blocked:[...blocked]})}
}

if (identify(location.href)) {
  const source = identify(location.href)
  const isSaved = source === 'Threads' ? isThreadsSaved : isFacebookSaved
  let scan
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (message.action === 'stop' + source + 'Saved' && scan) scan.stopped = true
    if (message.action === 'pauseSavedScroll' && scan) scan.visibleOnly = true
    if (message.action !== 'read' + source + 'Saved' || !isSaved(location.href)) return
    scan = {visibleOnly:message.visibleOnly}
    collectSaved(scan,source,isSaved).then(reply, error => reply({error: error.message}))
    return true
  })
}
