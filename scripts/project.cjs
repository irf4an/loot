const fs = require('node:fs')
const sites = require('../src/core/site-scripts.js')
const path = require('node:path')
const {execFileSync} = require('node:child_process')
const assert = require('node:assert/strict')

process.chdir(path.resolve(__dirname, '..'))
const read = name => fs.readFileSync(name, 'utf8').replace(/\r\n/g, '\n')

function nextTask() {
  const section = read('ROADMAP.md').split('\n## Langkah berikutnya\n')[1]?.split('\n## ')[0]?.trim()
  assert.ok(section, 'Bagian Langkah berikutnya di ROADMAP.md kosong atau tidak ditemukan')
  return section
}

// Manifest V3 uses classic scripts here. Include both the popup scripts
// and the worker imports that are not listed directly in the manifest.
function extensionFiles() {
  const manifest = JSON.parse(read('manifest.json'))
  assert.ok(!manifest.content_scripts && !manifest.host_permissions && !manifest.permissions.includes('bookmarks'))
  assert.ok(!fs.existsSync('loot-personal.json'),'Keep the private build in a separate folder.')
  assert.equal(manifest.manifest_version, 3)
  assert.match(manifest.version, /^\d+(?:\.\d+){0,3}$/)
  const worker = manifest.background.service_worker
  const popup = manifest.action.default_popup
  const files = new Set(['manifest.json', 'README.md', worker, popup])
  for (const entry of Object.values(sites)) {
    for (const name of [...entry.js, ...(entry.css || [])]) files.add(name)
  }
  for (const page of [popup, 'offscreen.html', 'library.html', 'wrapped.html']) {
    files.add(page)
    for (const [,name] of read(page).matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi)) files.add(name)
  }
  files.add('src/ui/library/library.css')
  assert.ok(!manifest.key && !manifest.permissions.includes('identity') && !manifest.optional_permissions.includes('identity'))
  files.add('src/ui/recap/wrapped.css')
  files.add('src/ui/popup/popup.css')
  files.add('src/ui/shared/images.css')
  // OFF-01 runs on demand through chrome.scripting, outside the manifest scripts.
  files.add('src/content/article-reader.js')
  files.add('semantic-worker.js')
  files.add('explore-worker.js')
  files.add('ocr-worker.js')
  files.add('src/intelligence/vision.js')
  files.add('assets/potion.bin')
  files.add('LICENSE')
  files.add('MODEL-LICENSE.md')
  for (const [,args] of read(worker).matchAll(/importScripts\(([^)]+)\)/g)) {
    for (const [,name] of args.matchAll(/["']([^"']+)["']/g)) files.add(name)
  }
  for (const name of files) {
    assert.doesNotMatch(path.basename(name),/^(?:cloud[.-]|library-cloud|public-endpoint|endpoint\.|access[.-]|loot-personal)/)
    if (name === 'LICENSE') { assert.ok(read(name).includes('PolyForm Noncommercial License 1.0.0')); continue }
    assert.match(name, /^(?:(?:src|assets)\/(?:[a-z0-9-]+\/)*)?[a-zA-Z0-9_][\w.-]*\.(js|css|html|json|md|bin)$/, 'Periksa jalur berkas ekstensi ' + name)
    assert.ok(fs.statSync(name).isFile(), name)
    if (/\.(?:js|css|html|json)$/.test(name)) {
      assert.doesNotMatch(read(name),/lootCloud|cloudPanel|publicOrigin|GOOGLE_CLIENT_SECRET|\/auth\/exchange/,name)
    }
  }
  return {version:manifest.version, files:[...files,...require('./ocr-assets.cjs')(),...require('./vision-assets.cjs')()]}
}

