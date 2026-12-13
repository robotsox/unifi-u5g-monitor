import { chdir, setgid, setgroups, setuid, umask } from 'node:process'
import { chownSync, mkdirSync, readFileSync } from 'node:fs'

umask(0o077)
const options = JSON.parse(readFileSync('/data/options.json', 'utf8'))
process.env.U5G_SMS = String(options.sms_enabled === true)
delete process.env.SUPERVISOR_TOKEN
delete process.env.HASSIO_TOKEN
mkdirSync('/data/u5g', { recursive: true, mode: 0o700 })
chownSync('/data/u5g', 1000, 1000)
chdir('/data/u5g')
setgroups([])
setgid(1000)
setuid(1000)
process.env.U5G_DATA_DIR = '.'
await import('./server/index.js')
