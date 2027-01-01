// Local inference only. See scripts/build-embeddings.py for the file layout.
// Keep the vocabulary in an ASCII byte-slice hash table to avoid 177k JS strings.
const nonAsciiText = /[^\x00-\x7f]/
const combiningMarks = /\p{M}/gu
const latinWords = /[a-z]+/g

function createEncoder(buffer) {
  if (buffer.byteLength < 16) throw Error('Invalid embedding model')
  const header = new DataView(buffer)
  const size = header.getUint32(8,true)
  const dims = header.getUint32(12,true)
  const magic = new Uint8Array(buffer,0,8)
  if (String.fromCharCode(magic[0],magic[1],magic[2],magic[3],magic[4],magic[5],magic[6],magic[7]) !== 'LOOTVEC1' ||
      !size || dims !== 256 || 16 + size * 8 + size * dims / 2 > buffer.byteLength) {
    throw Error('Invalid embedding model')
  }
  const scores = new Float32Array(buffer,16,size)
  const scales = new Float32Array(buffer,16+size*4,size)
  const weights = new Uint8Array(buffer,16+size*8,size*dims/2)
  const vocabBytes = new Uint8Array(buffer,weights.byteOffset+weights.byteLength)
  const totalBytes = vocabBytes.length
  if (!totalBytes) throw Error('Incomplete vocabulary')

  const offsets = new Uint32Array(size+1)
  let cap = 1
  const minCap = Math.ceil(size * 1.4)
  while (cap < minCap) cap <<= 1
  const mask = cap - 1
  const table = new Int32Array(cap).fill(-1)

  let pos = 0, count = 0, longest = 0
  while (true) {
    if (count >= size) throw Error('Incomplete vocabulary')
    const start = pos
    let h = 2166136261
    while (pos < totalBytes && vocabBytes[pos] !== 10) {
      h = Math.imul(h ^ vocabBytes[pos],16777619)
      pos++
    }
    const len = pos - start
    if (len > longest) longest = len
    offsets[count] = start
    let slot = h & mask
    while (table[slot] !== -1) slot = (slot + 1) & mask
    table[slot] = count++
    if (pos === totalBytes) break
    pos++
  }
  if (count !== size) throw Error('Incomplete vocabulary')
  offsets[size] = totalBytes + 1

  const wordBuf = new Uint8Array(50)
  const best = new Float32Array(50)
  const prev = new Uint16Array(50)
  const ids = new Int32Array(50)

  function lookup(start,len,h) {
    let slot = h & mask
    while (true) {
      const id = table[slot]
      if (id === -1) return -1
      const offset = offsets[id]
      if (offsets[id+1] - offset - 1 === len) {
        let same = true
        for (let k=0;k<len;k++) {
          if (vocabBytes[offset+k] !== wordBuf[start+k]) { same = false; break }
        }
        if (same) return id
      }
      slot = (slot + 1) & mask
    }
  }

  function add(vector,id) {
    const offset = id*dims/2
    const scale = scales[id]
    for (let i=0;i<dims;i+=2) {
      const packed = weights[offset+(i>>1)]
      vector[i] += ((packed & 15)-8)*scale
      vector[i+1] += ((packed >> 4)-8)*scale
    }
  }

  function wordVector(vector,word) {
    const n = word.length + 1
    wordBuf[0] = 95
    let wholeHash = Math.imul(2166136261 ^ 95,16777619)
    for (let i=0;i<word.length;i++) {
      const code = word.charCodeAt(i)
      wordBuf[i+1] = code
      wholeHash = Math.imul(wholeHash ^ code,16777619)
    }
    const whole = lookup(0,n,wholeHash)
    if (whole !== -1) return add(vector,whole)
    for (let i=1;i<=n;i++) best[i] = -Infinity
    best[0] = 0
    for (let start=0;start<n;start++) {
      const base = best[start]
      if (base === -Infinity) continue
      const limit = Math.min(n,start+longest)
      let h = 2166136261
      for (let end=start+1;end<=limit;end++) {
        h = Math.imul(h ^ wordBuf[end-1],16777619)
        const id = lookup(start,end-start,h)
        if (id === -1) continue
        const score = base + scores[id]
        if (score > best[end]) {
          best[end] = score
          prev[end] = start
          ids[end] = id
        }
      }
    }
    if (best[n] > -Infinity) {
      for (let i=n;i>0;i=prev[i]) add(vector,ids[i])
    }
  }

  return (text,out = new Float32Array(dims))=>{
    out.fill(0)
    const lower = text.toLowerCase()
    const clean = nonAsciiText.test(lower) ? lower.normalize('NFKD').replace(combiningMarks,'') : lower
    const words = clean.match(latinWords)
    if (words) {
      for (const word of words) if (word.length <= 48) wordVector(out,word)
    }
    let sq = 0
    for (let i=0;i<dims;i++) sq += out[i]*out[i]
    const norm = Math.sqrt(sq)
    if (norm) {
      const inv = 1/norm
      for (let i=0;i<dims;i++) out[i] *= inv
    }
    return out
  }
}

