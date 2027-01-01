// Only user-supplied files reach the decoder. Never read clipboard text or remote URLs.
const imageTypes = ['image/png','image/jpeg','image/webp','image/avif']
function encodeScreenshot(bitmap,preview) {
  const canvas = document.createElement('canvas')
  const max = Math.max(bitmap.width,bitmap.height)
  const steps = preview ? [[512,.76],[384,.66],[280,.58],[192,.48],[128,.4]]
    : [[1600,.9],[1280,.84],[960,.78],[720,.72],[512,.68]]
  for (const [edge,quality] of steps) {
    const scale = Math.min(1,edge/max)
    canvas.width = Math.max(1,Math.round(bitmap.width*scale))
    canvas.height = Math.max(1,Math.round(bitmap.height*scale))
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = 'white'
    ctx.fillRect(0,0,canvas.width,canvas.height)
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height)
    const data = canvas.toDataURL('image/webp',quality)
    if (preview ? isThumbnail(data) : isPhotoInput(data)) return data
  }
  throw Error('Gambar terlalu besar.')
}

async function storeScreenshot(file) {
  if (!imageTypes.includes(file.type)) throw Error('Pilih PNG, JPG, WebP, atau AVIF.')
  if (file.size>12*1024*1024) throw Error('Ukuran maksimal 12 MB per gambar.')
  const bitmap = await createImageBitmap(file).catch(()=>null)
  if (!bitmap) throw Error('File gambar tidak terbaca.')
  try {
    if (bitmap.width*bitmap.height>40000000) throw Error('Resolusi gambar terlalu besar.')
    const image = encodeScreenshot(bitmap,true)
    const snapshot = encodeScreenshot(bitmap,false)
    return await request({action:'importScreenshot',image,snapshot})
  } finally { bitmap.close() }
}

function canImportPhotos() {
  return !trashView && !selecting && !document.querySelector('dialog[open]')
}

let importingPhotos = false
async function importScreenshots(files) {
  if (!files.length || !canImportPhotos()) return
  if (importingPhotos) return feedback('Tunggu impor gambar sebelumnya selesai.',true)
  importingPhotos = true
  let added=0,duplicates=0,failed=0,reason
  try {
    for (const file of files) {
      feedback('Menambahkan gambar '+(added+duplicates+failed+1)+' dari '+files.length+'…')
      try {
        const result = await storeScreenshot(file)
        if (result.duplicate) duplicates++
        else added++
      } catch (error) {
        failed++
        reason = /quota|QUOTA_BYTES/i.test(error.message) ? 'Ruang lokal tidak cukup.' : error.message
      }
    }
    if ((added || duplicates) && canImportPhotos()) {
      resetFilters()
      await refresh()
    }
    feedback([added && added+' gambar ditambahkan',duplicates && duplicates+' sudah ada',
      failed && failed+' gagal. '+reason].filter(Boolean).join(' · '),Boolean(failed))
  } finally { importingPhotos = false }
}

document.addEventListener('paste',event=>{
  if (!canImportPhotos() || event.target.closest?.('textarea,[contenteditable=true]')) return
  const files = Array.from(event.clipboardData?.files || []).filter(file=>file.type.startsWith('image/'))
  if (!files.length || event.clipboardData.types.includes('text/plain')) return
  event.preventDefault()
  importScreenshots(files)
})
document.addEventListener('dragover',event=>{
  if (!event.dataTransfer?.types.includes('Files')) return
  event.preventDefault()
  const allowed = canImportPhotos()
  event.dataTransfer.dropEffect = allowed ? 'copy' : 'none'
  document.body.classList.toggle('drop-active',allowed)
})
document.addEventListener('dragleave',event=>{
  if (!event.relatedTarget) document.body.classList.remove('drop-active')
})
document.addEventListener('drop',event=>{
  document.body.classList.remove('drop-active')
  if (!event.dataTransfer?.files.length) return
  event.preventDefault()
  importScreenshots(Array.from(event.dataTransfer.files))
})

const scanPermission = {permissions:['idle']}
async function refreshIdleScan() {
  $('idleScan').checked = Boolean(await chrome.permissions?.contains(scanPermission))
}
$('idleScan').onchange = async event=>{
  const box = event.target
  const error = $('idleError')
  error.hidden = true
  box.disabled = true
  try {
    const changed = box.checked ? await chrome.permissions.request(scanPermission) : await chrome.permissions.remove(scanPermission)
    if (!changed) throw Error()
  } catch {
    error.hidden = false
    error.textContent = 'Pengaturan belum berubah. Jeda otomatis memerlukan izin mendeteksi aktivitas perangkat.'
  } finally {
    box.disabled = false
    await refreshIdleScan()
  }
}
chrome.permissions?.onAdded?.addListener(refreshIdleScan)
chrome.permissions?.onRemoved?.addListener(refreshIdleScan)

let imageScan = {}
let scanPending = false
function renderImageScan() {
  const {running,total,done,failed,stopped} = imageScan
  const pending = new Set()
  const options = {text:$('ocrEnabled').checked,objects:$('visionEnabled').checked}
  for (const item of activeItems) {
    if (item.video || isFacebookVideo(parsePost(item.url,item.source))) continue
    for (const part of imageParts(item)) if (needsImageAnalysis(part,options)) pending.add(part.image)
  }
  const enabled = options.text || options.objects
  $('scanImages').disabled = scanPending || !enabled || (!running && !pending.size)
  $('scanImages').textContent = running ? 'Hentikan' : 'Pindai sekarang'
  $('scanCount').textContent = !enabled ? 'Analisis gambar nonaktif' : running ? done+' dari '+total+' gambar' :
    pending.size ? pending.size+' gambar belum dipindai lengkap' : 'Tidak ada gambar yang perlu dipindai'
  const progress = $('scanProgress')
  progress.hidden = !running
  progress.max = total || 1
  progress.value = done || 0
  if (running && imageScan.power==='battery') $('ocrStatus').textContent = 'Dijeda untuk menghemat baterai. Sambungkan charger untuk melanjutkan.'
  else if (running && imageScan.power==='unknown') $('ocrStatus').textContent = 'Status daya tidak terbaca. Matikan mode hemat baterai untuk melanjutkan.'
  else if (running) $('ocrStatus').textContent = imageScan.paused ? 'Dijeda. Pemindaian lanjut otomatis setelah perangkat tidak aktif selama 60 detik dan layar tidak terkunci.' : ''
  else if (total) $('ocrStatus').textContent = (stopped ? 'Dihentikan. ' : 'Selesai. ')+
    (done-failed)+' gambar diperiksa.'+(failed ? ' '+failed+' gagal. Coba pindai lagi.' : '')
}

async function updateImageScan(action) {
  if (scanPending) return
  scanPending = true
  $('ocrStatus').textContent = ''
  renderImageScan()
  try {
    imageScan = await request({action})
  } catch {
    imageScan = {}
    $('ocrStatus').textContent = 'Status pemindaian belum tersedia. Coba lagi.'
  } finally {
    scanPending = false
    renderImageScan()
  }
}

$('scanImages').onclick = ()=>updateImageScan(imageScan.running ? 'stopImageScan' : 'startImageScan')
chrome.storage.onChanged.addListener((changes,area)=>{
  if (area==='session' && changes[scanStatusKey]) imageScan = changes[scanStatusKey].newValue || {}
  else if (area!=='local' || !(changes[ocrKey] || changes[visionKey])) return
  if ($('settingsDialog').open) renderImageScan()
})
