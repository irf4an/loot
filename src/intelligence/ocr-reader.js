// The service worker dispatches a single image at a time. Terminate a stuck
// WebAssembly worker without interrupting a Saved scan in this document.
let imageReader
let cancelRead
function stopImageReader() {
  imageReader?.terminate()
  imageReader = undefined
  cancelRead?.()
}

function readImageText(image,visionOnly,objects) {
  return new Promise(resolve=>{
    if (cancelRead) return resolve({error:true})
    imageReader ||= new Worker('ocr-worker.js')
    const finish = result=>{
      clearTimeout(timeout)
      cancelRead = undefined
      resolve(result)
    }
    const reader = imageReader
    let timeout = setTimeout(stopImageReader,20000)
    let classifying = objects && !visionOnly
    const partial = {error:true}
    cancelRead = ()=>finish(partial)
    imageReader.onerror = event=>{
      event.preventDefault()
      if (reader === imageReader) stopImageReader()
    }
    imageReader.onmessage = ({data})=>{
      if (reader !== imageReader) return
      // The two models run sequentially. Only the switch to OCR renews the deadline.
      if (data.phase === 'ocr') {
        if (!classifying) return
        classifying = false
        if (Array.isArray(data.visualLabels)) partial.visualLabels = data.visualLabels
        clearTimeout(timeout)
        timeout = setTimeout(stopImageReader,20000)
        return
      }
      // Classification may have succeeded before the text engine failed.
      finish(data)
      if (data.error) stopImageReader()
    }
    imageReader.postMessage({image,visionOnly,objects})
  })
}
