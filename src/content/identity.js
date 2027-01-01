// Shared by native Save and the Saved list. Keep author, group and caption
// separate even when Facebook places the group above the author's name.
function facebookIdentity(card, postURL, saved = false) {
  const ignored = '[hidden],[aria-hidden="true"],[role="menu"],blockquote,[data-comment-id],form,' +
    '[data-ad-preview="message"],[data-ad-comet-preview="message"],[data-testid="post_message"],[data-ad-rendering-role="story_message"]'
  const own = node => {
    const owner = node.closest('article,[role="article"],[data-pagelet^="FeedUnit"],[data-testid="saved_item"]')
    return (!owner || owner === card || !card.contains(owner)) && !node.closest(ignored)
  }
  const nameOf = node => {
    const copy = node.cloneNode(true)
    copy.querySelectorAll('button,[role="button"],svg,time,abbr,[hidden],[aria-hidden="true"]').forEach(child => child.remove())
    return cleanFacebookName(copy.textContent.trim() || node.getAttribute('aria-label'))
  }
  const pageGroup = facebookGroupId(location.href)
  const groupId = facebookGroupId(postURL) || (pageGroup !== 'feed' ? pageGroup : '')
  const caption = card.querySelector('[data-ad-preview="message"],[data-ad-comet-preview="message"],[data-ad-rendering-role="story_message"]')
  let group = ''
  let author = ''
  let secondary = ''
  for (const a of card.querySelectorAll('a[href]')) {
    if (!own(a) || identify(a.href) !== 'Facebook' || parsePost(a.href, 'Facebook')) continue
    if (!saved && caption && (caption.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING)) continue
    const path = new URL(a.href).pathname
    const id = facebookGroupId(a.href)
    if (id && /^\/groups\/[^/]+\/?$/.test(path)) {
      if (!groupId || groupId === id) group ||= nameOf(a)
      continue
    }
    const member = /^\/groups\/[^/]+\/user\/[^/]+\/?$/.test(path)
    if (!member && !/^\/(?:profile\.php|people\/[^/]+\/\d+|[\w.]+)\/?$/.test(path)) continue
    if (/^\/(?:saved|groups|watch|reel|photo|friends|help|marketplace|share|hashtag|search|stories)\/?$/i.test(path)) continue
    if (member || a.closest('[data-ad-rendering-role="profile_name"],[data-ad-rendering-role="story_subtitle"],h2,h3,h4,[role="heading"],strong') || a.querySelector('strong')) {
      author ||= nameOf(a)
    } else if (saved || group || path === '/profile.php') {
      secondary ||= nameOf(a)
    }
  }
  for (const node of card.querySelectorAll('[data-ad-rendering-role="group_name"],[data-ad-rendering-role="profile_name"],[rel="author"]')) {
    if (!own(node)) continue
    const anchor = node.closest('a[href]') || node.querySelector('a[href]')
    if (node.dataset.adRenderingRole === 'group_name' || (anchor && /^\/groups\/[^/]+\/?$/.test(anchor.pathname))) {
      group ||= nameOf(anchor || node)
    } else if (!anchor || !parsePost(anchor.href, 'Facebook')) {
      author ||= nameOf(anchor || node)
    }
  }
  if (saved) {
    // Common source lines include "Saved from Ada's post in Design Lab"
    // and "Disimpan dari postingan Ada di Design Lab".
    for (const node of card.querySelectorAll('span,div,p,small,[aria-label]')) {
      if (!own(node) || node.closest('a[href]')) continue
      const line = (node.getAttribute('aria-label') || node.innerText || node.textContent)
        .replace(/\s+/g, ' ').trim().split(/\s+[·•]\s+/)[0]
      if (line.length > 280) continue
      const match = line.match(/^(?:saved from (.+?)[’']s (?:post|video|reel)|saved from (?:a )?(?:post|video|reel) by (.+?)|disimpan dari (?:postingan|kiriman|video|reel) (?:oleh )?(.+?))(?: (?:in|di) (.+))?$/i)
      const groupOnly = line.match(/^(?:saved from (?:a )?(?:post|video|reel) in|disimpan dari (?:postingan|kiriman|video|reel) di) (.+)$/i)
      if (groupOnly) group ||= cleanFacebookName(groupOnly[1])
      else if (match) {
        author ||= cleanFacebookName(match[1] || match[2] || match[3])
        group ||= cleanFacebookName(match[4])
      }
    }
  } else if (!group && groupId && facebookGroupId(location.href) === groupId) {
    const heading = document.querySelector('h1,[role="heading"][aria-level="1"]')
    if (heading && !heading.closest('article,[role="article"],[role="feed"]')) group = nameOf(heading)
  }
  author ||= secondary
  return {author: author === group ? '' : author, group}
}
