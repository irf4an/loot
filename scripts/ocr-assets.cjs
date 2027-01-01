// Ship only the LSTM WebAssembly build and the two compact language packs.
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname,'..')
const files = new Map()
for (const name of ['tesseract-core-lstm.js','tesseract-core-lstm.wasm','LICENSE']) {
  files.set('assets/ocr/'+name,'tesseract.js-core/'+name)
}
for (const language of ['ind','eng']) {
  const name = language+'.traineddata.gz'
  files.set('assets/ocr/'+name,'@tesseract.js-data/'+language+'/4.0.0_best_int/'+name)
}

function assets(copy = false) {
  if (copy) fs.mkdirSync(path.join(root,'assets/ocr'),{recursive:true})
  for (const [name,moduleFile] of files) {
    const target = path.join(root,name)
    const source = path.join(root,'node_modules',moduleFile)
    if (copy) fs.copyFileSync(source,target)
    if (!fs.readFileSync(source).equals(fs.readFileSync(target))) throw Error('Run npm run ocr:assets to refresh '+name)
  }
  return [...files.keys()]
}
if (require.main === module) assets(true)
module.exports = assets
