# Seating & Presence — final design pass (v7)

> Prototype: `docs/design/proto-v7-seating.html`
> `?env=campsite&wx=night&n=7` · `&device=390x844&cut=island`
> Built **on top of** v6 — environments, weather, radial, safe-area behaviour and
> the interaction system are unchanged by design.

---

## 1. You are the camera seat

You are no longer one of N equal dots on a ring. The distribution now reserves a
**44° gap at the near edge of the circle for you alone**; everyone else is spaced
by equal arc length across the remaining far arc.

- You sit **forward of the circle** (`cy + ry·1.34`), nearest the camera.
- You are the **largest figure in frame** (scale 1.34 vs 0.70–1.04 for others).
- You are never dimmed and always on top (`z-index` locked above the scene).
- Others read as depth: the far side is smaller, cooler and slightly hazed.

The shot now reads as *my seat, looking across at everyone* rather than a ring of
avatars viewed from above.

---

## 2. Your character has its own verb

Tapping **someone else** opens the five throwables. Tapping **yourself** opens a
different menu entirely — six quick self-expressions:

**Wave · Laugh · Clap · Facepalm · Shrug · Drink**

Each is a real body animation (not an emote chip): the drink brings a cup up to
the muzzle with a head tilt, the clap is two arms meeting four times, the shrug
lifts both shoulders and the body with them. Laugh and clap are **contagious** —
nearby characters laugh back based on personality. Every self-expression makes
**the table look at you**.

---

## 3. Edge seats keep every action

The radial no longer truncates. It plans **row by row, each against its own
radius**: an inner ring needs more degrees per chip than an outer one, so
capacity is computed per row and the set spills outward into a second (or third)
ring rather than dropping actions. If it still doesn't fit, chips shrink in 4px
steps and the radius tightens before any action is lost.

Verified on the leftmost seat of an 8-player table at 390×844 with Dynamic
Island: **all five actions present, 48px chips, 63px apart, zero safe-box
violations.**

---

## 4. The sitting system

Six poses, each with its own lower body, arm rest angles and torso tilt. The
place decides which one everyone is in:

| Pose | Where | Reads as |
|---|---|---|
| **Cross-legged** | mats, blankets, grass | wide low mass, knees splayed, shins crossed, feet tucked |
| **Kneeling** | cushions | knees forward as two bumps, feet behind |
| **Legs forward** | logs, benches | thighs forward, shins hanging, feet flat on the ground |
| **Camp chair** | lakeside | knees higher, sitting back, slight recline |
| **One knee up** | rocks, mountain | one leg folded flat, other knee raised, arm draped over it |
| **Lounging** | beach towels | hip down, legs off to one side, propped back on one arm |

Two details that made it read:

- **The legs are a darker shade than the coat**, with a soft seam where the body
  meets them. Same-colour legs merged into the torso and looked like a sack.
- **The tilt rotates the head with the body.** Tilting only the torso opened a
  visible gap under the head — the pose now lives in one group, with gaze
  nested inside it.

Arms rest where the pose puts them (`--arm-l` / `--arm-r`) and animations hand
them back afterwards, so a wave from a lounging character returns to propping.

---

## 5. Presence when nobody is doing anything

- **Gaze** is real: the head turns up to 13° and **the eyes lead it** by ~2px.
  Characters glance at each other, at the centre surface, and at whatever just
  happened — every throw, tap and expression makes the table look.
- **Idle behaviours** rotate per character, personality-weighted: weight shift,
  stretch, small bounce, look at the sky, glance at a neighbour, watch the
  centre, and dozing for the low-attention ones. A budget allows only one or two
  at a time, so the table breathes instead of twitching.
- Environment taps still pull the nearest character's gaze.

---

## 6. Unchanged on purpose

Environments, the weather/lighting model, the flat social surface, the
five throwables and their residue, the radial's visual language, the composition
solver and every safe-area rule are exactly as approved in v5/v6.

---

## 7. Known gaps carried into implementation

- The **lounge pose** is the weakest of the six — legs read slightly detached at
  small scale; worth one more art pass.
- Poses are per-*place*, not per-*character*. Letting personality pick a variant
  (the sleepy one always slouches) is a cheap future win.
- Gaze targets the x-axis only; no vertical look.
- Ground textures and the near foreground band are still the open items from
  the v6 review.