function similarity(a,b) {
  let score = 0
  for (let i=0;i<a.length;i++) score += a[i]*b[i]
  return score
}

function scoreDocuments(vectors,request,parts) {
  const scores = new Float32Array(vectors.length)
  for (let i=0;i<vectors.length;i++) {
    for (const [position,part] of vectors[i].entries()) {
      if (!part) continue
      const score = similarity(request,part)
      if (score > scores[i]) {
        scores[i] = score
        if (parts) parts[i] = position
      }
    }
  }
  return scores
}

// Store document vectors in contiguous Int8 arrays (~4x smaller than Float32 arrays).
function packDocuments(documents,embed,previous) {
  const dims = 256
  let totalParts = 0
  for (let i=0;i<documents.length;i++) {
    const entry = documents[i]
    if (typeof entry === 'number') {
      if (previous?.offsets) totalParts += previous.offsets[entry+1] - previous.offsets[entry]
    } else if (Array.isArray(entry)) {
      const limit = Math.min(entry.length,256)
      for (let p=0;p<limit;p++) if (entry[p]) totalParts++
    }
  }
  const data = new Int8Array(totalParts * dims)
  const scales = new Float32Array(totalParts)
  const parts = new Uint8Array(totalParts)
  const offsets = new Uint32Array(documents.length + 1)
  const scratch = new Float32Array(dims)
  let cursor = 0
  for (let i=0;i<documents.length;i++) {
    offsets[i] = cursor
    const entry = documents[i]
    if (typeof entry === 'number') {
      if (!previous?.offsets) continue
      const start = previous.offsets[entry]
      const end = previous.offsets[entry+1]
      const len = end - start
      if (len) {
        data.set(previous.data.subarray(start*dims,end*dims),cursor*dims)
        scales.set(previous.scales.subarray(start,end),cursor)
        parts.set(previous.parts.subarray(start,end),cursor)
        cursor += len
      }
    } else if (Array.isArray(entry)) {
      const limit = Math.min(entry.length,256)
      for (let p=0;p<limit;p++) {
        const text = entry[p]
        if (!text) continue
        embed(text,scratch)
        let maxAbs = 0
        for (let k=0;k<dims;k++) {
          const abs = Math.abs(scratch[k])
          if (abs > maxAbs) maxAbs = abs
        }
        const scale = maxAbs ? maxAbs / 127 : 0
        scales[cursor] = scale
        parts[cursor] = p
        if (scale) {
          const inv = 1 / scale
          const base = cursor * dims
          for (let k=0;k<dims;k++) data[base+k] = Math.round(scratch[k]*inv)
        }
        cursor++
      }
    }
  }
  offsets[documents.length] = cursor
  return {data,scales,parts,offsets}
}

