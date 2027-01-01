// Only the worker parses a file. Portable copies contain plain timed segments,
// never the file, its name, or a reference supplied by a backup.
const transcriptLimit = 2 * 1024 * 1024
const transcriptSegmentLimit = 25000

function transcriptVideo(item,key = item.key,link = parsePost(item.url,item.source)) {
  if (!isLootItem(key,item) || item.removed || item.source === 'Lokal') return false
  const video = item.video && typeof item.video === 'object' && !Array.isArray(item.video)
  if (!item.url) return Boolean(video && /^excerpt:[\w-]+$/.test(key) && ['Threads','Facebook'].includes(item.source))
  return link?.key === key && Boolean(video || platformVideo(link) || isFacebookVideo(link))
}

// Only for records already identified as the same video. A bookmark that
// moved to another URL must never transfer its transcript to the new card.
function keepTranscript(target,records) {
  for (const record of records) {
    if (!record?.transcript) continue
    if (target.transcript && !sameValue(target.transcript,record.transcript)) {
      throw Error('Ada dua transkrip berbeda untuk video ini. Kedua simpanan tetap dipertahankan.')
    }
    target.transcript = record.transcript
    target.video ||= record.video || {}
  }
}

function transcriptBytes(segments) {
  const bytes = new TextEncoder().encode(JSON.stringify(segments))
  if (bytes.length > transcriptLimit) throw Error('Transkrip dengan penanda waktu melebihi 2 MiB.')
  return bytes
}

function normalizeTranscript(value) {
  const invalid = ()=>{ throw Error('Teks atau waktu transkrip tidak valid.') }
  if (!Array.isArray(value) || !value.length) invalid()
  if (value.length > transcriptSegmentLimit) throw Error('Batas transkrip adalah 25.000 segmen.')
  let previous = 0, length = 0
  const segments = []
  for (const segment of value) {
    const {startMs,endMs,text} = segment || {}
    if (!Number.isSafeInteger(startMs) || startMs < previous ||
        !Number.isSafeInteger(endMs) || endMs <= startMs ||
        typeof text !== 'string' || text.length > 8192 || !text.trim() ||
        /[\x00-\x1f\x7f]|<(?:[!?]|\/?[a-z][^<>]*>)/i.test(text)) invalid()
    length += text.length
    if (length > transcriptLimit) throw Error('Transkrip melebihi 2 MiB.')
    previous = startMs
    segments.push({startMs,endMs,text:text.trim()})
  }
  transcriptBytes(segments)
  return segments
}

async function transcriptKey(segments) {
  const bytes = transcriptBytes(segments)
  return 'loot-transcript:'+bytes.length+':'+segments.length+':'+await mediaDigest(bytes)
}

async function readTranscript(ref) {
  if (!isTranscriptRef(ref)) return normalizeTranscript(ref)
  const data = await mediaTransaction('readonly',store=>store.get(ref))
  if (!data) throw Error('Transkrip lokal tidak ditemukan. Lampirkan ulang berkas subtitle.')
  const segments = normalizeTranscript(data)
  if (await transcriptKey(segments) !== ref) throw Error('Transkrip lokal rusak. Lampirkan ulang berkas subtitle.')
  return segments
}

// Called only from the library branch of the worker's serialized handler.
async function updateTranscript({action,key,at,ref,text,segments:generated}) {
  if (typeof key !== 'string' || !Number.isSafeInteger(at)) throw Error('ID simpanan tidak valid.')
  const item = (await local.get(key))[key]
  if (!item || item.at !== at || !transcriptVideo(item,key) || !sameValue(item.transcript ?? null,ref)) {
    throw Error('Video atau transkrip sudah berubah. Buka kembali kartu.')
  }
  if (action === 'removeTranscript') {
    if (!item.transcript) throw Error('Transkrip sudah dihapus.')
    delete item.transcript
  } else if (action === 'saveLocalTranscript') {
    item.transcript = normalizeTranscript(generated)
  } else {
    if (typeof text !== 'string' || text.length > transcriptLimit ||
        new TextEncoder().encode(text).length > transcriptLimit) throw Error('Pilih berkas subtitle hingga 2 MiB.')
    const segments = parseCaptions(text)
    if (!segments.length) throw Error('Tidak ada segmen yang bisa dibaca. Periksa format dan waktu subtitle.')
    item.transcript = normalizeTranscript(segments)
  }
  try { await local.set({[key]:item}) }
  catch { throw Error('Perubahan transkrip gagal disimpan. Periksa ruang penyimpanan browser.') }
  return {count:item.transcript?.length || 0}
}
