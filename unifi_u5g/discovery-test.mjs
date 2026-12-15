import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,statSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {EventEmitter} from 'node:events'
import {Client} from 'ssh2'
process.env.U5G_DATA_DIR=mkdtempSync(join(tmpdir(),'addr-'))
const {profile,macOf,controllerIP,neighborIP,neighborMac,resolver,samePin}=await import('./server/discovery.js')
const {runResolved,summary,publishProfile,addresses,discovery}=await import('./server/address.js')
const {config}=await import('./server/config.js')
const {withModem,verifyAddress}=await import('./server/u5g.js')
const mac='02:00:00:00:00:ab',a='192.0.2.1',b='192.0.2.55'
const hex='71'.repeat(32),fingerprint='SHA256:'+Buffer.from(hex,'hex').toString('base64').slice(0,-1)
const g=profile({method:'gateway',mac:'02-00-00-00-00-AB',fingerprint})
const c=profile({...g,method:'controller',controller:'example.invalid:8443',key:'test-secret'})
assert.equal(discovery(),undefined)
assert.equal(g.mac,mac)
assert(samePin(fingerprint,hex))
assert(!samePin(fingerprint,'a'.repeat(64)))
assert.equal(macOf('00:00:00:00:00:00'),'')
assert.throws(()=>profile({...g,fingerprint:''}))
assert.throws(()=>profile({...c,controller:'http://example.invalid'}))
assert.throws(()=>profile({...c,key:'',controller:'other.invalid'},c))
assert.throws(()=>profile({...c,key:'',cert:'ab'.repeat(32)},c))
assert.equal(profile({...c,key:''},c).key,c.key)
const row=(ip,state='REACHABLE')=>ip+' dev eth2 lladdr '+mac+' '+state+'\n'
assert.equal(neighborIP(row(a,'STALE')+row(b),mac),b)
assert.equal(neighborMac(row(a),a),mac)
assert.throws(()=>neighborIP(row(a)+row(b),mac))
assert.throws(()=>neighborIP(row(a,'FAILED'),mac))
assert.throws(()=>neighborIP(row('127.0.0.1'),mac))
const dev={macAddress:mac.toUpperCase(),ipAddress:a,state:'ONLINE'}
const mock=items=>async (_,path)=>path.startsWith('/sites?')?{data:[{id:'one',name:'Lab'}]}:{data:items}
assert.equal(await controllerIP(c,mock([dev])),a)
await assert.rejects(controllerIP(c,mock([dev,dev])))
await assert.rejects(controllerIP(c,mock([{...dev,state:'OFFLINE'}])))
await assert.rejects(controllerIP(c,mock([{...dev,ipAddress:'0.0.0.0'}])))
await assert.rejects(controllerIP(c,mock([{...dev,macAddress:'02:00:00:00:00:aa'}])))
assert.equal(await controllerIP({...c,site:'Lab'},async (p,path)=>path.startsWith('/sites?')?{data:[{id:'one',name:'Lab'}]}:
  {totalCount:2,data:path.includes('offset=0')?[{...dev,macAddress:'02:00:00:00:00:ff'}]:[dev]}),a)
let now=0,calls=0,ip=a
const cache=resolver(async()=>{calls++;return ip},()=>now)
await Promise.all([cache.address(c),cache.address(c)])
assert.equal(calls,1)
ip=b;now=59000
assert.equal(await cache.address(c),a)
let tries=[]
await runResolved(c,async(host,begin)=>{tries.push(host);if(host===a)throw Error('timeout');begin()},cache)
assert.deepEqual(tries,[a,b])
now+=60000;ip=a;assert.equal(await cache.address(c),a)
const before=calls
await assert.rejects(runResolved(c,async(_,begin)=>{begin();throw Error('already executed')},cache))
await assert.rejects(runResolved(c,async()=>{throw Error('All configured authentication methods failed')},cache))
assert.equal(calls,before)
publishProfile(c)
assert.equal(JSON.stringify(summary()).includes(c.key),false)
assert.equal(statSync(join(process.env.U5G_DATA_DIR,'discovery.json')).mode&0o777,0o600)
assert.equal((await import('./server/address.js?restart')).discovery().key,c.key)
publishProfile(g)
assert(!readFileSync(join(process.env.U5G_DATA_DIR,'discovery.json'),'utf8').includes(c.key))
config.connection.modem.authMode='manual'
config.connection.modem.host='manual.invalid'
config.connection.modem.user='test'
let key=hex, forwarded=[], fail=false
Client.prototype.connect=function(o){
  if(o.sock&&!o.hostVerifier(key)){this.emit('error',Error('Host denied'));return}
  this.emit('ready')
}
Client.prototype.end=function(){}
Client.prototype.forwardOut=function(_,port,host,dest,cb){
  forwarded.push(host)
  if(fail){fail=false;return cb(Error('not reachable'))}
  cb(null,{})
}
Client.prototype.exec=function(cmd,cb){
  assert(['ip -4 neigh show','mca-dump'].includes(cmd))
  const stream=new EventEmitter()
  stream.stderr=new EventEmitter()
  cb(null,stream)
  stream.emit('data',cmd==='mca-dump'?JSON.stringify({model:'UMBBE',mac}):row(ip))
  stream.emit('close',0)
}
await verifyAddress(g,a)
await withModem(async()=>{})
ip=b;fail=true
await withModem(async()=>{})
assert.deepEqual(forwarded,[a,a,a,b])
assert.equal(addresses.current(),b)
key='10'.repeat(32)
await assert.rejects(withModem(async()=>assert.fail('wrong host')),/Host denied/)
publishProfile()
await withModem(async()=>{})
assert.equal(forwarded.at(-1),'manual.invalid')
console.log('Discovery OK: MAC, API pagination, offline, ambiguous IP, cache, reconnect, SSH pin, manual mode, secret redaction, restart')
