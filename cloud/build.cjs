// This builder is invoked explicitly. The local package never reads a server setting.
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const assert = require('node:assert/strict')
const read = file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8').replace(/\r\n/g,'\n')
function overlay(origin) {
  if (typeof origin!=='string' || origin.length>261 ||
      !/^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(origin) ||
      new URL(origin).origin!==origin) throw Error('Provide your own HTTPS origin, without a path or trailing slash.')
  const asset=name=>read('cloud/extension/'+name).replaceAll('__SYNC_ORIGIN__',origin)
  function insert(source,anchor,extra) {
    assert.equal(source.split(anchor).length,2,'Missing or ambiguous hook: '+anchor)
    return source.replace(anchor,()=>extra+anchor)
  }
  const html=insert(read('library.html'),'      <h3>Simpan otomatis dari situs',asset('panel.html'))
  const worker=insert(read('worker.js'),'  dispatchMessage(message,sender,reply)\n',asset('route.txt'))
  return {
    'worker.js':worker+"\nimportScripts('endpoint.js')\nimportScripts('cloud-transport.js')\nimportScripts('cloud-sync.js')\n",
    'library.html':insert(html,'  <script src="src/ui/library/library.js">','  <script src="endpoint.js"></script>\n  <script src="library-cloud.js"></script>\n'),
    'src/ui/library/library.css':read('src/ui/library/library.css')+'\n'+asset('panel.css'),
    'src/ui/library/library.js':insert(read('src/ui/library/library.js'),'  sourceAccess.render()','  refreshPublicCloud()\n'),
    'endpoint.js':asset('endpoint.js'),
    'cloud-sync.js':asset('cloud-sync.js'),
    'cloud-transport.js':asset('cloud-transport.js'),
    'library-cloud.js':asset('library-cloud.js'),
    'README.md':read('docs/cloud-sync.md')
  }
}

function build({files,version},origin,qaDir) {
  const extra=overlay(origin)
  const tag=crypto.hash('sha256',origin).slice(0,16)
  const keyPath=path.join(qaDir || __dirname,'instance-'+tag+'.pub')
  if (!fs.existsSync(keyPath)) {
    const {publicKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048})
    fs.writeFileSync(keyPath,publicKey.export({type:'spki',format:'der'}).toString('base64'),{flag:'wx'})
  }
  const manifest=JSON.parse(read('manifest.json'))
  manifest.name='Loot Self-hosted'
  manifest.key=fs.readFileSync(keyPath,'utf8').trim()
  manifest.optional_permissions.push('identity')
  extra['manifest.json']=JSON.stringify(manifest,null,2)+'\n'
  const id=crypto.hash('sha256',Buffer.from(manifest.key,'base64')).slice(0,32)
    .replace(/./g,c=>String.fromCharCode(97+parseInt(c,16)))
  const dir=path.join(qaDir || 'dist','Loot-Self-Hosted-'+tag+'-'+version)
  fs.mkdirSync(dir,{recursive:true})
  for (const name of new Set([...files,...Object.keys(extra)])) {
    const dest=path.join(dir,name)
    fs.mkdirSync(path.dirname(dest),{recursive:true})
    if (Object.hasOwn(extra,name)) fs.writeFileSync(dest,extra[name])
    else fs.copyFileSync(name,dest)
  }
  if (qaDir) return dir
  console.log('Load unpacked:',dir)
  console.log('EXTENSION_IDS='+id)
  console.log('PUBLIC_ORIGIN='+origin)
  console.log('Google redirect URI:',origin+'/auth/callback')
}
module.exports={overlay,build}
