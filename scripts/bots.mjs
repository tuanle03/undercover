// Three guest bots join a room, ready up, submit a clue on their turn, call the
// vote, vote for a random living player, and guess "xoài" as Mr. White.
// Usage: node scripts/bots.mjs ROOMCODE [http://localhost:3011]
import { io } from 'socket.io-client'

const [code, BASE = `http://localhost:${process.env.PORT ?? 3001}`] = process.argv.slice(2)
if (!code) { console.error('usage: node scripts/bots.mjs ROOMCODE [server-url]'); process.exit(1) }
const names = ['Linh', 'Minh', 'Hà']
const clues = ['nó màu vàng', 'mua ở chợ', 'ăn buổi sáng', 'ngọt lắm', 'ai cũng thích']
const pick = (a) => a[Math.floor(Math.random() * a.length)]
const ack = (s, ev, p = {}) => new Promise((res) => s.emit(ev, p, res))

for (const name of names) {
  const r = await fetch(`${BASE}/auth/guest`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ displayName: name }) }).then((x) => x.json())
  const s = io(BASE, { auth: { session: r.token } })
  await new Promise((ok) => s.on('connect', ok))
  // listener must be attached before room:join — the server pushes the
  // joiner's own room:state ahead of the join ack, on the same connection
  let acted = ''
  s.on('room:state', (st) => {
    const key = `${st.phase}:${st.round}:${st.turnIndex ?? ''}`
    const me = st.players.find((p) => p.id === st.you.id)
    if (st.phase === 'lobby' && me && !me.ready && !me.isHost) ack(s, 'lobby:ready', { ready: true })
    if (acted === key) return
    if (st.phase === 'describing' && st.turnOrder?.[st.turnIndex] === st.you.id) { acted = key; setTimeout(() => ack(s, 'describe:submit', { text: pick(clues) }), 2500) }
    if (st.phase === 'discussion') { acted = key; setTimeout(() => { ack(s, 'chat:send', { text: `hmm ${name} nghi ai đó…` }); ack(s, 'game:callVote') }, 4000) }
    if (st.phase === 'voting' && st.you.alive) { acted = key; const tg = st.players.filter((p) => p.alive && p.id !== st.you.id); setTimeout(() => ack(s, 'vote:cast', { target: pick(tg).id }), 3000) }
    if (st.phase === 'mrwhite_guess' && st.guesserId === st.you.id) { acted = key; setTimeout(() => ack(s, 'mrwhite:guess', { word: 'xoài' }), 3000) }
  })
  console.log(name, JSON.stringify(await ack(s, 'room:join', { code: code.toUpperCase(), nickname: name, avatarIdx: Math.floor(Math.random() * 14) })))
}
console.log('bots running — Ctrl-C to stop')