function scorePacked(store,request,parts) {
  const {data,scales,parts:storedParts,offsets} = store
  const count = offsets.length - 1
  const dims = 256
  const scores = new Float32Array(count)
  for (let i=0;i<count;i++) {
    const start = offsets[i]
    const end = offsets[i+1]
    let bestScore = 0
    let bestPart = 0
    for (let j=start;j<end;j++) {
      const scale = scales[j]
      if (!scale) continue
      let dot = 0
      const base = j * dims
      for (let k=0;k<dims;k++) dot += request[k] * data[base+k]
      const score = dot * scale
      if (score > bestScore) {
        bestScore = score
        bestPart = storedParts[j]
      }
    }
    scores[i] = bestScore
    if (parts) parts[i] = bestPart
  }
  return scores
}

function summarizeSentences(sentences,embed,count = 3) {
  if (!Array.isArray(sentences) || !sentences.length) return []
  const limit = Math.max(1,Math.min(count,sentences.length))
  if (sentences.length <= limit) return sentences.map((_,i)=>i)
  const dims = 256
  const vecs = new Array(sentences.length)
  const nonZero = new Uint8Array(sentences.length)
  const centroid = new Float32Array(dims)
  for (let i=0;i<sentences.length;i++) {
    const vec = embed(String(sentences[i] || ''))
    vecs[i] = vec
    let sq = 0
    for (let k=0;k<dims;k++) sq += vec[k] * vec[k]
    if (sq > 0) {
      nonZero[i] = 1
      for (let k=0;k<dims;k++) centroid[k] += vec[k]
    }
  }
  let cSq = 0
  for (let k=0;k<dims;k++) cSq += centroid[k] * centroid[k]
  const cNorm = Math.sqrt(cSq)
  if (cNorm) {
    const inv = 1 / cNorm
    for (let k=0;k<dims;k++) centroid[k] *= inv
  }
  const relevance = new Float32Array(sentences.length)
  for (let i=0;i<sentences.length;i++) {
    const len = String(sentences[i] || '').length
    const lengthFactor = len < 35 ? 0.85 : len > 220 ? 0.92 : len >= 45 && len <= 180 ? 1.05 : 1
    const leadBoost = i === 0 ? 1.04 : 1
    const sim = nonZero[i] && cNorm ? Math.max(0,similarity(vecs[i],centroid)) : 0
    relevance[i] = sim * lengthFactor * leadBoost
  }
  const selected = []
  const chosen = new Uint8Array(sentences.length)
  for (let round=0;round<limit;round++) {
    let bestIdx = -1
    let bestScore = -Infinity
    for (let i=0;i<sentences.length;i++) {
      if (chosen[i]) continue
      let maxSim = 0
      if (round > 0 && nonZero[i]) {
        for (const picked of selected) {
          if (!nonZero[picked]) continue
          const sim = similarity(vecs[i],vecs[picked])
          if (sim > maxSim) maxSim = sim
        }
      }
      const mmr = 0.72 * relevance[i] - 0.28 * maxSim
      if (mmr > bestScore) {
        bestScore = mmr
        bestIdx = i
      }
    }
    if (bestIdx === -1) break
    chosen[bestIdx] = 1
    selected.push(bestIdx)
  }
  selected.sort((a,b)=>a-b)
  return selected
}

if (typeof self !== 'undefined') {
  const model = fetch('assets/potion.bin').then(response=>{
    if (!response.ok) throw Error('Model unavailable')
    return response.arrayBuffer()
  }).then(createEncoder).catch(()=>null)
  let store = null
  self.onmessage = async ({data})=>{
    const embed = await model
    if (!embed) return self.postMessage({id:data.id,error:true})
    if (data.action === 'summarize') {
      const indices = summarizeSentences(data.sentences,embed,data.count)
      return self.postMessage({id:data.id,indices})
    }
    const {id,documents,query} = data
    if (documents) store = packDocuments(documents,embed,store)
    const count = store ? store.offsets.length - 1 : 0
    const parts = new Uint8Array(count)
    const scores = store ? scorePacked(store,embed(query),parts) : new Float32Array(0)
    self.postMessage({id,scores,parts},[scores.buffer,parts.buffer])
  }
}
