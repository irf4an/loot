import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {hash} from 'node:crypto'
import worker from './self-hosted.mjs'
import {validate} from './setup-oauth.mjs'

function database(t) {
  const db = new DatabaseSync(':memory:')
  t.after(()=>db.close())
  db.exec(readFileSync(new URL('schema.sql',import.meta.url),'utf8'))
  return {
    prepare(sql) {
      const stmt=db.prepare(sql)
      return {bind:(...args)=>({
        first:()=>stmt.get(...args),
        all:()=>({results:stmt.all(...args)}),
        run:()=>({meta:stmt.run(...args)})
      })}
    },
    batch:tasks=>tasks.map(task=>task.run())
  }
}

test('Self-hosted Worker scopes grants, sessions, revisions and quotas to Google subject',async t=>{
  const origin='https://example.org'
  const id='b'.repeat(32)
  const env={LOOT_EMAIL:'other@example.org',GOOGLE_CLIENT_ID:'test',GOOGLE_CLIENT_SECRET:'test',EXTENSION_IDS:id,PUBLIC_ORIGIN:origin,DB:database(t)}
  const route=(path,params)=>worker.fetch(new Request(origin+path,params),env)
  let sub='first'
  t.mock.method(globalThis,'fetch',async url=>{
    if (url==='https://oauth2.googleapis.com/token') return Response.json({access_token:'fixture'})
    assert.equal(url,'https://openidconnect.googleapis.com/v1/userinfo')
    return Response.json({sub,email:'same@example.org',email_verified:true})
  })
  const proof='1'.repeat(64)
  const query='?id='+id+'&challenge='+hash('sha256',proof)
  assert.equal((await route('/auth/start'+query.replace(id,'a'.repeat(32)))).status,403)
  async function connect() {
    const start=await route('/auth/start'+query)
    const state=new URL(start.headers.get('location')).searchParams.get('state')
    const headers={Cookie:start.headers.get('set-cookie').split(';')[0]}
    assert.equal((await route('/auth/callback?code=ok&state=bad',{headers})).status,403)
    const callback=await route('/auth/callback?code=ok&state='+state,{headers})
    const code=new URL(callback.headers.get('location')).hash.slice(1)
    const redeem=value=>route('/auth/exchange',{method:'POST',headers:{'X-Loot-Code':code,'X-Loot-Proof':value}})
    assert.equal((await redeem('2'.repeat(64))).status,401)
    const {token,scope}=await (await redeem(proof)).json()
    assert.equal((await redeem(proof)).status,401)
    const get=(path,method='GET',rev='new')=>route(path,{method,
      headers:{Authorization:'Bearer '+token,'X-Loot-Revision':rev,'Content-Length':'4'},
      body:method==='PUT'?'YQ==':undefined})
    return {get,scope}
  }
  const denied=await route('/auth/start'+query)
  const state=new URL(denied.headers.get('location')).searchParams.get('state')
  const deniedCallback=await route('/auth/callback?code=ok&state='+state,{headers:{Cookie:denied.headers.get('set-cookie').split(';')[0]}})
  assert.ok(deniedCallback.headers.get('location').endsWith('#denied'))
  env.LOOT_EMAIL='same@example.org'
  const a=await connect()
  const path='/cards/'+'c'.repeat(64)
  const first=await (await a.get(path,'PUT')).json()
  assert.match(first.rev,/^[a-f0-9]{64}$/)
  assert.equal((await a.get(path,'PUT')).status,409)
  assert.equal((await a.get(path,'PUT',first.rev)).status,200)
  sub='second'
  const b=await connect()
  assert.notEqual(a.scope,b.scope)
  assert.deepEqual(await (await b.get('/cards?scope='+a.scope)).json(),[])
  assert.equal((await b.get(path)).status,404)
  assert.equal((await b.get(path,'PUT',first.rev)).status,409)
  assert.equal((await b.get(path,'PUT')).status,200)
  env.DB.prepare('UPDATE public_cards SET bytes=? WHERE scope=?').bind(50*1024*1024,a.scope).run()
  assert.equal((await a.get('/cards/'+'d'.repeat(64),'PUT')).status,507)
  assert.equal((await b.get('/cards/'+'d'.repeat(64),'PUT')).status,200)
  assert.equal((await a.get('/auth/logout','POST')).status,200)
  assert.equal((await a.get('/cards')).status,401)
  assert.equal((await b.get('/cards')).status,200)
})

test('OAuth setup only accepts a self-hosted client with the configured callback and D1',()=>{
  const origin='https://sync.example.org'
  const config={name:'loot-self-hosted',routes:[{custom_domain:true,pattern:'sync.example.org'}],vars:{PUBLIC_ORIGIN:origin},d1_databases:[{binding:'DB',database_name:'loot-self-hosted'}]}
  const web={project_id:'example-public',client_id:'example.apps.googleusercontent.com',client_secret:'test',redirect_uris:[origin+'/auth/callback']}
  assert.throws(()=>validate({installed:web},config))
  assert.throws(()=>validate({web:{...web,project_id:'loot-personal'}},config))
  assert.throws(()=>validate({web:{...web,redirect_uris:[origin+'/auth/callback/']}},config))
  assert.throws(()=>validate({web},{...config,d1_databases:[]}))
  assert.throws(()=>validate({web},{...config,name:'loot-personal'}))
  assert.deepEqual(Object.keys(validate({web},config)),['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET'])
})
