// Run only in a disposable build directory. No real SSH, modem or credentials.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { EventEmitter } from 'node:events'
import { Client } from 'ssh2'
import Fastify from 'fastify'
process.env.U5G_DATA_DIR=mkdtempSync(join(tmpdir(),'bandtest-'))
const { bandManager, decode, encode, liveRadio, registerBands }=await import('./server/bands.js')
const { config }=await import('./server/config.js')
const original={mode:'5gnr,lte,wcdma',lte:[1,3,7,20],sa:[1,28,78],nsa:[1,28,78]}
const p={mode:'5gnr,lte',lte:[1,3],sa:[1,78],nsa:[78]}
const lte={mode:'lte',lte:[3],sa:[],nsa:[]}
const checkLTE=encode(lte)
assert.deepEqual(checkLTE,{mode:'lte',lte_band:'3'})
assert.deepEqual(encode(p),{mode:'5gnr,lte',lte_band:'1,3',nr5g_sa_band:'1,78',nr5g_nsa_band:'78'})
assert.deepEqual(decode({...encode(p),lte_band:'3, 1,3'}),p)
assert.throws(()=>decode({...encode(p),lte_band:'1,junk'}))
assert.throws(()=>decode({mode:'lte'}))
for(const mode of ['','5gnr,lte,wcdma,cdma,evdo','LTE, 5GNR','NR5G:LTE']) {
  const values={mode,lte_band:'',nr5g_sa_band:'',nr5g_nsa_band:''}
  assert.deepEqual(encode(decode(values)),values)
}
for(const mode of ['8900000000000000000','abc\nxyz','abc;xyz']) assert.throws(()=>decode({...encode(p),mode}))
let current=original, key='a'.repeat(64), rat='5G', now=1_900_000_000_000, mismatch=false
const file=join(process.env.U5G_DATA_DIR,'mock.json')
const writes=[],events=[]
const connect=async fn=>fn({key,current,rat,supported:{lte:[1,3,7,20],nr:[1,28,78]},async write(v){
  writes.push(v)
  if(!mismatch) current=v
  return current
}})
const service=()=>bandManager(connect,msg=>events.push(msg),file,()=>now)
let m=service()
async function act(action,choice,persistent=true,token){
  return m.run({action,choice,persistent,token:token??(await m.run()).token,confirm:true})
}
await m.tick()
assert.equal(writes.length,0)
const first=await m.run()
for(const choice of [{...p,lte:[]},{...p,lte:[0]},{...p,nsa:[256]},{...p,sa:['78']},{...p,nsa:[56]},{...p,mode:'junk'},{...p,mode:''},{...p,mode:'5gnr,lte,wcdma,cdma,evdo'},{...lte,sa:[1]}]){
  await assert.rejects(act('trial',choice))
}
await assert.rejects(m.run({action:'trial',token:first.token,choice:p,persistent:true}))
await assert.rejects(act('trial',p,true,'stale'))
assert.equal(writes.length,0)
await act('trial',p)
await assert.rejects(act('trial',lte))
assert.deepEqual(current,p)
assert.equal(writes.length,1)
m=service()
now+=179000
await m.tick()
assert.deepEqual(current,p)
now+=3000
await m.tick()
assert.deepEqual(current,original)
assert(!(await m.run()).trial)
await act('trial',lte,false)
await act('undo')
assert.deepEqual(current,original)
await act('trial',p)
await act('keep')
assert((await m.run()).matches)
m=service()
const unchanged=writes.length
await m.tick()
assert.equal(writes.length,unchanged)
current=original
now+=119000
await m.tick()
assert.deepEqual(current,original)
now+=1000
await m.tick()
assert.deepEqual(current,p)
key='b'.repeat(64)
current=original
now+=121000
await m.tick()
assert.deepEqual(current,original)
await assert.rejects(m.run(),/Andere SIM/)
key='a'.repeat(64)
await act('check')
assert.deepEqual(current,p)
await act('stop')
current=original
now+=121000
await m.tick()
assert.deepEqual(current,original)
await act('trial',lte,false)
await act('keep')
assert.equal((await m.run()).active,null)
await act('restore')
assert.deepEqual(current,original)
assert.equal(JSON.parse(readFileSync(file,'utf8')),null)
mismatch=true
await assert.rejects(act('trial',p),/Test nicht bestätigt/)
assert((await m.run()).trial)
mismatch=false
await act('undo')
await act('trial',p)
await act('keep')
rat='WCDMA'
const count=writes.length
now+=610000
await m.tick()
assert.equal(writes.length,count+1)
now+=121000
await m.tick()
assert.equal(writes.length,count+1)
await act('restore')
for(const mode of ['','5gnr,lte,wcdma,cdma,evdo']) {
  const defaults={mode,lte:[],sa:[],nsa:[]}
  current=defaults
  await act('trial',p)
  await act('undo')
  assert.deepEqual(current,defaults)
  await act('restore')
}
current=original
const one=m.run()
await assert.rejects(m.run(),/läuft bereits/)
await one

// Simulate the SSH channel, including stdin and an actual HTTP round trip.
config.connection.modem.authMode='manual'
config.connection.modem.user='local-fixture'
let iccid='8900000000000000000', calls=[], prefs=original, swap=false
Client.prototype.connect=function(){this.emit('ready')}
Client.prototype.end=function(){}
Client.prototype.forwardOut=function(...a){a.at(-1)(null,{})}
Client.prototype.exec=function(cmd,cb){
  assert(['uiwwand-ctl','mca-dump'].includes(cmd))
  const stream=new EventEmitter()
  stream.stderr=new EventEmitter()
  function answer(a){queueMicrotask(()=>{stream.emit('data',JSON.stringify(a));stream.emit('close',0)})}
  stream.end=payload=>{
    const {method,params}=JSON.parse(payload)
    calls.push(method)
    if(method==='get-sim-state')return answer({result:{iccid}})
    assert.equal(params.iccid,iccid)
    if(method==='get-radio-pref'){
      if(swap)iccid='8900000000000000001'
      return answer({result:encode(prefs)})
    }
    assert.equal(method,'set-radio-pref')
    prefs=decode(params)
    answer({result:{}})
  }
  cb(null,stream)
  if(cmd==='mca-dump')answer({model:'UMBBE',serial:'fixture',mbb:{radio:{lte_bands:[1,3,7,20],nr5g_bands:[1,28,78]}}})
}
const api=Fastify()
registerBands(api,()=>{},()=>true)
const get=()=>api.inject({url:'/api/bands'})
const post=(payload,headers={})=>api.inject({url:'/api/bands',method:'POST',payload,headers})
const snapshot=await get()
assert.equal(snapshot.statusCode,200)
assert(!snapshot.body.includes(iccid))
assert.deepEqual(calls,['get-sim-state','get-radio-pref'])
const payload={action:'trial',token:snapshot.json().token,choice:p,persistent:true,confirm:true}
assert.equal((await post(payload)).statusCode,400)
assert.equal((await post(payload,{'x-u5g-intent':'bands'})).statusCode,200)
assert.deepEqual(prefs,p)
assert.equal(calls.filter(s=>s==='set-radio-pref').length,1)
assert(!readFileSync(join(process.env.U5G_DATA_DIR,'bands.json'),'utf8').includes(iccid))
swap=true
await assert.rejects(liveRadio(r=>r.write(lte)),/SIM gewechselt/)
assert.equal(calls.filter(s=>s==='set-radio-pref').length,1)
await api.close()
console.log('Band tests passed: read only, API, input validation, aliases, SIM guard, timeouts, restore, verification, persistence and recovery')
