// Each verified Google subject owns a separate collection. Never accept an owner in a card request.
const hex = /^[a-f0-9]{64}$/
const headers = {'Cache-Control':'no-store','Referrer-Policy':'no-referrer',
  'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'"}
const text = (value,status=200)=>new Response(value,{status,headers})
const json = value=>Response.json(value,{headers})
const random = ()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('')
async function digest(value) {
  const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('')
}
function redirect(location,cookie) {
  return new Response(null,{status:302,headers:{...headers,Location:location,
    'Set-Cookie':'__Host-loot='+cookie+'; Path=/; Secure; HttpOnly; SameSite=Lax'}})
}
function allowed(id,env) {
  return /^[a-p]{32}$/.test(id) && env.EXTENSION_IDS.split(',').some(value=>value.trim()===id)
}
async function login(request,url,env) {
  const callback = url.origin+'/auth/callback'
  if (url.pathname==='/auth/start') {
    const id = url.searchParams.get('id')
    const challenge = url.searchParams.get('challenge')
    if (!allowed(id,env) || !hex.test(challenge)) return text('ID ekstensi belum diizinkan di Worker Loot.',403)
    const state = random()
    const params = new URLSearchParams({client_id:env.GOOGLE_CLIENT_ID,redirect_uri:callback,
      response_type:'code',scope:'openid email',prompt:'select_account',state})
    return redirect('https://accounts.google.com/o/oauth2/v2/auth?'+params,
      [state,id,challenge].join('.')+'; Max-Age=600')
  }
  const cookie = (request.headers.get('Cookie') || '').split(/;\s*/).find(c=>c.startsWith('__Host-loot='))
  const [state,id,challenge] = (cookie || '').slice('__Host-loot='.length).split('.')
  if (!hex.test(state) || !allowed(id,env) || !hex.test(challenge) || state!==url.searchParams.get('state')) {
    return text('Sesi login kedaluwarsa. Kembali ke Loot.',403)
  }
  const finish = result=>redirect('https://'+id+'.chromiumapp.org/cloud#'+result,'; Max-Age=0')
  const code = url.searchParams.get('code')
  if (!code) return finish('cancel')
  const tokens = await fetch('https://oauth2.googleapis.com/token',{method:'POST',redirect:'manual',headers:{'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({code,client_id:env.GOOGLE_CLIENT_ID,client_secret:env.GOOGLE_CLIENT_SECRET,
      redirect_uri:callback,grant_type:'authorization_code'}).toString()}).catch(()=>null)
  if (!tokens) return finish('network')
  if (!tokens.ok) return finish('config')
  const {access_token} = await tokens.json()
  const info = await fetch('https://openidconnect.googleapis.com/v1/userinfo',
    {headers:{Authorization:'Bearer '+access_token},redirect:'manual'}).catch(()=>null)
  if (!info) return finish('network')
  if (!info.ok) return finish('denied')
  const user = await info.json()
  if (typeof user.sub!=='string' || !user.sub || typeof user.email!=='string' ||
      !user.email.includes('@') || user.email_verified!==true) return finish('denied')
  if (!env.LOOT_EMAIL || user.email.toLowerCase()!==env.LOOT_EMAIL.trim().toLowerCase()) return finish('denied')
  const scope = await digest('google:'+user.sub)
  const db = env.DB
  const grant = random()
  const now = Date.now()
  await db.batch([
    db.prepare('DELETE FROM public_grants WHERE expires<=?').bind(now),
    db.prepare('DELETE FROM public_sessions WHERE expires<=?').bind(now),
    db.prepare('INSERT INTO public_grants(code,challenge,expires,scope,email) VALUES(?,?,?,?,?)')
      .bind(await digest(grant),challenge,now+60000,scope,user.email)
  ])
  return finish(grant)
}

async function exchange(request,env) {
  const code = request.headers.get('X-Loot-Code')
  const proof = request.headers.get('X-Loot-Proof')
  if (!hex.test(code) || !hex.test(proof)) return text('Invalid',401)
  const db = env.DB
  const row = await db.prepare('DELETE FROM public_grants WHERE code=? AND challenge=? AND expires>? RETURNING scope,email')
    .bind(await digest(code),await digest(proof),Date.now()).first()
  if (!row) return text('Expired',401)
  const token = random()
  const {scope,email} = row
  const expires = Date.now()+30*86400000
  await db.prepare('INSERT INTO public_sessions(digest,scope,expires) VALUES(?,?,?)')
    .bind(await digest(token),scope,expires).run()
  return json({token,email,expires,scope})
}

