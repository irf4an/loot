// Synthetic retrieval check. Never read the user's browser profile.
const fs = require('node:fs')
const vm = require('node:vm')
const path = require('node:path')
const code = ['src/core/scan.js','src/intelligence/discovery.js','src/intelligence/semantic.js','semantic-worker.js'].map(name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8'))
const ctx = vm.createContext({URL,TextDecoder})
vm.runInContext(code.join(';\n'),ctx)
const now = new Date(2026,11,25)
const examples = [
  ['A cat with a construction helmet','meme kucing pake helm proyek'],
  ['Japanese wooden computer desk','video orang Jepang bikin meja komputer dari kayu'],
  ['Ramen dekat Stasiun Sudirman Jakarta','ramen station jkt'],
  ['Bandung coffee shop with an anime corner','ngopi di kafe anime Bandung'],
  ['White hair fantasy anime','anime yang rambut putih'],
  ['Resep ayam bakar','resep ayam'],
  ['Figma component library','figma component'],
  ['Tutorial desain dashboard React','cara bikin dashboard react'],
  ['Rekomendasi laptop untuk kerja','notebook buat kerja'],
  ['Bandung coffee roasters','kopi Bandung bulan lalu'],
  ['Website animasi planet warna hitam','black website planet animation'],
  ['Musik untuk belajar','musik untuk belajar']
]
const records = examples.map(([title],key)=>({title,key,source:'Threads',
  at:key===9 ? +new Date(2026,10,14) : +now, video:key===1 ? {} : undefined}))
const distractors = ['Kucing rumahan','Coffee corner','Anime Jepang','Jadwal kereta Jakarta',
  'Belajar React','Laptop gaming','Wooden chair','Website portfolio','Bandung travel','Resep ramen']
while (records.length < 1000) {
  const key=records.length
  records.push({key,source:'Facebook',title:distractors[key%distractors.length]+' '+key,at:+now})
}
const index=records.map(ctx.indexCard)
const bytes=Buffer.byteLength(JSON.stringify(index.map(({labels,text,terms})=>[labels,text,[...terms]])))
const queries=examples.map(([,query])=>query)
function measure(name,search) {
  const correct=queries.filter((query,i)=>search(query)[0]?.key===i).length
  const times=[]
  for(let i=0;i<20;i++) {
    for(const query of queries) {
      const start=performance.now()
      search(query)
      times.push(performance.now()-start)
    }
  }
  times.sort((a,b)=>a-b)
  console.log(name,{correct,total:queries.length,medianMs:times[Math.floor(times.length/2)].toFixed(2)})
}
console.log({cards:records.length,indexBytes:bytes})
measure('Literal',query=>records.filter(item=>ctx.matchesQuery(item,query.toLowerCase())))
measure('Memory',query=>ctx.searchCards(index,query,'','',now).map(card=>card.item))

// A separate set of paraphrases outside the fixed synonym vocabulary.
const paraphrases = [
  ['Tips mengatur keuangan dan anggaran belanja','menghemat uang'],
  ['Lowongan kerja untuk lulusan baru','cari pekerjaan'],
  ['Train station and railway tickets','transportasi umum'],
  ['Latihan fisik di gym','healthy exercise'],
  ['Resep nasi goreng pedas','makanan berbumbu'],
  ['Kopi susu enak di kafe Bandung','minuman berkafein'],
  ['Review smartphone Android terbaru','membeli ponsel'],
  ['Cats and dogs playing','hewan peliharaan'],
  ['Belajar coding frontend javascript','bahasa pemrograman'],
  ['Mencari tempat tinggal yang terjangkau','akomodasi murah'],
  ['Bengkel motor dan mobil','kendaraan roda dua'],
  ['Beasiswa kuliah ke luar negeri','biaya pendidikan']
]
const corpus = index.slice()
paraphrases.forEach(([title],key)=>{corpus[key]=ctx.indexCard({...records[key],title})})
const start = performance.now()
const buffer = fs.readFileSync(path.join(__dirname,'..','assets/potion.bin'))
const encode = ctx.createEncoder(buffer.buffer.slice(buffer.byteOffset,buffer.byteOffset+buffer.length))
const loaded = performance.now()
const vectors = corpus.map(card=>ctx.semanticDocument(card).map(text=>text && encode(text)))
const ready = performance.now()
const times = []
let memory = 0, hybrid = 0
for (const [key,[,text]] of paraphrases.entries()) {
  const query = ctx.memoryQuery(text,now)
  if (ctx.searchCards(corpus,query)[0]?.item.key === key) memory++
  const before = performance.now()
  const vector = encode(query.words.join(' '))
  const values = ctx.scoreDocuments(vectors,vector)
  const scores = new Map(corpus.map((card,i)=>[card.item.key,values[i]]))
  if (ctx.searchCards(corpus,query,'','',now,scores)[0]?.item.key === key) hybrid++
  times.push(performance.now()-before)
}
console.log('Paraphrases',{memory,hybrid,total:paraphrases.length,loadMs:Math.round(loaded-start),
  indexMs:Math.round(ready-loaded),medianMs:times.sort((a,b)=>a-b)[Math.floor(times.length/2)].toFixed(2)})