function verify() {
  const {version, files} = extensionFiles()
  assert.equal(require('node:crypto').hash('sha256',fs.readFileSync('assets/potion.bin')),
    '817788c58b0d8cc4e2ec869f272a69b8bceef4b9e80941da3cf2a67ff067c7ec','Model pencarian lokal tidak lengkap.')
  const scripts = fs.readdirSync('scripts').filter(file=>file.endsWith('.cjs')).map(file=>'scripts/'+file)
  for (const file of [...files, 'tests/sync.test.js', ...scripts]) {
    if (file.endsWith('.js') || file.endsWith('.cjs')) {
      execFileSync(process.execPath, ['--check', file], {stdio:'inherit'})
    }
  }
  for (const file of ['cloud/build.cjs','cloud/self-hosted.mjs','cloud/setup-oauth.mjs','cloud/extension/cloud-sync.js','cloud/extension/cloud-transport.js','cloud/extension/library-cloud.js']) execFileSync(process.execPath,['--check',file])
  nextTask()
  const docs = ['README.md', 'ROADMAP.md', 'AGENTS.md', 'CHANGELOG.md', 'docs/ARCHITECTURE.md', 'docs/TESTING.md',
    'docs/SELF-HOSTING.md','docs/cloud-sync.md','docs/BACKLOG.md', 'docs/INTEGRATION-WAVE-2.md', 'docs/QA-WAVE-2.md']
  for (const doc of docs) {
    for (const [,url] of read(doc).matchAll(/\[[^\]]+\]\(([^)]+)\)/g)) {
      if (/^(https?:|#)/.test(url)) continue
      const target = path.resolve(path.dirname(doc), url.split('#')[0])
      assert.ok(fs.existsSync(target), doc + ' merujuk berkas yang tidak ada ' + url)
    }
  }
  console.log('Loot ' + version + ' lulus pemeriksaan berkas, sintaks, dan dokumentasi.')
}

function zipPath(version,qa) {
  return path.join('dist',qa ? 'qa' : '', 'Loot-' + version + '.zip')
}

function packageContents(archive,files) {
  const tar = process.platform === 'win32' ? 'tar.exe' : 'bsdtar'
  const entries = execFileSync(tar, ['-tf', archive], {encoding:'utf8'}).trim().split(/\r?\n/)
  assert.deepEqual(entries.sort(), [...files].sort(), 'Daftar isi ZIP tidak sesuai')
  return tar
}

// Keep the existing unpacked source ID. Release ZIPs use a stable, extension key.
function packagedFile(file) {
  if (file!=='manifest.json') return fs.readFileSync(file)
  const manifest = JSON.parse(read(file))
  manifest.key = read('scripts/extension-key.txt').trim()
  return Buffer.from(JSON.stringify(manifest,null,2)+'\n')
}

function buildZip() {
  const {files, version} = extensionFiles()
  const archive = zipPath(version,process.argv.includes('--qa'))
  const tar = process.platform === 'win32' ? 'tar.exe' : 'bsdtar'
  fs.mkdirSync(path.dirname(archive), {recursive:true})
  const tmp = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'loot-manifest-'))
  try {
    fs.writeFileSync(path.join(tmp,'manifest.json'),packagedFile('manifest.json'))
    execFileSync(tar,['-a','-cf',archive,...files.filter(name=>name!=='manifest.json'),'-C',tmp,'manifest.json'],{stdio:'inherit'})
  } finally {
    fs.rmSync(tmp,{recursive:true,force:true})
  }
  packageContents(archive,files)
  console.log(archive + ' siap diuji (' + files.length + ' berkas).')
}

function smokeZip() {
  const {files, version} = extensionFiles()
  const archive = zipPath(version,true)
  const tar = packageContents(archive,files)
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'loot-zip-'))
  try {
    execFileSync(tar, ['-xf', archive, '-C', root])
    for (const file of files) {
      const extracted = path.join(root,file)
      assert.ok(fs.lstatSync(extracted).isFile() && packagedFile(file).equals(fs.readFileSync(extracted)),
        'Isi ZIP berbeda dengan sumber '+file)
    }
    console.log(files.length+' berkas ZIP sesuai sumber, membuka profil Edge sementara')
    execFileSync(process.execPath,[require.resolve('./ocr-benchmark.cjs'),'--smoke',root,...process.argv.slice(3)],{stdio:'inherit'})
  } finally {
    fs.rmSync(root,{recursive:true,force:true,maxRetries:5})
  }
}

function smokeSelfHosted() {
  const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'loot-self-hosted-'))
  try {
    const dir=require('../cloud/build.cjs').build(extensionFiles(),'https://sync.example.org',root)
    execFileSync(process.execPath,[require.resolve('./ocr-benchmark.cjs'),'--smoke',dir,'--quick','--self-hosted'],{stdio:'inherit'})
  } finally {
    fs.rmSync(root,{recursive:true,force:true,maxRetries:5})
  }
}

switch (process.argv[2]) {
  case 'qa-self-hosted': smokeSelfHosted(); break
  case 'roadmap': console.log(read('ROADMAP.md').trimEnd()); break
  case 'next': console.log(nextTask()); break
  case 'agents': console.log(read('AGENTS.md').trimEnd()); break
  case 'verify': verify(); break
  case 'self-hosted': require('../cloud/build.cjs').build(extensionFiles(),process.argv[3]); break
  case 'package': buildZip(); break
  case 'qa-zip': smokeZip(); break
  default: console.error('Pilih roadmap, next, agents, verify, package, atau qa-zip.'); process.exitCode = 2
}
