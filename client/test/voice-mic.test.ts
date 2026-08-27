import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { VoiceMesh } from '../src/voice'

/** Minimal browser surface the mesh touches when it has no peers. */
function stubDom() {
  const el = () => ({ style: {}, appendChild() {}, remove() {}, querySelectorAll: () => [] })
  vi.stubGlobal('document', { createElement: el, body: { appendChild() {} } })
  vi.stubGlobal('window', { setInterval: () => 0, clearInterval() {} })
  vi.stubGlobal('clearInterval', () => {})
  vi.stubGlobal('AudioContext', class {
    state = 'running'
    createMediaStreamSource() {
      return { connect() {}, disconnect() {} }
    }
    createAnalyser() {
      return { fftSize: 0, connect() {}, disconnect() {}, getFloatTimeDomainData() {} }
    }
    close() {
      return Promise.resolve()
    }
  })
}

function fakeStream() {
  const tracks = [{ enabled: true, stopped: false, stop() { this.stopped = true } }]
  return { tracks, getTracks: () => tracks } as any
}

const socket = { on() {}, off() {}, emit() {} } as any

let getUserMedia: ReturnType<typeof vi.fn>
let stream: any

function mesh() {
  return new VoiceMesh(socket, 'me', { onPeerState() {}, onSpeaking() {} })
}

beforeEach(() => {
  stubDom()
  stream = fakeStream()
  getUserMedia = vi.fn().mockResolvedValue(stream)
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
})

afterEach(() => vi.unstubAllGlobals())

describe('push-to-talk', () => {
  it('acquires the device once, no matter how many presses', async () => {
    const m = mesh()
    await m.armMic()
    await m.armMic()
    m.setTransmit(true)
    m.setTransmit(false)
    await m.armMic()
    expect(getUserMedia).toHaveBeenCalledTimes(1)
    m.destroy()
  })

  it('arms muted and only transmits between press and release', async () => {
    const m = mesh()
    await m.armMic()
    expect(m.micOn).toBe(false)
    expect(stream.tracks[0].enabled).toBe(false)

    m.setTransmit(true)
    expect(m.micOn).toBe(true)
    expect(stream.tracks[0].enabled).toBe(true)

    m.setTransmit(false)
    expect(m.micOn).toBe(false)
    expect(stream.tracks[0].enabled).toBe(false)
    m.destroy()
  })

  it('cannot transmit before the mic is armed', () => {
    const m = mesh()
    m.setTransmit(true)
    expect(m.micOn).toBe(false)
    m.destroy()
  })

  it('releaseMic hands the device back and can be re-armed', async () => {
    const m = mesh()
    await m.armMic()
    m.setTransmit(true)
    m.releaseMic()
    expect(m.micOn).toBe(false)
    expect(stream.tracks[0].stopped).toBe(true)

    await m.armMic()
    expect(getUserMedia).toHaveBeenCalledTimes(2)
    m.destroy()
  })
})
