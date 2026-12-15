import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, statSync } from 'node:fs'

// Run against a temporary copy in the build stage. No TCP listener or real SSH.
const main = readFileSync('server/index.js', 'utf8')
const fixture = main.slice(0, main.indexOf('setInterval(() => void poll()'))
  .replace('await collectU5gStatus()', '({ checkedAt: new Date().toISOString(), connected: true, connection: { gatewayHost: "fixture" }, radio: { signalPercent: 77 } })')
assert(!fixture.includes('await collectU5gStatus()') && !fixture.includes('app.listen('))
writeFileSync('server/test-entry.js', fixture + '\nexport { app };')
const { app } = await import('./server/test-entry.js')
await app.ready()
const remoteAddress = '172.30.32.2'
const headers = { 'x-remote-user-id': 'test' }
const send = (url, opts = {}) => app.inject({ url, remoteAddress, headers, ...opts })
assert.equal((await send('/', { remoteAddress: '127.0.0.1' })).statusCode, 403)
assert.equal((await send('/api/auth', { headers: {} })).statusCode, 403)
const page = await send('/')
assert.equal(page.statusCode, 200)
assert.match(page.body, /src="\.\/assets\//)
for (const [,url] of page.body.matchAll(/(?:src|href)="\.([^"]+)"/g)) {
  const asset = await send(url)
  assert.equal(asset.statusCode, 200)
  assert.doesNotMatch(asset.headers['content-type'], /text\/html/)
}
const auth = (await send('/api/auth')).json()
assert.equal(auth.smsEnabled, false)
if (process.argv[2] === 'first') {
  assert.equal(auth.seededDefault, true)
  assert.equal((await send('/api/status')).statusCode, 403)
  const setup = { method: 'POST', payload: { gatewayHost: 'fixture.invalid', gatewayPassword: 'fake-test-value' } }
  assert.equal((await send('/api/setup', setup)).statusCode, 200)
  assert.equal((await send('/api/setup', setup)).statusCode, 403)
} else {
  assert.equal(auth.authenticated, true)
  assert((await send('/api/history')).json().length >= 2)
}
assert.equal(statSync(process.env.U5G_DATA_DIR + '/settings.json').mode & 0o777, 0o600)
const discovery = await send('/api/discovery')
assert.equal(discovery.statusCode, 200)
assert.equal(discovery.json().enabled, false)
assert.equal((await send('/api/discovery',{method:'POST',payload:{action:'disable'}})).statusCode,400)
const intent = { ...headers, 'x-u5g-intent':'discovery' }
const bad = await send('/api/discovery',{method:'POST', headers:intent, payload:{action:'enable',profile:{key:'redaction-check'}}})
assert.equal(bad.statusCode,400)
assert(!bad.body.includes('redaction-check'))
const settings = await send('/api/settings')
assert.equal(settings.json().connection.gateway.passwordSet, true)
assert(!settings.body.includes('fake-test-value'))
assert.equal(settings.json().mqtt.enabled, false)
for (const url of ['/api/sms','/api/automation','/api/export/sms.csv']) assert.equal((await send(url)).statusCode, 403)
assert.equal((await send('/api/status')).json().radio.signalPercent, 77)
assert.equal((await send('/api/export/metrics.csv')).statusCode, 200)
await assert.rejects(app.injectWS('/ws', {socket: {remoteAddress:'127.0.0.1'}, headers}), /403/)
let message
const ws = await app.injectWS('/ws', {socket: {remoteAddress}, headers}, {
  onInit: s => s.on('message', data => { message = JSON.parse(data) })
})
await new Promise(resolve => setImmediate(resolve))
assert.equal(message.status.radio.signalPercent, 77)
ws.terminate()
await app.close()
console.log('Ingress, static assets, setup, persistence, CSV and WebSocket OK:', process.argv[2])
