// Operator-only helper. No OAuth secrets in the ZIP, command line, logs or generated files.
import {readFileSync} from 'node:fs'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'

const worker = 'loot-self-hosted'
const directory = fileURLToPath(new URL('.',import.meta.url))

export function validate(client,config) {
  const origin=config?.vars?.PUBLIC_ORIGIN
  if (config?.name!==worker || !/^https:\/\/[a-z0-9.-]+\.[a-z]+$/.test(origin) ||
      !config.routes?.some(route=>route.custom_domain && 'https://'+route.pattern===origin) ||
      !config?.d1_databases?.some(db=>db.binding==='DB' && db.database_name===worker)) {
    throw Error('Target harus Worker dan D1 khusus Loot Self-hosted.')
  }
  const web=client?.web
  if (!web?.project_id || web.project_id==='loot-personal') throw Error('Gunakan OAuth Web application dari project Google sendiri.')
  if (!Array.isArray(web.redirect_uris) || !web.redirect_uris.includes(origin+'/auth/callback')) {
    throw Error('Redirect URI server belum terdaftar. Perbarui client lalu unduh ulang JSON.')
  }
  if (typeof web.client_id!=='string' || !web.client_id.endsWith('.apps.googleusercontent.com') ||
      typeof web.client_secret!=='string' || !web.client_secret.trim()) throw Error('Kredensial Google belum lengkap.')
  return {GOOGLE_CLIENT_ID:web.client_id,GOOGLE_CLIENT_SECRET:web.client_secret}
}

function load(file) {
  try { return JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,'')) }
  catch { throw Error('Berkas konfigurasi tidak ditemukan atau JSON tidak valid. Periksa lokasi berkas.') }
}

function wrangler(args,input) {
  const result=spawnSync(process.execPath,[process.env.LOOT_WRANGLER_JS || join(directory,'../node_modules/wrangler/bin/wrangler.js'),
    'secret',...args,'--name',worker,'--config','wrangler.self-hosted.jsonc'],{
    cwd:directory,input,encoding:'utf8',timeout:60000,
    env:{...process.env,WRANGLER_HIDE_BANNER:'true',WRANGLER_SEND_METRICS:'false'}
  })
  if (result.status!==0) throw Error('Periksa instalasi dan sesi Wrangler, lalu periksa status secret Worker sendiri.')
  return result.stdout
}

if (import.meta.main) {
  try {
    const file=process.argv[2] || join(homedir(),'Downloads','loot-self-hosted-oauth.json')
    const secrets=validate(load(file),load(join(directory,'wrangler.self-hosted.jsonc')))
    console.log('Project dan callback Loot Self-hosted sesuai.')
    if (process.argv.includes('--apply')) {
      let names
      try { names=JSON.parse(wrangler(['list','--format','json'])).map(entry=>entry.name) }
      catch { throw Error('Tidak bisa memeriksa secret. Periksa Wrangler.') }
      if (names.some(name=>Object.hasOwn(secrets,name))) throw Error('Secret sudah ada. Pemasangan awal tidak akan mengganti kredensial aktif.')
      wrangler(['bulk'],JSON.stringify(secrets)+'\n')
      console.log('Kredensial terpasang. Periksa /health dan login Google.')
    }
  } catch(error) {
    console.error(error.message)
    process.exitCode=1
  }
}
