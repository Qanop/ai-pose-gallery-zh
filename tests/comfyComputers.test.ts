import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createServer as createVite } from 'vite'
import { comfyAddress, comfyComputers } from '../scripts/comfyComputers.ts'
import { broadcastOf } from '../scripts/wakeComfy.ts'

const fakeComfy = (name: string) => new Promise<{ url: string; server: Server }>((resolve) => {
  const server = createServer((req, res) => res.end(JSON.stringify({ name, path: req.url, origin: req.headers.origin ?? null })))
  server.on('upgrade', (_req, socket) => socket.end(`HTTP/1.1 418 ${name}\r\n\r\n`))
  server.listen(0, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, server }))
})
const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'comfy-computers-'))

test('an address can be typed the short way', () => {
  assert.equal(comfyAddress(' 192.0.2.10 '), 'http://192.0.2.10:8188')
  assert.equal(comfyAddress('192.0.2.10:8000'), 'http://192.0.2.10:8000')
  assert.equal(comfyAddress('laptop.local'), 'http://laptop.local:8188')
  assert.equal(comfyAddress('http://192.0.2.10:8188/'), 'http://192.0.2.10:8188')
  assert.equal(comfyAddress('https://comfy.example.com'), 'https://comfy.example.com')
  for (const wrong of ['', 'two words', 'ftp://192.0.2.10', 'http://user:pass@192.0.2.10']) assert.throws(() => comfyAddress(wrong), /address/)
})

test('a computer can be woken through a helper alone', () => {
  const dir = folder(), file = path.join(dir, 'dev.local.json')
  fs.writeFileSync(file, JSON.stringify({ computers: [{ name: 'A', url: '192.0.2.10', wake: { mac: '', helper: '192.0.2.20' } }] }))
  let body = ''
  comfyComputers(file, '').handle({ method: 'GET', url: '/api/comfy-computers', headers: {} } as never, { setHeader() {}, end: (text: string) => { body = text } } as never)
  assert.deepEqual(JSON.parse(body).computers[0].wake, { helper: 'http://192.0.2.20:11436' })
  fs.rmSync(dir, { recursive: true })
})

test('the broadcast address follows from the own address', () => {
  assert.equal(broadcastOf('192.0.2.17', '255.255.255.0'), '192.0.2.255')
  assert.equal(broadcastOf('10.1.2.3', '255.255.252.0'), '10.1.3.255')
})

test('computers can be saved and switched while the dev server runs', async () => {
  const dir = folder()
  const file = path.join(dir, 'dev.local.json')
  const [first, second] = await Promise.all([fakeComfy('first'), fakeComfy('second')])
  fs.writeFileSync(file, JSON.stringify({ port: 5321, comfyuiUrl: first.url, wake: { mac: '00:11:22:33:44:55' } }))
  const comfy = comfyComputers(file, '')
  assert.equal(comfy.port, 5321)
  const vite = await createVite({
    configFile: false, root: dir, logLevel: 'silent', server: { host: '127.0.0.1', port: 0, ws: false, watch: null, proxy: { '/comfy': comfy.proxy } }, optimizeDeps: { noDiscovery: true },
    plugins: [{ name: 'comfy', configureServer: (server) => { server.middlewares.use((req, res, next) => (req.url?.startsWith('/api/comfy-') ? void comfy.handle(req, res) : next())) } }],
  })
  try {
    await vite.listen()
    const site = `http://127.0.0.1:${(vite.httpServer!.address() as AddressInfo).port}`
    const via = () => fetch(`${site}/comfy/queue`).then((res) => res.json())
    const socket = () => new Promise<string>((resolve, reject) => {
      import('node:http').then(({ request }) => request(`${site}/comfy/ws`, { headers: { connection: 'Upgrade', upgrade: 'websocket' } }, (res) => { res.resume(); resolve(res.statusMessage ?? '') }).on('error', reject).end())
    })
    const put = (body: unknown, origin = site) => fetch(`${site}/api/comfy-computers`, { method: 'PUT', headers: { origin }, body: JSON.stringify(body) })
    const before = await fetch(`${site}/api/comfy-computers`).then((res) => res.json())
    assert.deepEqual(before, { computers: [{ name: 'ComfyUI', url: first.url, wake: { mac: '00:11:22:33:44:55' } }], active: 0, locked: false })
    assert.deepEqual(await via(), { name: 'first', path: '/queue', origin: null })
    assert.equal(await socket(), 'first')

    const computers = [...before.computers, { name: 'Desktop', url: second.url }]
    assert.equal((await put({ computers, active: 1 }, 'https://example.com')).status, 403, 'another website cannot switch')
    assert.equal((await fetch(`${site}/api/comfy-computers`, { headers: { origin: 'https://example.com' } })).status, 403, 'another website cannot read the list')
    const wrong = await put({ computers: [{ name: 'A', url: first.url, wake: { mac: '12' } }], active: 0 })
    assert.deepEqual([wrong.status, (await wrong.json()).field], [400, 'mac'])
    const badHelper = await put({ computers: [{ name: 'A', url: first.url, wake: { helper: 'two words' } }], active: 0 })
    assert.deepEqual([badHelper.status, (await badHelper.json()).field], [400, 'helper'])
    assert.equal((await put({ computers, active: 5 })).status, 400)
    assert.equal((await via()).name, 'first', 'a refused change changes nothing')

    assert.equal((await put({ computers, active: 1 })).status, 200)
    assert.equal((await via()).name, 'second')
    assert.equal(await socket(), 'second')
    assert.deepEqual(await fetch(`${site}/api/comfy-wake`).then((res) => res.json()), { configured: false, target: second.url })
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { port: 5321, computers, active: 1 })
    assert.equal(comfyComputers(file, '').proxy.target, second.url, 'the choice is still there after a restart')
    assert.equal(comfyComputers(file, first.url).proxy.target, first.url, 'an address typed for one run wins')
  } finally {
    await vite.close()
    first.server.close()
    second.server.close()
    fs.rmSync(dir, { recursive: true })
  }
})
