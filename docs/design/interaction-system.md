# The Living Table — interaction exploration

> Prototype: `docs/design/proto-v4-interactions.html`
> Visual foundation unchanged (proto-v2 room, proto-v3 cast). No production code touched.
> Open the **Director panel** (top-right ☰) to change phase, weather, and to fire the scripted beats.

---

## 1. The model

Everything physical in the room is one data entry. The engine never learns a
new trick — the catalogue does.

```js
tomato: {
  kind:'projectile', item:'tomato',      // how it is performed
  priority:3, cooldown:2600, sync:'shared',
  flight:{dur:540, arc:.9, spin:900},    // the arc
  impact:{sfx:'splat', residue:'splat', shake:0, ring:true},
  victim:{duck:.35, wipe:.3, angry:.2, laugh:.15},   // weighted, then personality-skewed
  witness:{n:3, chance:.75, react:{laugh:.6, gasp:.2, lean:.2}},
  chain:{retaliate:.45, settle:1500},
  phases:['lobby','clue','discussion','gameover'],
}
```

Six `kind`s cover all twenty interactions: `projectile`, `melee`, `gesture`,
`targeted-gesture`, `self`, `environment`. Adding "throw a shoe" is one object.

**Every beat is a chain, never a single animation.** A tomato is:

`arm winds back over the shoulder → body leans → object leaves the hand at the
top of the wind-up → parabolic arc with spin and a ground shadow → impact ring
+ splat sound → victim picks a reaction from its personality → up to 3
witnesses react, staggered → the victim may throw back → the room settles.`

---

## 2. Catalogue (20 interactions)

| Group | Interactions |
|---|---|
| **Throw** | tomato, egg, rock, paper ball, flicked coin |
| **Contact** | slap, poke, push, bonk |
| **Express** | point, whisper, laugh, facepalm, shrug, wave, clap, knock on table |
| **Environment** | lamp, clock, window, scoreboard, coffee cup, table |

All targeted interactions are **aimed in the room**: arm a tool, living
characters get target rings, tap the character. There is never a list of
player names — the table is the interaction surface.

Each throwable has its own physics feel: the coin *slides* flat and fast, the
paper ball *floats* on a high arc, the rock travels low and hard with a screen
shake. Residue persists and decays: tomato splat (~4s), egg yolk drips down
the face then a shell crack mark, paper ball stays on the table, rock leaves
only stars.

---

## 3. Personality

Twelve personalities across the cast. Traits are weights, not scripts:

| Trait | Effect |
|---|---|
| `attention` | how likely to notice something happening to someone else |
| `retaliate` | how likely to throw back |
| `laugh` | bias toward laughing rather than gasping |
| `calm` | bias toward freezing/ignoring; also drives dozing |
| `drama` | bias toward big reactions (angry, wobble, gasp) |

The same tomato produces: **Tiger (chaotic)** throws straight back;
**Bear (sleepy)** barely reacts and dozes off again; **Mouse (nervous)**
freezes then glances around; **Fox (mischievous)** laughs at *someone else*
getting hit; **Penguin (chill)** doesn't even look up.

---

## 4. Why this never becomes noise

The Director is the whole reason this is shippable:

- **One major beat at a time.** Priority ≥3 claims a 700 ms exclusive lock.
- **Witnesses capped at 3**, hard, regardless of table size — chosen by
  `proximity × personality.attention`, staggered 170 ms apart.
- **Settle window.** After a chain the room refuses new major beats for
  0.6–2 s. Funny chaos → settle → play continues.
- **Per-tool and per-actor cooldowns.**
- **Phase energy multiplier** scales *every* reaction chance at once.
- **`prefers-reduced-motion`** collapses arcs to 160 ms, caps witnesses at 1.
- **Calm mode** (HUD toggle) kills all idle animation — a real accessibility
  and low-end-device escape hatch.

The panel's chaos meter shows the budget live, so noise is measurable, not a
matter of taste.

---

## 5. Phase register

The interaction language changes with the emotional state of the game.

