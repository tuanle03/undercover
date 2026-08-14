import { describe, it, expect, afterAll } from 'vitest'
import { io as connect } from 'socket.io-client'
import type { AddressInfo } from 'node:net'
import { createApp } from '../src/index'

const { http } = createApp()
await new Promise<void>((r) => http.listen(0, r))
const port = (http.address() as AddressInfo).port

afterAll(() => http.close())

describe('boot', () => {
  it('accepts a socket connection', async () => {
    const c = connect(`http://localhost:${port}`)
    await new Promise<void>((r) => c.on('connect', () => r()))
    expect(c.connected).toBe(true)
    c.close()
  })
})
