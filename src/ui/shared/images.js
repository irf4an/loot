const sourcePaths = {
  '':'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  Facebook:'M12 22a10 10 0 1 0 0-20 10 10 0 1 0 0 20Zm0 0V10q0-3 3-3h1m-7 6h6',
  Threads:'M20 8c-1-4-4-6-8-6C6 2 3 6 3 12s3 10 9 10c5 0 8.5-3 8.5-6.5 0-3-3-5.5-8-5.5-3.5 0-5 1.6-5 3.6 0 3.9 8 4.9 8-2.2C15.5 6 11 5 8.5 8',
  Web:'M12 22a10 10 0 1 0 0-20 10 10 0 1 0 0 20ZM2 12h20M12 2Q4 12 12 22Q20 12 12 2Z',
  Lokal:'M6 4h12q3 0 3 3v10q0 3-3 3H6q-3 0-3-3V7q0-3 3-3Zm-3 12 5-5 4 4 3-3 6 6M15 8h.1',
  YouTube:'M6 5h12q4 0 4 4v6q0 4-4 4H6q-4 0-4-4V9q0-4 4-4Zm4 4 5 3-5 3Z',
  Instagram:'M8 3h8q5 0 5 5v8q0 5-5 5H8q-5 0-5-5V8q0-5 5-5Zm4 5a4 4 0 1 0 0 8 4 4 0 1 0 0-8Zm5-1h.1',
  X:'M3 3h5l13 18h-5zM3 21l7.6-8.4M13.4 11.4 21 3',
  TikTok:'M13 3h3c0 3 2 5 5 5v3q-3 0-5-2v6a6 6 0 1 1-7-6v3a3 3 0 1 0 4 3Z'
}
function sourceIcon(source) {
  const icon = document.createElementNS('http://www.w3.org/2000/svg','svg')
  const path = document.createElementNS(icon.namespaceURI,'path')
  path.setAttribute('d',sourcePaths[source] || sourcePaths.Web)
  icon.setAttribute('viewBox','0 0 24 24')
  icon.setAttribute('aria-hidden','true')
  icon.append(path)
  return icon
}

// Use the browser's icon cache. No external favicon service or remote URL in the card.
function addSiteIcon(label,link) {
  if (!link || !chrome.runtime.getURL) return
  const src = new URL(chrome.runtime.getURL('_favicon/'))
  src.searchParams.set('pageUrl',link.url)
  src.searchParams.set('size','32')
  const icon = document.createElement('img')
  icon.className = 'site-icon'
  icon.alt = ''
  icon.width = icon.height = 14
  icon.loading = 'lazy'
  icon.onerror = ()=>icon.remove()
  icon.src = src.href
  label.prepend(icon)
}

// Legacy YouTube cards have an ID but no cover. Only request visible ones,
// at most once per view, including when other storage writes redraw the list.
const coverTargets = new WeakMap()
const requestedCovers = new Set()
const missingCovers = typeof IntersectionObserver==='undefined' ? null : new IntersectionObserver(entries=>{
  for (const {target,isIntersecting} of entries) {
    if (!isIntersecting) continue
    missingCovers.unobserve(target)
    const info = coverTargets.get(target)
    if (!target.isConnected || !info || requestedCovers.has(info.key)) continue
    requestedCovers.add(info.key)
    chrome.runtime.sendMessage({action:'loadYouTubePreview',...info}).catch(()=>{})
  }
})

function watchMissingCover(element,item) {
  if (!missingCovers || item.source !== 'YouTube' || requestedCovers.has(item.key) ||
      storedPreview(item.video?.thumbnail) || storedPreview(item.image)) return
  coverTargets.set(element,{key:item.key,at:item.at})
  missingCovers.observe(element)
}

// Only fetch visible cards. Ignore stale reads after search or slide changes.
const pendingImages = new WeakMap()
const nearbyImages = typeof IntersectionObserver==='undefined' ? null : new IntersectionObserver(entries=>{
  for (const {target,isIntersecting} of entries) {
    if (!isIntersecting) continue
    nearbyImages.unobserve(target)
    loadStoredImage(target,pendingImages.get(target))
  }
},{rootMargin:'320px'})

async function loadStoredImage(img,ref) {
  if (!ref) return
  try {
    const data = await readMedia(ref)
    if (pendingImages.get(img)===ref) img.src = data
  } catch {
    if (pendingImages.get(img)===ref) {
      img.alt = 'Gambar lokal tidak tersedia'
      img.onerror?.()
    }
  }
}

function showStoredImage(img,value) {
  nearbyImages?.unobserve(img)
  pendingImages.delete(img)
  if (!isMediaRef(value)) {
    if (isPhotoInput(value)) img.src = value
    return
  }
  img.removeAttribute('src')
  pendingImages.set(img,value)
  if (nearbyImages && img.loading==='lazy') nearbyImages.observe(img)
  else loadStoredImage(img,value)
}

// Open local images without intercepting links to the original social post.
function bindLocalPhoto(element,item) {
  element.setAttribute('role','button')
  element.tabIndex = 0
  element.onclick = ()=>openImages(item)
  element.onkeydown = event=>{
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      element.click()
    }
  }
}

function openImages(item,position=0) {
  const photos = imageParts(item).filter(part=>storedPreview(part.image))
  if (!photos.length) return
  const dialog = document.createElement('dialog')
  dialog.className = 'photo-viewer'
  dialog.setAttribute('aria-label','Pratinjau gambar')
  const head = document.createElement('div')
  const count = document.createElement('strong')
  count.setAttribute('aria-live','polite')
  const close = document.createElement('button')
  close.textContent = 'Tutup'
  close.autofocus = true
  close.onclick = ()=>dialog.close()
  head.append(count,close)
  const frame = document.createElement('div')
  frame.className = 'photo-stage'
  const image = document.createElement('img')
  const caption = document.createElement('div')
  frame.append(image)
  dialog.append(head,frame,caption)
  const prev = document.createElement('button')
  const next = document.createElement('button')
  prev.textContent = '←'
  next.textContent = '→'
  prev.setAttribute('aria-label','Foto sebelumnya')
  next.setAttribute('aria-label','Foto berikutnya')
  if (photos.length > 1) head.prepend(prev,next)
  function show(index) {
    position = (index+photos.length)%photos.length
    const part = photos[position]
    count.textContent = photos.length>1 ? 'Foto '+(position+1)+' dari '+photos.length :
      item.clip==='image' ? 'Gambar · '+item.author : 'Gambar lokal'
    image.alt = count.textContent
    const full = (item.source==='Lokal' || item.clip==='image') && (isPhotoInput(part.snapshot) || isMediaRef(part.snapshot))
    showStoredImage(image,full ? part.snapshot : part.image)
    frame.classList.remove('zoom')
    frame.scrollTop = frame.scrollLeft = 0
    caption.textContent = part.visualLabels?.length ? 'Perkiraan objek · '+part.visualLabels.join(' · ') : ''
    caption.hidden = !caption.textContent
  }
  image.onclick = ()=>frame.classList.toggle('zoom')
  prev.onclick = ()=>show(position-1)
  next.onclick = ()=>show(position+1)
  dialog.onkeydown = event=>{
    if (photos.length===1 || frame.classList.contains('zoom')) return
    if (event.key==='ArrowLeft') prev.click()
    if (event.key==='ArrowRight') next.click()
  }
  dialog.onclose = ()=>dialog.remove()
  show(position)
  document.body.append(dialog)
  dialog.showModal()
  chrome.runtime.sendMessage({action:'markOpened',key:item.key,at:item.at}).catch(()=>{})
}