| Phase | Energy | Allowed | Feel |
|---|---|---|---|
| Lobby | 1.15 | everything | messing about before the game |
| Word reveal | 0.15 | none but knock | quiet, secretive |
| Clue round | 0.7 | soft throws, point, whisper, sip | listening, small tells |
| Discussion | 1.3 | everything | peak social chaos |
| Voting | 0.35 | paper, coin, poke, point | comedy drains out, tension |
| Verdict | 0.9 | wave, clap, facepalm, knock | one dramatic beat, then silence |
| Mr. White | 0.25 | knock only | spotlight, nobody dares move |
| Game over | 1.4 | everything | celebration, blame, payback |

---

## 6. Multiplayer: what actually goes on the wire

| Sync | What | Payload |
|---|---|---|
| **SHARED** | the *intent* only: `{actor, target, interaction}` | ~24 B |
| **LOCAL** | every reaction, glance, laugh, doze, idle | 0 B |

Reactions are **never** transmitted. Each client runs the same weighted
picker; seeding it with the interaction id + actor + target makes every
client show the *same* reactions without a byte of extra traffic. A full
tomato chain — throw, impact, victim reaction, three witnesses, retaliation —
costs **two** 24-byte messages. The panel's network trace shows this live.

Environment taps are shared but tiny (~8 B). Idle life is entirely local.

---

## 7. Recommended keepers (my best 5)

If we ship only five, these carry the identity:

1. **Tomato / egg throw** — the signature. Full chain, retaliation, residue.
2. **Table knock** — cheapest, most social: everyone turns to look at you.
   Works in every phase including the quiet ones.
3. **Point (accusation)** — already a game verb; the mob echo (a second
   finger, then a facepalm) is the funniest thing in the prototype.
4. **Slap** — the long, silent stare back is the single best beat here.
5. **Bad-clue silence** — coffee sip, facepalm, someone checks the clock.
   Pure atmosphere, zero player input, sells the "sitting together" feeling.

Runners-up I'd keep if cheap: laugh, facepalm, wave, coffee cup, lamp nudge.
Ones I'd cut: bonk (redundant with rock), push (reads unclear at seat scale),
flick coin (too subtle to notice at phone size).

---

## 8. Character-first radial menu

The tool-belt is gone. The flow is now **tap a person → choose what to do
around them**, with no confirmation step:

`tap character → they light up, the room dims to a spotlight → chips bloom on
a halo around the head → tap a chip → it fires immediately`

Tapping **your own character** opens self-expressions (laugh, facepalm, shrug,
wave, clap, knock) — same gesture, no second UI.

**Layout rules** (one algorithm, no per-corner special cases):

- The menu hugs the head at a fixed radius, with a fixed comfortable angular
  step (44° minimum, or whatever clears a fingertip at that radius).
- A 110° wedge straight down is permanently reserved so a chip can never
  cover the character's own nameplate.
- The engine samples 36 directions and finds the **longest run where a chip
  still lands inside the safe box** (viewport − device insets − HUD − hint
  line). In open space that's a ring; near an edge it collapses into a fan
  pointing at the free space, automatically.
- The group is centred on that free direction.
- If the free arc can't fit the whole set, chips move to the **•••** page
  rather than the ring sprawling across the room. On a 320 px phone that
  means 2–3 chips + •••; on desktop 5 + •••.
- Cooling actions stay visible but dimmed, with a conic sweep and the seconds
  remaining. Invalid actions (wrong phase) are never rendered at all.

**Three variants** are switchable in the Director panel:

| Variant | Feel | Verdict |
|---|---|---|
| **Ring** | brass-rimmed paper chips on a dashed halo | clearest, most legible at speed |
| **Fan** | rounded cards, slightly rotated, like a dealt hand | charming, but overlaps neighbours and reads less instantly |
| **Tray** | chips ride a solid carved wooden ring | most physical/"cozy detective", slightly heavier |

**Recommendation: Ring for production, with the Tray's wooden halo as the
material treatment** — it keeps the Ring's legibility while looking like an
object in the room rather than a UI popup.

Verified at 320×568, 390×844 (Dynamic Island), 393×852, 430×932 and
844×390 landscape, including the leftmost seat, your own bottom-centre seat,
and a cooling action.

## 9. Open questions for production

- Should throwables cost anything (a per-round budget) or stay free with a cooldown?
- Do we let eliminated spectators throw? (Currently they'd be `out` and inert —
  but "ghosts can throw tomatoes" is a very good spectator consolation prize.)
- Mr. White phase: should the spotlight *forbid* interaction, or is one
  nervous cough exactly the right joke?
