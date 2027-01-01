// Match the original card before the menu moves focus into a portal.
const pendingThreadsProbes = new Set()
const threadsControls = 'button,[role="button"],[role="menuitem"],[tabindex="0"],svg[aria-label],svg[role="img"]'
function threadsControlAt(node) {
  return node.closest('button,[role="button"],[role="menuitem"]') || node.closest(threadsControls)
}
function threadsLabel(el) {
  return (el.getAttribute('aria-label') || el.getAttribute('title') ||
    el.querySelector('svg[aria-label]')?.getAttribute('aria-label') ||
    el.querySelector('svg title')?.textContent || el.textContent || '').trim()
}
function threadsSaveControl(el) {
  return /^(save|simpan|bookmark)(?: (?:post|thread|postingan|utas))?$/i.test(threadsLabel(el))
}
function threadsProbe(opener, primary, timeout = 5000) {
  const selector = 'article,[role="article"],[data-pressable-container],[aria-posinset]'
  const card = opener.closest(selector)
  const page = location.href
  function target() {
    if (!card?.isConnected || location.href !== page) return
    const posts = new Map()
    for (const a of card.querySelectorAll('a[href]')) {
      if (a.closest(selector) !== card || a.closest('blockquote,[hidden],[aria-hidden="true"]')) continue
      const post = parsePost(a.href,'Threads')
      if (post) posts.set(post.key,post)
    }
    if (posts.size === 1) return posts.values().next().value
    if (!posts.size && card === primary) return parsePost(page,'Threads')
  }
  const initial = target()
  let used = false
  let cancel = () => { used = true }
  return {
    currentPost: target,
    cancel: () => cancel(),
    select(node, menuRow) {
      if (used) return null
      used = true
      const row = menuRow || node.closest('button,[role="button"],[role="menuitem"]') || node
      const inline = !menuRow && (row === opener || !row.closest('[role="menu"],[role="dialog"]'))
      if (!row.isConnected || !card?.contains(opener) || (inline && (row !== opener || row.closest(selector) !== card)) ||
          row.closest('[data-loot-action],[aria-disabled="true"],[hidden],:disabled') ||
          row.getAttribute('aria-pressed') === 'true' || !threadsSaveControl(row) ||
          !initial || target()?.key !== initial.key) return null
      const controls = () => [...card.querySelectorAll(threadsControls)].filter(el =>
        el.closest(selector) === card && !el.closest('[data-loot-action],[hidden],blockquote'))
      const bookmark = inline ? row : controls().find(el =>
        el.closest(selector) === card && !el.closest('[data-loot-action],[hidden]') &&
        el.getAttribute('aria-pressed') !== 'true' && threadsSaveControl(el))
      const reversed = el => /^(unsave|saved|tersimpan|batal(?:kan)? simpan|hapus dari tersimpan|remove from saved|hapus dari simpanan|hapus dari item tersimpan|remove bookmark)$/i.test(threadsLabel(el))
      const wasSaved = controls().some(reversed)
      return new Promise(resolve => {
        const finish = value => {
          pendingThreadsProbes.delete(cancel)
          clearTimeout(timer)
          observer.disconnect()
          resolve(value)
        }
        cancel = () => finish(null)
        pendingThreadsProbes.add(cancel)
        const observer = new MutationObserver(changes => {
          if (target()?.key !== initial.key) return cancel()
          let saved = false
          for (const change of changes) {
            for (const node of change.type === 'characterData' ? [change.target] : change.addedNodes) {
              const element = node.nodeType === 1 ? node : node.parentElement
              const live = '[role="status"],[role="alert"],[aria-live="polite"],[aria-live="assertive"]'
              const status = element?.closest(live) || element?.querySelector(live)
              if (!status || status.closest(selector+', [hidden],[aria-hidden="true"],[data-loot-toast]')) continue
              const label = status.textContent.trim()
              if (/^(couldn't save|failed to save|gagal menyimpan)/i.test(label)) return cancel()
              if (/^(saved|post saved|tersimpan|disimpan|postingan (?:berhasil )?disimpan)[.!]?(?:\s*(?:undo|urungkan|lihat))?$/i.test(label)) saved = true
            }
          }
          if ((!wasSaved && controls().some(reversed)) ||
              (bookmark?.isConnected && bookmark.closest(selector) === card &&
              bookmark.getAttribute('aria-pressed') === 'true')) {
            return finish(initial)
          }
          if (saved && pendingThreadsProbes.size > 1) {
            for (const abort of pendingThreadsProbes) abort()
          } else if (saved) finish(initial)
        })
        const timer = setTimeout(cancel, timeout)
        observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['aria-label','aria-pressed','title']})
      })
    }
  }
}

const threadsCards = 'article,[role="article"],[data-pressable-container],[aria-posinset]'
function threadsPostDetails(card,url) {
  const messageSelector = '[data-lexical-text="true"],[dir="auto"],[data-testid="post_message"]'
  const textOf = node => (node.innerText || node.textContent || '').replace(/\s+/g,' ').trim()
  function belongsToCard(node) {
    const owner = node.closest(threadsCards)
    return (!owner || owner === card) && !node.closest('blockquote,[role="menu"],[hidden],[aria-hidden="true"],[inert]')
  }
  const author = threadsAuthor(url)
  const tags = new Set()
  const stamp = [...card.querySelectorAll('a[href]')].find(a => a.href && parsePost(a.href, 'Threads')?.url === url)
  for (const a of card.querySelectorAll('a[href],[data-topic]')) {
    if (!belongsToCard(a) || a.closest('blockquote')) continue
    const label = textOf(a)
    const path = (a.pathname || '').replace(/\/$/, '')
    const beforeTime = stamp && (a.compareDocumentPosition(stamp) & Node.DOCUMENT_POSITION_FOLLOWING)
    if (label && label.length <= 80 && (a.hasAttribute('data-topic') ||
        (identify(a.href) === 'Threads' && (/^\/(?:topic|tag|hashtag|topics)(?:\/|$)/i.test(path) ||
        (path === '/search' && (beforeTime || label.startsWith('#') || new URL(a.href).searchParams.has('serp_type'))))))) tags.add(label)
  }
  const parts = []
  const messages = card.querySelectorAll(messageSelector)
  for (const node of messages.length ? messages : [card]) {
    if (!belongsToCard(node) || node.closest('button,[role="button"],a,[role="link"],time')) continue
    const copy = node.cloneNode(true)
    copy.querySelectorAll('time,button,[role="button"],blockquote,article,[role="article"],[data-pressable-container],a[href*="/post/"],[data-topic]').forEach(el => el.remove())
    for (const a of copy.querySelectorAll('a')) {
      if (tags.has(textOf(a)) || '@' + textOf(a) === author || textOf(a) === author) a.remove()
    }
    const text = textOf(copy)
    if (tags.has(text) || text === author || '@' + text === author || /^\d+\s*(jam|menit|detik|hari|h|m|s|d|j)( ago| lalu)?$/i.test(text)) continue
    if (text && !parts.some(part => part.includes(text))) parts.push(text)
  }
  const title = excerptText(parts.join(' '))
  for (const tag of title.match(/#[\p{L}\p{N}_]+/gu) || []) tags.add(tag)
  return { url, title, tags: [...tags] }
}
