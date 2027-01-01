// Only explicit menu or floating button gestures create clips. Keep them separate from a
// browser bookmark or an offline article pointing at the very same page.
async function webClipKey(item) {
  const value = item.clip === 'quote' ? item.quote.trim().replace(/\s+/g,' ') : item.snapshot
  return 'clip:' + item.clip + ':' + await contentDigest(JSON.stringify([item.url,value]))
}

function clipSource(info,tab) {
  const page = parsePost(info.frameUrl || info.pageUrl || tab?.url,'Web')
  if (!page) throw Error('Halaman ini tidak bisa disimpan.')
  const url = new URL(page.url)
  // An existing text fragment is a navigation hint, not part of the source.
  url.hash = url.hash.split(':~:')[0]
  return url.href
}

function imageSource(page,linkUrl) {
  const link = parsePost(linkUrl,'Web')
  if (!link) return page
  const target = new URL(link.url)
  const host = new URL(page).hostname
  // A grid thumbnail often links to the work. Ignore unrelated ads and
  // raw CDN links. Signed image URLs never become the card URL.
  const sameSite = pattern=>pattern.test(host) && pattern.test(target.hostname)
  if ((sameSite(/(^|\.)pinterest\.[a-z.]+$/) && /^\/pin\/\d+\/?$/.test(target.pathname)) ||
      (sameSite(/(^|\.)behance\.net$/) && /^\/gallery\/\d+(?:\/|$)/.test(target.pathname))) {
    return target.origin + target.pathname
  }
  if (sameSite(/(^|\.)google\.[a-z.]+$/) && target.pathname === '/imgres') {
    return parsePost(target.searchParams.get('imgrefurl'),'Web')?.url || page
  }
  return page
}

async function saveWebClip(item) {
  const key = await webClipKey(item)
  const previous = (await local.get(key))[key]
  if (isLootItem(key,previous)) return 'Sudah ada di Loot'
  const record = inTrash(key,previous) ? previous.trash : {...item,key,at:Date.now()}
  // An image clip without its pixels would be a misleading success.
  await local.set({[key]:record})
  if (item.clip === 'image') enqueuePhoto(record,item)
  return item.clip === 'quote' ? 'Kutipan tersimpan di Loot' : 'Gambar tersimpan di Loot'
}

// Runs in the isolated world of the clicked frame. No listener or persistent
// page access. In the worker the same encoder accepts a tightly cropped bitmap.
async function readWebImage(page,src,verify=false,crop=null,previewOnly=false,allowCdn=false) {
  async function encode(image,preview) {
    const width = image.naturalWidth || image.width
    const height = image.naturalHeight || image.height
    const steps = preview ? [[512,.76],[384,.66],[280,.58],[192,.48],[128,.4]]
      : [[1600,.9],[1280,.84],[960,.78],[720,.72],[512,.68]]
    for (const [edge,quality] of steps) {
      const ratio = Math.min(1,edge/Math.max(width,height))
      const canvas = new OffscreenCanvas(Math.max(1,Math.round(width*ratio)),Math.max(1,Math.round(height*ratio)))
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = 'white'
      ctx.fillRect(0,0,canvas.width,canvas.height)
      ctx.drawImage(image,0,0,canvas.width,canvas.height)
      const blob = await canvas.convertToBlob({type:'image/webp',quality})
      if (blob.size > (preview ? 17982 : 239982)) continue
      const bytes = new Uint8Array(await blob.arrayBuffer())
      let binary = ''
      for (let i=0;i<bytes.length;i+=8192) binary += String.fromCharCode(...bytes.subarray(i,i+8192))
      return 'data:image/webp;base64,' + btoa(binary)
    }
    throw Error('Gambar terlalu besar.')
  }
  const pixels = async image=>({image:await encode(image,true),snapshot:await encode(image,false)})
  if (crop) return previewOnly ? encode(crop,true) : pixels(crop)
  if (location.href !== page || !src) return
  const matches = Array.from(document.images).filter(img=>
    (img.currentSrc || img.src) === src && img.complete && img.naturalWidth && img.naturalHeight)
  const img = matches.find(node=>node.getClientRects().length) || matches[0]
  if (!img || img.naturalWidth*img.naturalHeight > 40000000) return
  const alt = img.alt.trim().slice(0,500)
  if (!verify) {
    try { return {alt,...await pixels(img)} }
    catch (error) { if (error.name !== 'SecurityError') return }
    if (allowCdn) return {alt,cdn:true,width:img.naturalWidth,height:img.naturalHeight}
    // Some CDNs allow anonymous image reads even when the original <img>
    // didn't opt in to CORS. Never send credentials to another origin.
    if (src.startsWith('https://') && new URL(src).origin !== location.origin) {
      const copy = new Image()
      copy.crossOrigin = 'anonymous'
      copy.referrerPolicy = 'no-referrer'
      copy.src = src
      let timer
      try {
        await Promise.race([copy.decode(),new Promise((_,reject)=>{ timer=setTimeout(reject,3500) })])
        if (copy.naturalWidth === img.naturalWidth && copy.naturalHeight === img.naturalHeight) {
          return {alt,...await pixels(copy)}
        }
      } catch {} finally { clearTimeout(timer) }
    }
  }
  // Only a unique, fully visible main-frame image is eligible for cropping.
  if (matches.length !== 1 || window !== top || document.hidden || location.href !== page ||
      !img.isConnected || (img.currentSrc || img.src) !== src || window.visualViewport?.scale !== 1) return
  for (let node=img;node;node=node.parentElement) {
    const style = getComputedStyle(node)
    if (style.opacity !== '1' || style.visibility !== 'visible' || style.filter !== 'none' || style.clipPath !== 'none') return
  }
  const {left,top:y,right,bottom,width,height} = img.getBoundingClientRect()
  if (width < 24 || height < 24 || left < 0 || y < 0 || right > innerWidth || bottom > innerHeight) return
  for (const dx of [.1,.5,.9]) for (const dy of [.1,.5,.9]) {
    if (document.elementFromPoint(left+width*dx,y+height*dy) !== img) return
  }
  return {alt,rect:{left,y,right,bottom,w:innerWidth,h:innerHeight}}
}