async function route(request,env) {
  const url = new URL(request.url)
  if (url.origin!==env.PUBLIC_ORIGIN) return text('Unexpected origin',403)
  const path = url.pathname
  const method = request.method
  if (path==='/health' && method==='GET') return json({service:'loot-self-hosted',configured:!!(env.LOOT_EMAIL && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.DB && env.EXTENSION_IDS)})
  if (!env.LOOT_EMAIL || !env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.EXTENSION_IDS || !env.DB) {
    return text('Konfigurasi Loot belum lengkap.',503)
  }
  if (method==='GET' && ['/auth/start','/auth/callback'].includes(path)) return login(request,url,env)
  if (method==='POST' && path==='/auth/exchange') return exchange(request,env)
  const token = /^Bearer ([a-f0-9]{64})$/.exec(request.headers.get('Authorization'))?.[1]
  if (!token) return text('Unauthorized',401)
  const hash = await digest(token)
  const db = env.DB
  const session = await db.prepare('SELECT scope FROM public_sessions WHERE digest=? AND expires>?')
    .bind(hash,Date.now()).first()
  if (!session?.scope) return text('Unauthorized',401)
  if (method==='POST' && path==='/auth/logout') {
    await db.prepare('DELETE FROM public_sessions WHERE digest=?').bind(hash).run()
    return text('OK')
  }
  if (method==='GET' && path==='/cards') {
    const after = url.searchParams.get('after') || ''
    if (after && !hex.test(after)) return text('Invalid cursor',400)
    const {results} = await db.prepare('SELECT id,rev FROM public_cards WHERE scope=? AND id>? ORDER BY id LIMIT 500').bind(session.scope,after).all()
    return json(results)
  }
  const id = /^\/cards\/([a-f0-9]{64})$/.exec(path)?.[1]
  if (!id) return text('Not found',404)
  if (method==='GET') {
    const row = await db.prepare('SELECT payload,rev FROM public_cards WHERE scope=? AND id=?').bind(session.scope,id).first()
    if (!row) return text('Missing',404)
    return new Response(row.payload,{headers:{...headers,'X-Loot-Revision':row.rev}})
  }
  if (method!=='PUT') return text('Invalid method',405)
  const previous = request.headers.get('X-Loot-Revision')
  if (previous!=='new' && !hex.test(previous)) return text('Missing revision',400)
  const size = Number(request.headers.get('Content-Length'))
  if (!Number.isSafeInteger(size) || size<1 || size>1950000) return text('Size limit',413)
  const payload = await request.text()
  if (!payload || payload.length!==size || !/^[a-zA-Z0-9+/]+={0,2}$/.test(payload)) return text('Invalid body',400)
  const rev = random()
  // Both paths are single, conditional writes. A stale device cannot overwrite
  // a newer record, even if it read the manifest just before another upload.
  // Enforce the per-account limit inside the conditional write, even with concurrent devices.
  const limit = 50*1024*1024
  const scope = session.scope
  const usage = '(SELECT COALESCE(SUM(bytes),0) FROM public_cards WHERE scope=?)'
  const statement = previous==='new'
    ? db.prepare('INSERT OR IGNORE INTO public_cards(scope,id,rev,payload,bytes) SELECT ?,?,?,?,? WHERE '+usage+'+?<=?')
        .bind(scope,id,rev,payload,size,scope,size,limit)
    : db.prepare('UPDATE public_cards SET rev=?,payload=?,bytes=? WHERE scope=? AND id=? AND rev=? AND '+usage+'-bytes+?<=?')
        .bind(rev,payload,size,scope,id,previous,scope,size,limit)
  const result = await statement.run()
  if (result.meta.changes) return json({rev})
  const current = await db.prepare('SELECT rev FROM public_cards WHERE scope=? AND id=?').bind(scope,id).first()
  return (current?.rev || 'new')===previous ? text('Quota',507) : text('Conflict',409)
}

export default {
  async fetch(request,env) {
    try { return await route(request,env) }
    catch { return text('Loot Cloud tidak tersedia.',503) }
  }
}
