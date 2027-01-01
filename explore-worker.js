// One short-lived worker per explicit exploration. No browser history, URLs,
// user identifiers or persistent embeddings are needed.
importScripts('src/intelligence/discovery.js')
const stopWords = new Set(('dan atau untuk pada dalam tidak tapi jadi lagi bisa dengan kamu ini itu karena ada masih juga lebih baru kalau nggak sudah banget dari yang how your you that are this have and but not all can will out video photo reel gambar image post www https com').split(' '))

function features(rows) {
  const freq = new Map()
  const docs = rows.map(({title,body,tags})=>{
    const weights = new Map()
    function tokens(text,weight) {
      for (const token of normalizeText(text.replace(/https?:\/\/\S+/gi,' ')).split(' ')) {
        if (token.length < 2 || token.length > 35 || /^\d+$/.test(token) || filler.has(token) || stopWords.has(token)) continue
        const term = equivalents.get(token) || token
        weights.set(term,Math.max(weight,weights.get(term) || 0))
        if (weights.size >= 100) break
      }
    }
    tokens(title,1.4)
    tokens(tags,1.1)
    tokens(body,0.75)
    for (const term of weights.keys()) freq.set(term,1+(freq.get(term) || 0))
    return weights
  })
  return docs.map(weights=>{
    let norm = 0
    for (const [term,weight] of weights) {
      const value = weight*(1+Math.log((rows.length+1)/(1+freq.get(term))))
      weights.set(term,value)
      norm += value*value
    }
    for (const [term,value] of weights) weights.set(term,value/Math.sqrt(norm))
    return weights
  })
}

function overlap(a,b) {
  let score = 0
  for (const [term,weight] of a) score += weight*(b.get(term) || 0)
  return score
}

// Online leader clustering. Bound the candidate list for common words so a
// large library with a single recurring tag does not require an all-pairs scan.
function clusters(docs) {
  const leaders = new Map()
  const groups = []
  docs.forEach((doc,index)=>{
    if (!doc.size) return
    const candidates = new Set()
    const top = [...doc].sort((a,b)=>b[1]-a[1]).slice(0,10)
    for (const [term] of top) for (const group of leaders.get(term) || []) candidates.add(group)
    let best,score = 0.18
    for (const group of candidates) {
      const value = overlap(doc,docs[group[0]])
      if (value > score) { best = group; score = value }
    }
    if (best) return best.push(index)
    const group = [index]
    groups.push(group)
    for (const [term] of top) {
      const bucket = leaders.get(term) || []
      if (bucket.length >= 12) bucket.shift()
      bucket.push(group)
      leaders.set(term,bucket)
    }
  })
  return groups.filter(group=>group.length > 1).sort((a,b)=>b.length-a.length).map(indices=>{
    const words = new Map()
    for (const index of indices) for (const [term,value] of docs[index]) {
      const entry = words.get(term) || {count:0,total:0}
      entry.count++
      entry.total += value
      words.set(term,entry)
    }
    const name = [...words].filter(([,v])=>v.count > 1).sort((a,b)=>b[1].total-a[1].total)
      .slice(0,3).map(([term])=>term).join(' · ')
    return {name,indices}
  })
}

async function embedding(blob) {
  const bitmap = await createImageBitmap(blob)
  try {
    const {model} = await visionModel
    const pixels = visionPixels(bitmap)
    const vector = tf.tidy(()=>model.execute(tf.tensor4d(pixels,[1,224,224,3]),
      'module_apply_default/MobilenetV1/Logits/global_pool').dataSync())
    const norm = Math.sqrt(vector.reduce((n,x)=>n+x*x,0)) || 1
    return vector.map(x=>x/norm)
  } finally { bitmap.close() }
}

let reference
self.onmessage = async ({data})=>{
  try {
    if (data.action === 'reference') {
      importScripts('src/intelligence/vision.js')
      visionModel = loadVision()
      await visionModel
      reference = await embedding(data.blob)
      self.postMessage({ready:true})
    } else if (data.action === 'compare') {
      const vector = await embedding(data.blob)
      self.postMessage({score:vector.reduce((sum,v,i)=>sum+v*reference[i],0)})
    } else {
      const docs = features(data.rows)
      if (data.action === 'clusters') self.postMessage({groups:clusters(docs)})
      else {
        const scores = docs.map((doc,i)=>({index:i,score:i ? overlap(doc,docs[0]) : 0}))
        self.postMessage({matches:scores.filter(row=>row.score>=0.09).sort((a,b)=>b.score-a.score).slice(0,30)})
      }
    }
  } catch {
    // One damaged thumbnail must not discard matches already found.
    self.postMessage(data.action === 'compare' ? {skipped:true} : {error:true})
  }
}
