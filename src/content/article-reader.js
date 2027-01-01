// Injected on demand into the active document. Keep the script safe to inject
// again for a refresh, with no retained page references or DOM changes.
function extractArticle(doc, href) {
  if (!doc?.body || typeof href !== 'string' || !URL.canParse(href)) return null
  const url = new URL(href)
  if (!['http:','https:'].includes(url.protocol) || url.username || url.password) return null

  const skip = [
    'nav,aside,footer,form,input,textarea,select,button,dialog,iframe,object,embed',
    'script,style,link,template,noscript,svg,canvas,video,audio',
    '[hidden],[inert],[aria-hidden="true" i],[contenteditable]:not([contenteditable="false" i])',
    '[role="navigation"],[role="banner"],[role="contentinfo"],[role="complementary"]',
    '[role="form"],[role="search"],[role="dialog"],[role="button"],[role="toolbar"]',
    '[role="comment"],[itemprop~="comment"],[itemtype$="/Comment"],[data-testid*="comment" i]'
  ].join(',')
  const noise = /(?:^|[\s_-])(?:nav|navbar|navigation|comments?(?:section|list|thread)?|disqus|replies|related|recommended|sidebar|newsletter|social-share|share-buttons|breadcrumbs?|pagination|advertisement|ad-slot)(?:$|[\s_-])/i
  function ignored(node,code = false) {
    if (node.matches(skip)) return true
    // A layout class such as "has-sidebar" describes the page, not the
    // sidebar. Syntax highlighters also use "comment" for code tokens.
    if (!code && !node.matches('html,body,main,[role="main"]') &&
        noise.test(node.id + ' ' + String(node.className).replace(/\bhas[-_]\S+/gi,''))) return true
    const style = doc.defaultView?.getComputedStyle(node) || node.style
    return style?.display === 'none' || style?.visibility === 'hidden' || style?.contentVisibility === 'hidden'
  }
  function eligible(node) {
    for (let el = node; el; el = el.parentElement) if (ignored(el)) return false
    return true
  }

  const main = [...doc.querySelectorAll('main,[role="main"]')].find(eligible) || doc.body
  const article = 'article,[role="article"]'
  const bodySelector = '[itemprop~="articleBody"],.entry-content,.post-content,.article-body'
  const prose = 'p,pre,blockquote'
  // A title or paragraph in an embedded recommendation belongs to that
  // article, even when it appears before the actual heading of the page.
  function owned(root,selector) {
    const owner = root.closest(article)
    return [...root.querySelectorAll(selector)].filter(el=>
      el.closest(article) === owner &&
      (main !== doc.body || owner || !el.closest('header')))
  }
  function hasProse(root) {
    return owned(root,prose).some(el=>el.textContent.trim() && eligible(el))
  }
  function storySections(root) {
    return owned(root,bodySelector).filter(el=>
      eligible(el) && (!el.querySelector(article) || hasProse(el)))
  }
  const mainHeading = owned(main,'h1').find(eligible)
  const mainSections = storySections(main)
  const candidates = [...main.querySelectorAll(article)].filter(el=>
    !el.parentElement.closest(article) && eligible(el))
  // Some pages use <main> for the story and <article> only for a related
  // card. Prefer an explicit story body or the page's own heading and prose.
  let scope = main
  if (candidates.length && !mainSections.length) {
    const primary = candidates.filter(el=>
      el.matches('[itemprop~="articleBody"]') || owned(el,'h1,[itemprop~="articleBody"]').some(eligible))
    const pageStory = candidates.length === 1 && mainHeading &&
      !primary.length && !candidates[0].matches(bodySelector) &&
      !storySections(candidates[0]).length && hasProse(main)
    if (candidates.length > 1 && primary.length !== 1) return null
    if (!pageStory) scope = primary[0] || candidates[0]
  }
  const sections = scope === main ? mainSections : storySections(scope)
  const body = sections.length === 1 ? sections[0] : scope
  if (!eligible(body)) return null
  const clean = value => (value || '').replace(/\s+/g,' ').trim()
  function titleText(node) {
    if (node.nodeType === 3) return node.data
    if (node.nodeType !== 1 || ignored(node)) return ''
    return node.localName === 'br' ? ' ' : Array.from(node.childNodes,titleText).join('')
  }
  const heading = scope === main ? mainHeading : owned(scope,'h1').find(eligible) || mainHeading
  const title = (clean(heading && titleText(heading)) ||
    clean(doc.head?.querySelector('meta[property="og:title"]')?.content) || clean(doc.title)).slice(0,4096)

  const blocks = []
  let parts = []
  let lastList
  let characters = 0
  let lines = 0
  let hasContent = false
  function flush(type, owner) {
    if (!parts.length) return
    const raw = parts.join('')
    parts = []
    const text = type === 'code' ? raw.replace(/^\r?\n|\r?\n$/g,'') : clean(raw)
    if (!text.trim()) return
    if (type === 'heading' && owner === heading) return
    characters += text.length
    if (characters > 1024 * 1024 || ++lines > 10000) throw RangeError('Article too large')
    if (type !== 'heading') hasContent = true
    if (type === 'list') {
      const parent = owner.parentElement
      if (parent !== lastList) blocks.push({type,ordered:parent.localName === 'ol',items:[]})
      blocks.at(-1).items.push(text)
      lastList = parent
    } else {
      lastList = undefined
      if (type === 'heading') blocks.push({type,level:Number(owner.localName[1]),text})
      else blocks.push({type,text})
    }
  }

  const containers = 'div,section,article,main,header,figure,figcaption,p,ol,ul,dl,dt,dd,table,tr,hr,address'
  function visit(node,type,owner) {
    if (node.nodeType === 3) {
      parts.push(node.data)
      return
    }
    if (node.nodeType !== 1 || ignored(node,type === 'code')) return
    const tag = node.localName
    if (tag === 'br') {
      if (type === 'code') parts.push('\n')
      else if (type === 'paragraph') flush(type,owner)
      else parts.push(' ')
      return
    }
    if (tag === 'header' && main === doc.body && !node.closest(article)) return
    if (node.matches(article)) return
    let next
    if (type !== 'code') {
      if (tag === 'pre' || (tag === 'code' && node.parentElement === body)) next = 'code'
      else if (tag === 'li') next = 'list'
      else if (tag === 'blockquote') next = 'quote'
      else if (/^h[1-6]$/.test(tag)) next = 'heading'
      else if (type === 'paragraph' && node.matches(containers)) next = 'paragraph'
      else if (tag === 'td' || tag === 'th' || node.matches(containers)) parts.push(' ')
    }
    if (next) flush(type,owner)
    for (const child of node.childNodes) visit(child,next || type,next ? node : owner)
    if (next) flush(next,node)
  }

  // On unstructured pages require prose or code rather than copying UI text.
  if (body === doc.body && !hasProse(body)) return null
  for (const child of body.childNodes) visit(child,'paragraph',body)
  flush('paragraph',body)
  return hasContent ? {url:url.href,title,blocks} : null
}
