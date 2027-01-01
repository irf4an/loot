// Runs only in the local image worker. A label is an estimate for the whole photo.
let visionModel
async function loadVision() {
  // Give the bundled generator runtime a global binding. Otherwise its
  // strict-mode fallback tries dynamic code generation, disallowed by MV3.
  globalThis.regeneratorRuntime = undefined
  importScripts('assets/vision/tf.min.js')
  await tf.setBackend('cpu')
  const [model,labels]=await Promise.all([
    tf.loadGraphModel(new URL('assets/vision/model.json',self.location.href).href),
    fetch('assets/vision/labels.json').then(response=>response.json())
  ])
  return {model,labels}
}

// Retain the English class and common Indonesian names for search.
function objectName(id) {
  if (id>=151 && id<=268) return 'anjing'
  if (id>=281 && id<=285) return 'kucing'
  if (id>=7 && id<=24 || id>=80 && id<=100 || id>=127 && id<=146) return 'burung'
  if (id===958) return 'jerami'
  if (id>=924 && id<=968) return ({
    928:'es krim',933:'burger',948:'apel',949:'stroberi',950:'jeruk',953:'nanas',954:'pisang',
    959:'pasta',966:'anggur merah',967:'kopi',968:'cangkir'
  })[id] || 'makanan'
  return ({
    1:'ikan',2:'hiu',3:'hiu',31:'kura-kura',207:'anjing',282:'kucing',292:'harimau',
    331:'kelinci',386:'gajah',388:'panda',402:'gitar',404:'pesawat',409:'jam analog',
    414:'ransel',415:'toko roti',430:'bola basket',444:'sepeda',466:'kereta api',
    468:'taksi',487:'ponsel',504:'cangkir kopi',505:'teko kopi',508:'keyboard komputer',
    518:'helm',526:'meja',527:'komputer',530:'jam digital',531:'jam tangan',532:'meja makan',
    546:'gitar listrik',547:'kereta api',550:'mesin kopi',579:'piano',613:'game',620:'laptop',
    624:'perpustakaan',650:'mikrofon',664:'monitor',670:'motor',671:'sepeda',672:'tenda',
    673:'mouse komputer',681:'laptop',732:'kamera',759:'kamera',762:'restoran',
    770:'sepatu lari',779:'bus',782:'layar',805:'bola sepak',809:'mangkuk sup',
    817:'mobil sport',820:'kereta api',839:'jembatan',849:'teko',851:'televisi',879:'payung',
    889:'biola',892:'jam dinding',898:'botol air',916:'situs web',917:'komik',922:'menu',
    970:'gunung',972:'tebing',973:'terumbu karang',975:'danau',978:'pantai',980:'gunung berapi',
    985:'bunga'
  })[id]
}

function visualTags(scores,labels) {
  let id=0
  for (let i=1;i<scores.length;i++) if (scores[i]>scores[id]) id=i
  if (!(scores[id]>=0.35) || !labels[id]) return []
  const names=new Set([objectName(id),labels[id].toLowerCase()])
  if (id>=924 && id<=965 && id!==958) names.add('makanan')
  return [...names].filter(Boolean)
}

function visionPixels(bitmap) {
  const canvas=new OffscreenCanvas(224,224)
  const context=canvas.getContext('2d')
  const edge=Math.min(bitmap.width,bitmap.height)
  context.drawImage(bitmap,(bitmap.width-edge)/2,(bitmap.height-edge)/2,edge,edge,0,0,224,224)
  const rgba=context.getImageData(0,0,224,224).data
  const rgb=new Float32Array(224*224*3)
  for (let i=0,j=0;i<rgba.length;i++) if (i%4!==3) rgb[j++]=rgba[i]/255
  return rgb
}

async function recognizePhoto(bitmap) {
  visionModel ||= loadVision()
  const {model,labels}=await visionModel
  const rgb=visionPixels(bitmap)
  const scores=tf.tidy(()=>{
    const logits=model.predict(tf.tensor4d(rgb,[1,224,224,3]))
    return tf.softmax(logits.slice([0,1],[-1,1000])).dataSync()
  })
  return visualTags(scores,labels)
}
