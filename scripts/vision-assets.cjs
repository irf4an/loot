// Model and labels are installed at build time. Never fetch them at runtime.
const fs = require('node:fs')
const path = require('node:path')
const {createHash} = require('node:crypto')
const root = path.resolve(__dirname,'..','assets/vision')
const base = 'https://tfhub.dev/google/imagenet/mobilenet_v1_075_224/classification/1/'
const hashes = {
  'model.json':'a0e5ca28c7670623fbeece1d66600c810db87d66540d9dcf0dfcc19941d656a5',
  'group1-shard1of3.bin':'5d991cd96e2042de8bd86bf35e5cab14490abc1322c60af1f2cfefec56b8efd7',
  'group1-shard2of3.bin':'a84d2462b087fac601b46842bc832d291e57df388c808787cba1d5f33385fe30',
  'group1-shard3of3.bin':'4624f474754109c96ebccbcb75c087efcffa34b8db401aa1b5b74059b5e97d8b'
}
function verify(name,data) {
  if (createHash('sha256').update(data).digest('hex') !== hashes[name]) throw Error('Unexpected model asset '+name)
}
function assets(copy=false) {
  const labels = require('@tensorflow-models/mobilenet/dist/imagenet_classes').IMAGENET_CLASSES
  const vendor = {
    'tf.min.js':fs.readFileSync(path.resolve(root,'../../node_modules/@tensorflow/tfjs/dist/tf.min.js')),
    'labels.json':Buffer.from(JSON.stringify(Object.values(labels).map(label=>label.split(',')[0])))
  }
  for (const name of Object.keys(hashes)) verify(name,fs.readFileSync(path.join(root,name)))
  for (const [name,data] of Object.entries(vendor)) {
    const target=path.join(root,name)
    if (copy) fs.writeFileSync(target,data)
    if (!data.equals(fs.readFileSync(target))) throw Error('Run npm run vision:assets')
  }
  return [...Object.keys(hashes),...Object.keys(vendor)].map(file=>'assets/vision/'+file)
}
if (require.main===module) {
  fs.mkdirSync(root,{recursive:true})
  Promise.all(Object.keys(hashes).map(async name=>{
    const file=path.join(root,name)
    if (fs.existsSync(file)) return
    const response=await fetch(base+name+'?tfjs-format=file')
    if (!response.ok) throw Error('Download failed '+name)
    const data=Buffer.from(await response.arrayBuffer())
    verify(name,data)
    fs.writeFileSync(file,data)
  })).then(()=>assets(true))
}
module.exports=assets
