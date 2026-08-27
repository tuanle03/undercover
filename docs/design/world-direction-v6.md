# Living World — direction exploration (v6)

> Prototype: `docs/design/proto-v6-world.html`
> `?env=campsite&wx=night&n=7` · `&device=390x844&cut=island` · `&surface=blanket`
> Panel: 13 places, 10 weather/time states, 12 centre compositions, 4→10 players,
> and an **ambient life** toggle (HUD) to see how much the motion is carrying.

The question this pass answers: *if Undercover were a living world rather than a
game sitting on a background, what would it look like?*

---

## 1. The table is gone — and that was the whole problem

The table was acting as a **wall**: a tall object between the camera and the
cast, eating the lower half of every character, their names, and anything on the
surface.

It's replaced by a **flat social surface lying on the ground** — a woven mat, a
picnic blanket, a stump slab, a fire ring. It has no height and no rim, so it
**cannot occlude anyone**. Characters sit *around* it on their own seating and
are visible head to hip, with names on open ground below them.

The surface is sized at **~62% of the player circle**, so it supports the game
(cards, fire, props can sit on it) without ever dominating the frame.

**Seating became an environment feature**, which turned out to be one of the
best details in the pass: beach towels at the beach, cushions in the meadow,
log rounds in the forest, camp chairs at the lakeside, stones on the mountain.

---

## 2. Five-layer diorama, not a background

Every place is built from: **sky › far silhouette › midground › ground plane ›
set dressing › surface › characters › foreground frame**, plus a lighting stack
on top.

Two things do most of the work:

- **Atmospheric perspective** — distant layers wash toward the weather's fog
  colour and blur slightly. In the rainy forest the far pines dissolve while the
  near ones stay sharp. That single rule is what makes depth read.
- **A foreground frame** — out-of-focus grass, leaves or rocks at the very front,
  blurred and darkened. This is what turns "a picture behind the players" into
  "you are sitting in this place".

Thirteen places ship in the lab: tropical beach, sunset beach, open meadow,
flower field, forest clearing, autumn forest, campsite, lakeside, mountain
viewpoint, desert camp, city rooftop + two indoor (detective office, living room)
for contrast. Each is one data entry — sky, silhouettes, ground, props, surface,
seating, and its own ambient systems.

---

## 3. The world keeps living

Ambient systems run per place and never stop: drifting clouds, gulls and birds
crossing, butterflies near the flowers, falling leaves, campfire smoke and
sparks, fireflies at night, dust motes in light shafts, water shimmer on the
lake, and a beach ball that occasionally rolls past — **and a character turns to
watch it go**.

That last detail is the one to keep: the world doesn't just move, the cast
*notices* it.

---

## 4. The world is tappable

Palms, parasols, coolers, lanterns, crates, rocks, flowers, shells, cacti,
tents, chairs and the beach ball are all tappable toys. Each gives a physical
response (a swing, a wobble, falling coconut leaves, a ball that rolls away),
a small sound, and **the nearest character turns to look**. No gameplay effect —
just the world participating in the comedy.

---

## 5. Weather is the lighting model, not a particle layer

One model drives everything:

```
key colour · key position · key strength · ambient fill
cast-shadow direction / length / softness / opacity
fog colour + amount · colour grade · saturation · contrast · wind
```

So golden hour throws **long shadows to one side** and warms every layer;
storm desaturates the whole scene, shortens and softens shadows, thickens the
fog and doubles the wind; night recolours the fill blue, drops saturation and
turns the fireflies on. Ten states: sunny, partly cloudy, golden hour, sunset,
night, rain, thunderstorm, snow, fog, windy.

Characters answer it too — shivering in rain and snow, squinting in sun,
startling at lightning — and they carry a **rim light in the key colour** plus a
**cast shadow that points away from it**.

---

## 6. Centre compositions — A through E

All switchable in the panel, so they can be compared in place:

| | Composition | Verdict |
|---|---|---|
| A | **Picnic / social circle** (mat, blanket) | Warmest and most "friends hanging out". Best default outdoors. |
| B | **Campfire circle** | The most beautiful single image in the pass — fire, smoke, sparks, warm rim light on everyone. Best for night. |
| C | **Investigation mat** (cards on a dark mat) | The most "Undercover"; right for the clue/vote phases. |
| D | **Open ground** (no surface) | Cleanest for the characters, but the scene loses its centre of gravity. |
| E | **Environment-specific** | **My recommendation.** Each place brings its own surface *and* seating. |

**Recommendation: E (auto), with C available as a phase overlay** — the mat can
become the evidence surface during clue/voting without changing the place.

---

## 7. Mobile

Verified at 390×844 with Dynamic Island and in the rainy forest at n=5,
plus the desktop and tablet tiers. The circle of players is the anchor and it
recomposes rather than scaling: the ellipse gets rounder on tall screens, thin
decorative props drop out, the foreground frame scales up to fill the near band,
and safe areas are respected throughout. Names stay legible because nothing can
sit in front of them any more.

---

## 8. Honest gaps before production

- **The near foreground band still reads thin on tall phones.** The framing
  elements need to be authored taller/wider for portrait, or the ground needs a
  texture pass (tufts, pebbles, scattered props) rather than a flat gradient.
- **Ground textures are gradients only.** Sand ripples, grass tufts and leaf
  litter are named in the data but not drawn yet — that's the next big jump in
  richness per unit of effort.
- Water is a shimmer band, not real waves with reflections.
- Snow accumulation exists on the ground plane but not on individual props.
- 13 places share ~20 prop shapes; each place wants 2–3 signature props of its
  own to feel truly distinct.
