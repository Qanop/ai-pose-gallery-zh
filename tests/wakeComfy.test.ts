import assert from 'node:assert/strict'
import { createSocket } from 'node:dgram'
import { createServer as createHttp } from 'node:http'
import { createServer, type AddressInfo } from 'node:net'
import test from 'node:test'
import { createWaker, isListening, isOwnPage, magicPacket, sendWake, signal } from '../scripts/wakeComfy.ts'

const MAC = '00:11:22:33:44:55'

test('the wake packet is six FF bytes and the address sixteen times', () => {
  const packet = magicPacket(MAC)
  assert.equal(packet.length, 102)
  assert.equal(packet.toString('hex'), 'ff'.repeat(6) + '001122334455'.repeat(16))
  assert.deepEqual(magicPacket('00-11-22-33-44-55'), packet)
  assert.throws(() => magicPacket('00:11:22'), /wake\.mac/)
})

test('the wake packet is sent over the network', async () => {
  const socket = createSocket('udp4')
  await new Promise<void>((resolve) => socket.bind(0, '127.0.0.1', resolve))
  const received = new Promise<Buffer>((resolve) => socket.once('message', resolve))
  await sendWake({ mac: MAC, broadcast: '127.0.0.1' }, socket.address().port)
  assert.deepEqual(await received, magicPacket(MAC))
  socket.close()
})

test('an open port counts as awake, a closed one does not', async () => {
  const server = createServer()
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  assert.equal(await isListening(url), true)
  await new Promise((resolve) => server.close(resolve))
  assert.equal(await isListening(url), false)
})

test('waking repeats the signal until ComfyUI answers, once for all callers', async () => {
  let sent = 0
  const wake = createWaker({ isUp: async () => sent >= 3, send: async () => { sent++ }, everyMs: 1, limitMs: 2000 })
  assert.deepEqual(await Promise.all([wake(), wake(), wake()]), ['awake', 'awake', 'awake'])
  assert.equal(sent, 3)
  assert.equal(await wake(), 'awake')
  assert.equal(sent, 3, 'an awake computer gets no signal')
})

test('waking gives up after the limit and does nothing without settings', async () => {
  let sent = 0
  assert.equal(await createWaker({ isUp: async () => false, send: async () => { sent++ }, everyMs: 5, limitMs: 500 })(), 'silent')
  assert.ok(sent > 1)
  assert.equal(await createWaker({ isUp: async () => { throw new Error('not asked') } })(), 'off')
})

test('a helper at home sends the signal, and its refusal is told', async () => {
  const asked: string[] = []
  let status = 200
  const server = createHttp((req, res) => { asked.push(`${req.method} ${req.url}`); res.writeHead(status).end('{}') })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const helper = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  assert.equal(await signal({ helper }), undefined)
  assert.deepEqual(asked, ['POST /proxy/poke'])
  status = 403
  assert.equal(await signal({ helper }), 'refused')
  assert.equal(await createWaker({ isUp: async () => false, send: () => signal({ helper }), everyMs: 5, refusedMs: 50, limitMs: 60_000 })(), 'refused')
  await new Promise((resolve) => server.close(resolve))
  assert.equal(await signal({ helper }), undefined, 'a helper that is not there is no refusal')
})

test('only pages of this site may wake the computer', () => {
  assert.equal(isOwnPage({ origin: 'http://localhost:5199', host: 'localhost:5199' }), true)
  assert.equal(isOwnPage({ origin: 'https://example.com', host: 'localhost:5199' }), false)
  assert.equal(isOwnPage({ origin: 'null', host: 'localhost:5199' }), false)
  assert.equal(isOwnPage({ host: 'localhost:5199' }), false)
})
