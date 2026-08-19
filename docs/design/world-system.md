# World & composition system

> Lab: `docs/design/proto-v5-world.html`
> URL params: `?place=beach&wx=sunset&n=8` · `&device=390x844&cut=island`
> Panel: player count 4→10, 11 places, 11 weather/time states, 5th-throwable candidates,
> and a **composition guide** toggle (HUD, circle icon) that draws the table ellipse,
> the seat ring and the play band.

---

## 1. The five throwables

Locked: **🍅 Tomato · 🥚 Egg · 🧋 Milk tea · 🧱 Brick** + one soft/liquid fifth.

| | Flight | Impact | What makes it memorable |
|---|---|---|---|
| **Tomato** | fast, high spin | wet splat | red splat across the face + one heavy drip |
| **Egg** | medium arc | sharp crack | shell cracks on top, yolk oozes down in two speeds |
| **Milk tea** | slow, heavy arc | slosh | tan splash **plus 6 boba pearls that bounce off and roll across the table** |
| **Brick** | low, flat, fast | thud + screen shake | stars, dust puff, and the brick *lands on the table* and sits there |
| **Fifth** | see below | — | — |

### The fifth — three candidates in the lab

| Candidate | Behaviour | My read |
|---|---|---|
| **🍦 Ice cream** *(recommended)* | scoop perches on the head **like a hat**, then melts down the face in three staggered drips over ~5s | The only one with a *lingering* gag — the victim wears it for several seconds while it slowly melts. Silhouette in flight (cone) is unmistakable, and it can't be confused with egg or milk tea. |
| **🥧 Cream pie** | flat white disc covers the whole face, slides down | Most classic slapstick, but visually close to egg (white/pale) |
| **💧 Water balloon** | bursts into a splash ring, leaves them dripping | Great burst, but the residue fades fastest — least memorable |

All three are switchable in the panel; try each on a character before deciding.

Cooldowns: tomato/egg 2.6s, milk tea 3.0s, fifth 3.2s, brick 4.6s. Only one major
beat plays at a time, witnesses stay capped at 3 — the Director rules from
`interaction-system.md` are unchanged.

---

## 2. Composition: the table is the anchor

The old lab sized the table *to fit the players*, so it collapsed on narrow
screens and the background ended up dictating the layout. That is inverted now:

1. **The table claims the stage** — as wide as the play band allows.
2. **Characters are sized from the table**, sharing its rim.
3. **The ground line is derived from the table** (`groundY = cy − ry·1.35`), so the
   horizon always sits just behind the far rim.
4. **Props are placed against that ground line**, never at fixed screen percentages.

The table is always centred horizontally, and its centre never moves when the
place or the weather changes — only the world around it cross-fades.

**Seats are spaced by equal arc length, not equal angle.** Equal angles bunch
characters at the left and right extremes of a squashed ellipse; equal arc keeps
them evenly spread. "You" are anchored at the front-centre of the table.

**Depth is real**: the far side of the ring renders *behind* the table (the rim
overlaps their torso, so they read as seated), the near side renders in front,
and scale runs 0.80→1.12 front to back.

**Adaptive shape** — the table gets rounder/deeper as the party grows (more rim
without more width), flatter on a short landscape stage so it still spans the
screen, and rounder again on a tall phone so there's no dead band of empty ground.

Verified by a solver harness across 4→10 players × 8 viewports (desktop, desktop
with panel, tablet, 430/390/320 phones, landscape): **no character ever overlaps a
neighbour, leaves the viewport, or gets buried under the table**, and the table
holds 58–87% of the stage width in every case.

---

## 3. Places

Eleven, each a pack of colour slots + horizon + props — **indoor**: detective
office, café, mountain cabin, living room, hotel lounge · **outdoor**: sunset
beach, grass meadow, forest clearing, campsite, city rooftop, desert camp.

A place defines: wall/ground colours, sky, table material (felt, wood, sand-worn,
stone), horizon silhouette (city, sea, hills, trees, ridge, dunes, street,
suburb), a prop list, and whether it's indoor.

Indoors the sky shows through a **framed window**; outdoors the sky **is** the
backdrop, running down to the ground line — same slot, no separate screen. The
hanging lamp belongs to rooms only; outdoor nights are lit by campfire and
string lanterns.

Adding a twelfth place is one data entry, no new engine code.

---

## 4. Weather & time — one dial

Eleven states: sunny · partly cloudy · overcast · golden hour · sunset · night ·
rain · thunderstorm · snow · fog · windy.

Each drives, in one pass: sky gradient, **key light colour and strength**, ambient
tint and blend mode, edge falloff, particle system, and a `--wind` value.

Characters answer the weather locally (never networked): they shiver in
rain/snow, squint in sun, the sleepy ones doze more at night, and someone
startles at each lightning flash. Wind drives one shared `--wind` variable that
sways props, string lights, the hanging lamp and the characters themselves.

Snow **accumulates** on the table rim over ~14s; rain leaves a moving wet sheen
across the table top; storm adds lightning flashes with delayed thunder.

Particle counts are halved on phones, and `prefers-reduced-motion` disables
particles and collapses the throw arcs.

---

## 5. Open questions

- Should the place be host-chosen per match, or tied to the room/season?
- Do we want a "trip" framing (a place unlocks per session) or free choice?
- Weather: random per match like the current build, or picked with the place?
