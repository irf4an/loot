// The only requests from this worker are for the extension's own OCR assets.

async function loadEngine() {
  importScripts('assets/ocr/tesseract-core-lstm.js')
  const core = await TesseractCore({
    locateFile:name=>new URL('assets/ocr/'+name,self.location.href).href,
    TesseractProgress(){}, printErr(){}
  })
  for (const language of ['ind','eng']) {
    const response = await fetch('assets/ocr/'+language+'.traineddata.gz')
    if (!response.ok) throw Error('Missing language data')
    const stream = response.body.pipeThrough(new DecompressionStream('gzip'))
    core.FS.writeFile('/'+language+'.traineddata',new Uint8Array(await new Response(stream).arrayBuffer()))
  }
  const api = new core.TessBaseAPI()
  if (api.Init(null,'ind+eng',1,null)) throw Error('OCR initialization failed')
  // Sparse text handles captions, screenshots and unrelated blocks of text.
  api.SetVariable('tessedit_pageseg_mode','11')
  api.SetVariable('user_defined_dpi','160')
  return {core,api}
}

// Keep small text legible without scaling large screenshots to 1800px.
function textScale(width,height) {
  const edge = Math.max(width,height)
  return Math.min(2,Math.max(768/edge,Math.min(1,1280/edge)),Math.sqrt(1200000/(width*height)))
}

// Convert directly to the engine's grayscale PGM input. Normalize each line's
// background independently so a dark banner can coexist with a light body.
function textRaster({width,height,data}) {
  const header = new TextEncoder().encode('P5\n'+width+' '+height+'\n255\n')
  const bytes = new Uint8Array(header.length+width*height)
  bytes.set(header)
  for (let y=0;y<height;y++) {
    const start = header.length+y*width
    let dark = 0
    for (let x=0,i=y*width*4;x<width;x++,i+=4) {
      const gray = (77*data[i]+150*data[i+1]+29*data[i+2])>>8
      if (gray<120) dark++
      bytes[start+x] = gray
    }
    const invert = dark > width*0.6
    for (let i=start;i<start+width;i++) {
      const value = invert ? 255-bytes[i] : bytes[i]
      bytes[i] = Math.min(255,Math.max(0,(value-24)*1.25))
    }
  }
  return bytes
}

async function prepareImage(image,result,visionOnly,objects) {
  const bytes = Uint8Array.from(atob(image.split(',')[1]),char=>char.charCodeAt(0))
  const bitmap = await createImageBitmap(new Blob([bytes]))
  try {
    if (objects) {
      try {
        if (typeof recognizePhoto === 'undefined') importScripts('src/intelligence/vision.js')
        result.visualLabels = await recognizePhoto(bitmap)
      } catch { /* Keep OCR available even if the visual model cannot load. */ }
      if (!visionOnly) self.postMessage({phase:'ocr',...result})
    }
    if (visionOnly) return
    const scale = textScale(bitmap.width,bitmap.height)
    const canvas = new OffscreenCanvas(Math.max(1,Math.round(bitmap.width*scale)),Math.max(1,Math.round(bitmap.height*scale)))
    const context = canvas.getContext('2d')
    context.fillStyle = 'white'
    context.fillRect(0,0,canvas.width,canvas.height)
    context.drawImage(bitmap,0,0,canvas.width,canvas.height)
    return textRaster(context.getImageData(0,0,canvas.width,canvas.height))
  } finally { bitmap.close() }
}

let engine
self.onmessage = async ({data})=>{
  const result = {}
  try {
    const raster = await prepareImage(data?.image,result,data?.visionOnly,data?.objects)
    if (data?.visionOnly) return self.postMessage(result)
    engine ||= loadEngine()
    const {core,api} = await engine
    core.FS.writeFile('/input',raster)
    try {
      if (api.SetImageFile(1,0) === 1 || api.Recognize(null) !== 0) throw Error('Image unreadable')
      const text = api.MeanTextConf() >= 35 ? api.GetUTF8Text() : ''
      result.text = text.slice(0,6000)
    } finally {
      core.FS.unlink('/input')
      api.Clear()
    }
  } catch { result.error = true }
  self.postMessage(result)
}
