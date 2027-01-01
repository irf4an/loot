function photoPosition(item,offset) {
  const photos = imageParts(item)
  for (let index=0;index<photos.length;index++) {
    offset -= (photos[index].ocrText?.length || 0)+2
    if (offset<0) return index
  }
  return 0
}

function memoryHighlighter({raw,terms}) {
  if (!raw) return
  const accepts = terms.length ? word=>{
    const token = normalizeText(word)
    return terms.includes(equivalents.get(token) || token)
  } : null
  const render = searchHighlighter(raw,accepts)
  return (fields,copy,item,hidden,ocrPart)=>{
    render(fields,copy,item,hidden)
    const text = imageText(item)
    const photos = imageParts(item)
    const labelHit = photos.findIndex(photo=>photo.visualLabels?.some(label=>
      label.includes(raw) || (accepts && label.split(' ').some(accepts))))
    if (labelHit >= 0) {
      const row = document.createElement('div')
      row.className = 'ocr-match'
      const tag = document.createElement('strong')
      tag.textContent = 'Perkiraan objek' + (photos.length>1 ? ' · Foto '+(labelHit+1) : '')
      const words = document.createElement('span')
      words.textContent = photos[labelHit].visualLabels.join(' · ')
      row.append(tag,' ',words)
      copy.append(row)
      render([words],row,{})
    }
    let hit = text.toLowerCase().indexOf(raw)
    if (hit < 0 && accepts && !copy.querySelector('mark')) {
      const word = [...text.matchAll(/[\p{L}\p{M}\p{N}]+/gu)].find(entry=>accepts(entry[0]))
      if (word) hit = word.index
    }
    if (hit < 0 && ocrPart == null) return Math.max(0,labelHit)
    const position = photoPosition(item,hit<0 ? ocrPart : hit)
    const before = photos.slice(0,position).reduce((n,photo)=>n+(photo.ocrText?.length || 0)+2,0)
    const after = before+(photos[position].ocrText?.length || 0)
    const length = hit < 0 ? 180 : Math.max(155,Math.min(256,raw.length+48))
    let start = hit < 0 ? ocrPart : Math.max(before,Math.min(hit-48,after-length))
    if (start && hit >= 0) {
      const space = text.indexOf(' ',start-1)
      if (space >= 0 && space < hit) start = space+1
    }
    const end = Math.min(after,start+length)
    const row = document.createElement('div')
    row.className = 'ocr-match'
    const label = document.createElement('strong')
    label.textContent = 'Teks gambar'+(photos.length > 1 ? ' '+(position+1) : '')
    const snippet = document.createElement('span')
    snippet.textContent = (start>before ? '…' : '')+text.slice(start,end)+(after>end ? '…' : '')
    row.append(label,' ',snippet)
    copy.append(row)
    render([snippet],row,{})
    return position
  }
}

// Only decorate rendered text. Links, storage and the search index stay intact.
function searchHighlighter(query, matchesWord) {
  if (!query) return
  const literal = new RegExp(query.replace(/[.*+?^$()|[\]\\]/g,'\\$&'),'giu')

  const words = /[\p{L}\p{M}\p{N}]+/gu
  function markText(root, pattern, accept) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    const changes = []
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.data
      const parts = []
      let end = 0
      for (const match of text.matchAll(pattern)) {
        if (accept && !accept(match[0])) continue
        const mark = document.createElement('mark')
        mark.textContent = match[0]
        parts.push(text.slice(end,match.index),mark)
        end = match.index + match[0].length
      }
      if (end) changes.push([node,parts,text.slice(end)])
    }
    for (const [node,parts,rest] of changes) node.replaceWith(...parts,rest)
    return changes.length > 0
  }

  return (fields, copy, item, hiddenLabels = []) => {
    let found = false
    for (const field of fields) {
      if (markText(field,literal)) found = true
    }
    if (found) return

    // Memory Search can return a translation or words in a different order.
    if (matchesWord) {
      for (const field of fields) {
        if (markText(field,words,matchesWord)) found = true
      }
    }
    if (found) return
    const note = document.createElement('div')
    note.className = 'match-note'
    for (const value of hiddenLabels) {
      note.textContent = value
      if (markText(note,literal) || (matchesWord && markText(note,words,matchesWord))) {
        copy.append(note)
        return
      }
    }
    // A URL-only hit should not reveal unrelated parameters on the card.
    if (!item.url) return
    const hit = item.url.matchAll(literal).next().value ||
      (matchesWord && [...item.url.matchAll(words)].find(match=>matchesWord(match[0])))
    if (!hit) return
    const mark = document.createElement('mark')
    mark.textContent = hit[0]
    note.replaceChildren('Tautan · ',mark)
    copy.append(note)
  }
}