async function captureWebImage(info,tab) {
  const page = info.frameUrl || info.pageUrl || tab.url
  if (!Number.isInteger(tab.id) || !info.srcUrl || !/^(https?:|blob:|data:image\/)/i.test(info.srcUrl) ||
      info.srcUrl.length > 16000000) return
  if (!chrome.scripting) return
  const target = {tabId:tab.id,frameIds:[info.frameId || 0]}
  const src = URL.canParse(info.srcUrl) && new URL(info.srcUrl)
  const cdn = src && src.protocol==='https:' && !src.port && !src.username && !src.password &&
    /^(?:i\.pinimg\.com|mir-s3-cdn-cf\.behance\.net|encrypted-tbn\d+\.gstatic\.com)$/.test(src.hostname)
  const inspect = async (verify,allowCdn=false)=>(await chrome.scripting.executeScript({
    target,func:readWebImage,args:[page,info.srcUrl,verify,null,false,allowCdn]
  }))[0]
  let {result,documentId} = await inspect(false,cdn)
  if (cdn && result?.cdn) {
    // The browser may not grant visible-tab capture on a hover button.
    // Only fetch a known image CDN after matching the rendered element.
    const pixels = await downloadPreview(src.href,result)
    if (pixels) return {alt:result.alt,...pixels}
    const retry = await inspect(false)
    if (retry.documentId!==documentId) return
    result = retry.result
  }
  if (!result?.rect) return result
  if (info.frameId || !documentId || !Number.isInteger(tab.windowId)) return
  const current = async ()=>{
    const [active] = await chrome.tabs.query({active:true,windowId:tab.windowId})
    return active?.id === tab.id && active.url === page
  }
  if (!await current()) return
  const png = await chrome.tabs.captureVisibleTab(tab.windowId,{format:'png'})
  if (!await current()) return
  const after = await inspect(true)
  const rect = result.rect
  if (documentId !== after.documentId || JSON.stringify(after.result?.rect) !== JSON.stringify(rect)) return
  const pixels = await cropTabImage(png,rect)
  if (pixels) return {alt:result.alt,...pixels}
}

async function cropTabImage(png,rect) {
  // Keep the frame in worker memory only. Neither storage nor OCR sees the tab.
  const frame = await createImageBitmap(await (await fetch(png)).blob())
  let crop
  try {
    const sx = frame.width/rect.w, sy = frame.height/rect.h
    if (Math.abs(sx-sy) > .01) return
    const x = Math.ceil(rect.left*sx), y = Math.ceil(rect.y*sy)
    crop = await createImageBitmap(frame,x,y,Math.floor(rect.right*sx)-x,Math.floor(rect.bottom*sy)-y)
    return await readWebImage(null,null,false,crop)
  } finally { crop?.close(); frame.close() }
}

const captureBadges = new Map()
async function handleWebCapture(info,tab) {
  if (!['loot-share','loot-link','loot-quote','loot-image'].includes(info.menuItemId) || tab?.incognito) return
  let label='OK',message='Tersimpan di Loot'
  try {
    const image = info.menuItemId === 'loot-image'
    if (image || info.menuItemId === 'loot-quote' || (info.menuItemId === 'loot-share' && info.selectionText)) {
      const page = clipSource(info,tab)
      const url = image ? imageSource(page,info.linkUrl) : page
      const item = {source:'Web',url,author:new URL(url).hostname,title:excerptText(tab?.title)}
      if (image) {
        message = 'Gambar tidak terbaca. Buka gambarnya penuh lalu coba lagi.'
        const photo = await captureWebImage(info,tab)
        if (!isThumbnail(photo?.image) || !isPhotoInput(photo?.snapshot)) throw Error()
        Object.assign(item,{clip:'image',image:photo.image,snapshot:photo.snapshot,hasImage:true})
        item.title = excerptText(photo.alt) || item.title || 'Gambar web'
      } else {
        message = 'Pilih teks di halaman, maksimal 16.000 karakter.'
        if (info.editable || !validWebQuote(info.selectionText)) throw Error()
        item.clip = 'quote'
        item.quote = info.selectionText.trim()
      }
      message = 'Gagal menyimpan. Periksa ruang penyimpanan Loot.'
      message = await serialize(()=>saveWebClip(item))
    } else await serialize(()=>shareToLoot(info,tab))
  } catch {
    label = '!'
    if (message === 'Tersimpan di Loot') message = 'Gagal menyimpan ke Loot.'
  }
  if (tab?.id != null && chrome.action) await captureFeedback(tab,label,message)
  return label==='!' ? {error:message} : {message}
}

async function captureFeedback(tab,label,message) {
  const tabId = tab.id
  if (captureBadges.has(tabId)) clearTimeout(captureBadges.get(tabId))
  captureBadges.set(tabId,setTimeout(()=>{
    captureBadges.delete(tabId)
    refreshSavedBadge(tabId)
  },label === '!' ? 15000 : 2500))
  await chrome.action.setTitle({tabId,title:message}).catch(()=>{})
  await chrome.action.setBadgeText({tabId,text:label}).catch(()=>{})
}
