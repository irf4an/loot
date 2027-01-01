// Plain text only. Keep balanced URL punctuation such as /wiki/Name_(film)
// and IPv6 hosts, but leave the surrounding sentence's brackets behind.
function trimCardLink(text) {
  const open = {'(':0,'[':0,'{':0}
  const closing = {')':'(',']':'[','}':'{'}
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (char in open) open[char]++
    else if (char in closing && --open[closing[char]] < 0) {
      text = text.slice(0,i)
      break
    }
  }
  return text.replace(/[.,;:!?'…。，、；：！？）】]+$/u,'')
}

function cardLinkUrl(href) {
  if (typeof href !== 'string' || !/^https?:\/\/[^/\\]/i.test(href) || /[\\\x00-\x1f]/.test(href)) return
  if (typeof parsePost === 'function') return parsePost(href,'Web')?.url
  // The standalone reader can also run without the extension's scan.js.
  if (!URL.canParse(href)) return
  const url = new URL(href)
  if (!url.username && !url.password) return url.href
}

// One entry per normalized URL, in reading order. Retain all matching
// locations without copying the surrounding caption, quote or OCR text.
function extractCardLinks(item) {
  if (!item || item.removed) return []
  const links = new Map()
  const ownUrl = cardLinkUrl(item.url)
  const ownPost = ownUrl && item.source !== 'Web' && typeof parsePost === 'function'
    ? parsePost(ownUrl,item.source) : null

  function read(text, label) {
    if (typeof text !== 'string') return
    for (const [match] of text.matchAll(/\bhttps?:\/\/[^\s<>"\x60“”‘’«»\u200b-\u200f\ufeff]+/gi)) {
      const url = cardLinkUrl(trimCardLink(match))
      if (!url || url === ownUrl || match === ownUrl) continue
      if (ownPost && parsePost(url,item.source)?.key === ownPost.key) continue
      if (!links.has(url)) links.set(url,{url,sources:[]})
      const {sources} = links.get(url)
      if (!sources.includes(label)) sources.push(label)
    }
  }

  // A long Web URL may itself be the automatically shortened card title.
  const shortUrl = ownUrl && typeof item.title === 'string' &&
    item.title.endsWith('…') && ownUrl.startsWith(item.title.slice(0,-1))
  if (!shortUrl) read(item.title,'Teks postingan')
  read(item.quote,'Kutipan')
  read(item.ocrText,'Teks gambar 1')
  if (Array.isArray(item.extraPhotos)) {
    item.extraPhotos.forEach((photo,index)=>read(photo?.ocrText,'Teks gambar ' + (index+2)))
  }
  return [...links.values()]
}
