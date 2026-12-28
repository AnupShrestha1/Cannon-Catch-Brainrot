# Cannon Catch Brainrot — gems and gacha (gray box)

Charge the cannon, fly up through the sky collecting gems, dodge hazards, open the parachute and land.
Back at the base, spend gems on the gacha machine for brainrots, put them on display in the showcase
where they earn coins, and spend coins on upgrades. Extra brainrots can be sold or merged into rarer ones.
It covers Low Sky, Cloud Kingdom and the Storm Layer with 10 characters, and adds rebirth.

**Not online for now:** the public GitHub Pages copy is taken down while the game goes through web portal
submissions (they ask whether it's released elsewhere). `.github/workflows/deploy.yml` still builds and publishes it,
but only when run by hand; to bring it back, set Settings > Pages > Source: GitHub Actions and run that workflow.

Still to come: final art and recorded voice lines. Sound and music are recorded CC0 files (public/audio, credits in public/audio/CREDITS.txt).

Design doc: https://claude.ai/artifact/EMeouczHhzvifYLtwFvrqL (it still describes catching brainrots in
the sky; this build replaces that with gems and a gacha machine).

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:5173. To test on a phone on the same Wi-Fi, run `npm run dev -- --host` and open
the Network URL it prints.

`npm run build` writes the CrazyGames build to `dist/`, and `npm run build:poki` the Poki build to
`dist-poki/` (same game, the other portal's SDK). `npm run dev:poki` runs the Poki version locally; the Poki
SDK logs every call to the console there.

## Controls

| Action | Desktop | Touch |
| --- | --- | --- |
| Aim the cannon (a slight swing) | A/D or the arrow keys (the mouse too, with Mouse steering on) | Drag left and right |
| Charge, then fire | Hold and release Space or the mouse | Hold and release anywhere |
| Steer | A/D or the arrow keys (the mouse too, with Mouse steering on) | Hold the left or right half of the screen (big see-through ‹ › mark them) |
| Parachute | Space or click | PARACHUTE button, bottom centre |
| At the base: walk (collects from slots you walk up to) | WASD or arrows, relative to the camera | Drag on the left half (joystick) |
| At the base: jump | Space | The round JUMP button above LAUNCH |
| At the base: turn and tilt the camera (drag up to look up at people flying) | Drag with the mouse | Drag on the right half |
| Pull a gacha machine | Stand on its ×1 or ×10 pad, press E | Stand on a pad, tap the action button |
| Merge station, shop | Step on the cauldron's platform or the shop's rug, press E | Same, tap the action button |
| Launch | Launch button or F (walks over from nearby, teleports from afar) | Launch button |
| Get in the cannon / climb out | E next to the cannon, any side, or LAUNCH / Exit button or Q | LAUNCH / Exit button |
| Go between your base's floors | Walk up or down the stairs outside its side | Same |
| Unlock 2 more slots | Unlock button over the next locked pair, or E beside it | Tap the Unlock button |
| Rebirth | Stand on the rebirth station's gold pad, press E | Same, tap the action button |
| Upgrades | Upgrades in the dock (teleports you to the shop) | Same |
| At the base: level up a brainrot | Click Level up under it | Tap Level up under it |
| At the base: store or sell the brainrot you're next to | E | The action button |
| Backpack | Bag in the dock, or B | Bag in the dock |
| Landing menu (returning players) | PLAY, Space or Enter | Tap PLAY |
| Settings (the game keeps running) | Esc or the gear / Esc, Space or CONTINUE | Gear / CONTINUE |
| Back to the main menu (from the start; at the base or in the cannon, saves first, PLAY carries on where you were) | Settings, then Main menu | Same |
| Scroll a panel (book, backpack, shop) | Drag it, or the mouse wheel | Drag it |

Release the charge in the green band for +15% height, or the gold band for +30%.

On a computer the mouse doesn't steer or aim unless you switch **Mouse steering** on in Settings (the gear or
Esc, or the title screen's gear); it's off by default, so a mouse resting off to one side never drags the
flight that way. The setting saves with your progress; phones and tablets don't show it.

## Rules in this build

- **Gems in the sky.** Each flight passes rows of gems along its path. A gem is worth 1 in Low Sky, 6 in
  Cloud Kingdom, 18 in the Storm Layer, 45 at the Edge of Space and 150 in Outer Space. One in ten is a big gold gem worth 5 times as much, and now
  and then gems come in pairs. A hazard hit knocks 15% of the run's gems loose. A crash loses 15% of
  them, or 25% without a parachute. There's no result window: on landing the gems go into the wallet
  with a toast, and the player stays where they landed, ready to walk.
- **Parachute bar**: while falling, a compact bar rides beside your character on screen (a little to
  their right, slightly see-through), so you can watch both at once. It's titled PARACHUTE, with GROUND
  under it. A thick
  marker slides down it with your height in a bubble beside it, toward the gold PERFECT zone and the red
  CRASH zone at the bottom, each labelled at its side.
- **Bullseye**: a thin striped gold band inside the PERFECT zone, about 80% of the way down (0.24 s wide,
  about a third of the gold zone), labelled ×1.5. Open the parachute while the marker is on it (it lights
  up) for "BULLSEYE!" and ×1.5 gems from that flight. Tight enough to need care, wide enough to hit.
- **Parachute alarm**: from 0.9 seconds before the gold zone (about 2.2 seconds before impact), on every
  flight: OPEN PARACHUTE! flashes, the screen's edges pulse red, the parachute button bounces and glows,
  the coach's hand taps it, a banner says to press Space (or tap), and it beeps until the parachute opens.
- **Opening high**: a parachute opened high comes down fast (up to 85% of free-fall speed), slowing to a
  gentle 6 m/s for the last stretch, so it never drifts for long: opened at 327 m it lands in 10.5 s, not
  55. The canopy flutters harder the faster it falls.
- **Town** (`src/layout.ts`), following the sketch: two columns of four plots facing each other across a
  central lane, with no fences, so it feels like neighbours. At the lane's end is a shared hub: looking
  down the lane toward it, the cannon, the merge cauldron and the upgrade shop are on the right, and the
  row of gacha machines is on the left. Everyone uses the same cannon, cauldron, shop and machines; a plot
  is only its owner's showcase. Plots stand 4 m back from the lane, reached by a short tiled path, with
  9 m of grass between neighbours, and run away from the lane (as in the second sketch). A smooth
  three-tier fountain with arcing water closes the far end of the lane. The hub, the lane, the plot paths
  and the fountain's circle are paved in subtle Lego-style tiles (each square a slightly different shade,
  with a soft stud), and each surface sits at its own height so edges never overlap or flicker. Only things standing on the ground are solid (pedestals, machines, the cannon, the stall, the
  cauldron, the fountain). The shared cannon is at the world origin, so flights and their cameras are
  unchanged. With real multiplayer the server assigns each player a plot; this client is the first plot
  on the cannon side.
- **Single-player, with bots** (`src/net.ts`, `src/remote.ts`): the other plots are played by bots that use
  the real rules (the same pull, merge, upgrade and level code and costs as you). The game says they're bots
  plainly: a loading tip says so, and after your first flight a note explains it once. Nothing pretends to be a person: no chat, no "online", no AFK tags.
  - **They move like players.** They run with momentum, ease in and out, curve through corners (aiming
    a little ahead along their route), turn at a limited rate and weave slightly on long runs.
  - **They look different.** Each bot gets its own shirt colour, plus a random shirt print, hat, head shape,
    face, backpack colour and parachute colour (the same choices as Customize), so no two look alike.
  - **Their own pace.** Each has its own running speed. They jump a lot while running, look around when they stop, spin now and then,
    give each other room, and sidestep or give up on a waypoint when they get stuck.
  - **They're busy.** They share the hub with you: they queue for the cannon (and wait beside it while you're
    in it, never in front, where your camera looks while you aim; anyone who wanders between the camera and the
    cannon then is left out of the shot), dive in and get fired off with a boom you hear across town, often heading straight back for
    another go; they stand on the machines' pads and spin them, stir the cauldron, and walk to the shop
    stall to buy upgrades. In 10 simulated minutes, seven bots fire about 75 shots and spin about 60
    pulls.
  - **The town lives.** There are 8 plots. You usually arrive with three to five bots, and a new bot takes
    a free plot within 10 to 45 seconds (now and then it stays open for a minute or two). Bots stay from a
    few minutes to an hour; about half stand idle a while before they leave, then vanish in a puff. Bots
    also stand idle for a minute or two now and then. Newcomers appear in a puff by the fountain and walk down the lane to their plot;
    most return to saved progress, some are brand new.
  - **They emote, never talk.** A dance or a flex after their own big pulls, a wave back when you wave,
    and the odd emote standing around. There is no chat.
  - **They visit.** Bots stroll the lane, round the fountain and about the hub, and visit each other's
    plots and yours. They route through the lane, so nobody walks through pedestals.
  - Each bot joins with progress played out offline by the same loop as the economy simulator, launches
    from the shared cannon (dive, up, free fall, parachute), pulls, merges, buys upgrades, levels up and
    rebirths. Their helmets go on in the cannon, like yours.
  - The feed (bottom left) shows Epic and Legendary pulls and merges, new zones and rebirths; arrivals and
    departures only show as a puff in town. It stays quiet during the tutorial (the first 3 flights), so the
    coach's banner is the one thing to read.
  - You can visit too: walk into any bot's plot ("Visiting 🤖 Mia's base"). Walk up to one of their brainrots and
    press E to see its level and income and give it a 👍.
  - The game only reads what a real server would send (player snapshots and events) and sends what a
    real client would (its stats, emotes, big moments), so a real server can replace `net.ts`.
  - To keep the frame rate up, other players' brainrots are only drawn within about 22 m of their plot,
    without shadows, and the sun's shadows follow the player (the town is too long for one shadow map).
    About 400 draw calls in the hub.
- **Launching**: within about 14 m of the cannon, Launch walks you over (round its side if you're behind
  it); from further away, or from an upper floor, it teleports you there in a puff, with a squash-and-stretch
  pop-in and a camera cut. Standing next to the cannon on any side, E gets you in too (the dive starts from where you stand). Either way, a short comic dive
  always follows (under a second): a
  crouch, a leap in an arc turning head first, stuck in the muzzle with legs kicking while the cannon
  gulps, then slurped in. You pop back up out of the muzzle and a crash helmet drops onto your head with
  a bounce and a clonk. The helmet stays on through the flight and the landing. A small Exit button (or
  Q) climbs back out: you spring from the muzzle and land at the cannon's foot.
- **Aiming**: in the cannon, A/D (or a drag, or the mouse with Mouse steering on) swings it up to 17° either way, chasing the aim
  on a spring so it eases in and settles with a little overshoot. The flight mechanics are unchanged; a
  swung shot just starts as if you'd been steering that way (up to three quarters of the way across) and
  hands over to your own steering within a second. The barrel kicks and springs back when it fires, for
  you and for every bot.
- **Gacha machines**: six, one per tier, in a row on the left of the hub, each a different machine and
  grander as the price goes up. Each has two glowing pads in front, ×1 and ×10: stand on one and press E
  (or tap the action button) and the machine spins, then the cards are dealt. No panels.
  - Each machine gives only its own band of rarities, never anything above it, so ×10 on a cheap machine
    can't farm what a better one gives; to aim higher, use a higher machine.
  - BASIC (10 gems), the red capsule machine with a glass globe and a crank: Common 72%, Uncommon 28%.
  - LUCKY (20 gems, unlocks at 130 m), a mint machine with a tall dome of capsules that whirl like a
    tornado, a gold horseshoe and a four-leaf clover: Common 40%, Uncommon 42%, Rare 18%.
  - SUPER (100 gems, 190 m), a blue-and-gold slot machine with three reels, chasing bulbs and a lever:
    Uncommon 40%, Rare 40%, Epic 20%.
  - ULTRA (300 gems, 290 m), a tall purple slot machine with an arched marquee and a crown: Rare 45%,
    Epic 40%, Legendary 15%.
  - COSMIC (800 gems, 600 m), a black-and-gold pedestal under a glowing orb in two whirling gimbal rings,
    with stars in orbit: Epic 52%, Legendary 40%, Mythic 8%.
  - GALAXY (1,500 gems, 700 m), the same orb machine in white and rose gold with a rainbow orb: Legendary
    80%, Mythic 20%.
  - Mythics are very rare: only Cosmic and Galaxy give them, or merging 8 Legendaries.
  - Every machine shows its odds on a little board beside it: each rarity it can give, in that rarity's
    colour, with its chance. (The pity guarantees stay hidden.) The board fades in as you walk up to the
    machine and away as you leave, and of the locked machines only the next one shows its sign, so the row
    isn't a wall of text.
  - Each tier is worth more per gem than the one below (`npm run sim`, merged-up value in Legendaries per
    1,000 gems): Basic 0.20, Lucky 0.59, Super 0.76, Ultra 0.98, Cosmic 1.50, Galaxy 1.59. To keep the pace
    with the lower machines capped, gems are worth more higher up and Ultra unlocks at 230 m: the first
    Legendary lands at about 18 minutes and rebirth unlocks at about 83 (it was about 65).
  - A locked machine is dimmed and grey, chained, with a gold padlock, and its sign says the height that
    unlocks it, your best so far and a progress bar. The first time you come back from a flight that
    reached it, the padlock shakes, bursts off spinning, and the machine lights up with a chime and
    confetti; the coach then points you at it once.
  - Pulling: the machine squats (anticipation), spins (the crank turns; capsules rattle or whirl; slot
    reels spin and stop left to right; the Cosmic orb dips, then blazes as its rings whirl), then pops up
    and settles with an overshoot, spitting out a capsule (just for show): it arcs out of the chute,
    bounces with a squash and a click, rolls to a stop in front of the machine between the pads, wobbles
    and swells, and pops open in a burst as the cards are dealt. The capsule is the best result's rarity
    colour (glowing for Epic or better) and bigger for ×10. Bots' pulls spit capsules too. Not enough gems
    or not unlocked: the machine shakes its head.
  - Mythic is the new top rarity (350 coins/s), with two characters from the design doc: Razzo
    Rinoceronte (a rhino strapped to a sputtering rocket) and Satellito Gattino (a kitten with satellite
    dish ears that sweep the sky). Mythics come from the Ultra and Cosmic machines, or from merging eight
    Legendaries. Mythic statues shimmer with a moving rainbow over their whole body (keeping their cel
    shading).
  - Opening: the machine shakes silently and the sound comes when the capsule pops open. On the cards,
    every flip whooshes and pops, and Rare and better get a fanfare that grows with rarity. Epic and
    better flash the screen in their colour, turn light rays behind the card, burst confetti and show a
    big rarity banner. Legendary and Mythic hold back first: the card shakes and blazes with a rising
    whoosh before it turns. A Mythic also quakes the whole screen and has a rainbow banner and edge.
  - Hidden pity, never shown to the player: Basic gives an Uncommon at least every 6 pulls, Lucky a Rare
    every 8, Super an Epic every 9, Ultra a Legendary every 10, Cosmic a Legendary every 4 and a Mythic
    every 45, and Galaxy a Mythic every 15. Each counter resets when that rarity or better comes up.
  - Results go on display by themselves: empty slots fill best first, and a rarer pull swaps out a
    level-1 brainrot (which goes to the backpack with its coins collected). Levelled ones are never moved.
    Then the cards are revealed like trading cards (no pack to open): dealt face down, rarest last, each
    flipped with a tap (or Flip all, or Space). Rare and better glow through their backs and wobble first;
    the front is a framed card with the brainrot's art, income, rarity stars and a NEW badge, and Epic and
    better have holo foil. Continue goes back to the world, still standing on the pad, so pulling again
    is one more press. Merges reveal their results the same way.
- **Merge station**, a bubbling cauldron behind the cannon. Step on the purple platform in front of it
  and press E (the pot jumps and wobbles on each merge): 10 Common → 1 Uncommon, 8 Uncommon →
  1 Rare, 6 Rare → 1 Epic, 4 Epic → 1 Legendary, 8 Legendary → 1 Mythic, 5 Mythic → 1 Celestial, from the backpack. A merge gives a random character of
  the next rarity. You choose what goes in: the station lists your backpack by rarity, one card per character
  with how many you have; tap a card to pick one more of it (once all are picked, a tap clears them), or
  Pick 10 (or whatever the recipe needs) to fill a recipe at once, then Merge picked (in as many full groups
  as you picked). Auto merge runs every recipe from the bottom up in one click. Merged brainrots go on
  display if they beat what's there.
- **Backpack**: brainrots not on display. Sell one or all of a rarity (60 seconds of its income each),
  put one on display, or merge a rarity.
- **Shop**: a market stall with a striped awning and goods on the counter, and a keeper with an apron and
  a moustache who turns to watch customers and waves when you arrive. Upgrades in the dock teleports you
  to its counter and opens the shop (from the cannon too); standing on its rug and pressing E opens it. The
  shop sells flight upgrades only (cannon, gem finder, magnet, steering, parachute); slots are bought at the
  base and rebirth has its own station.
- **Your base** is easy to spot without shouting: a gold star turns slowly high over its name board (over
  the top floor, once it has more), and its path in from the lane is tiled in warm gold.
- **Showcase**: each plot is a tiled area edged by a low, rounded kerb in its owner's colour (gold for
  yours), open at the front where its path comes in from the lane: a subtle edge, not a fence, that you
  can step over. Inside, two lines of 5 pedestals run back from the lane either side of an aisle (filled in
  pairs from the front), with the brainrots turned toward the lane and the aisle, and the owner's name
  board stands tall at the back. Walking down the aisle collects from both lines. 4 slots are open at the
  start; locked ones are roped off. Unlocking is done at the base: an Unlock button floats over the next
  locked pair (or press E beside it), 2 slots at a time (600, 3,600, 21,600 on the ground floor). Upper
  floors are priced floor by floor, each pair 1.9× the last on that floor and each floor's first pair 4×
  the floor below's: Floor 2 470K, 890K, 1.7M; Floor 3 1.9M, 3.6M, 6.8M; Floor 4 7.5M, 14M, 27M. Empty open slots pulse a ring of light.
- **Floors**: the first three rebirths each add a floor to the base (up to 4 floors), a deck on pillars over the one below
  with a white railing, holding another 10 slots (4 open straight away, and every slot below it opens
  too). Stairs climb the outside of the base, one flight per floor, alternating sides (Floor 2's on the
  right, Floor 3's on the left, Floor 4's on the right again): chunky steps on wooden stringers with a handrail and a landing at each
  end. Walk up them and step off the top landing through a gap in the deck's railing; walk down to go
  back. Up on a deck the railing holds you except at those gaps. Other players' bases grow floors and
  stairs too.
- **Collect all**: from the second rebirth, a gold pad with a coin on it appears beside the path into your
  base (on the grass, leaving the way in clear), under a COLLECT ALL sign that shows the coins waiting
  across all your slots. Step on it and every slot on every floor pays out at once, with coins
  bursting from each and one total.
- **Upgrade all**: from the second rebirth too, a green pad with an up arrow on the other side of the path.
  Step on it and every slot that's ready (full XP) and affordable levels up, cheapest first; its sign
  shows how many are ready and what they'd cost all together. It fires once each time you step on.
- **Slots**: a brainrot on display earns coins once a second by rarity (Common 1/s up to Legendary 90/s),
  up to 10 minutes' worth. The coins waiting show as a big gold coin spinning slowly over its head, with
  the amount above it. Pedestals are solid: walk up to one to collect its coins. Right under each
  brainrot within about 11 m, a Level up button shows the slot's XP (earned while something's on it) and,
  once full, the price: click it to level up.
- **Levels belong to slots, not brainrots.** A slot keeps its level and XP when its brainrot is swapped
  out, stored or sold, and whatever goes on it earns at that level: income is the brainrot's rarity rate
  × the slot's level bonus (+25% a level, up to Lv 10). So a rarer pull dropped onto a Lv 6 slot earns
  at Lv 6 straight away, with no levelling again. A level costs the same whatever is on the slot (80
  coins for Lv 2, then about 2.1× each). Rebirth resets slot levels. Standing next to a slot and pressing
  E opens its panel to store it in the backpack or sell it. Slots glow in their brainrot's rarity colour.
- **Camera at the base**: drag sideways to turn it and up or down to tilt it. Tilting up brings it low and
  close behind the player, with their head at the bottom of the screen, to look up at people flying from
  the cannon (up to about 54° above the horizon).
- **Walking**: the cannon, the cauldron, the machines, the stall, the pedestals and the fountain are
  solid (you slide around them), and you step up onto the pads, the cauldron's platform and showcase
  floors. Returning players start in the lane in front of their plot, looking at it.
- **Hazards** only appear where the climb has slowed enough to dodge them (under 60 m/s): at high cannon
  levels the first stretch flashes by too fast, so it's left clear. At cannon Lv 30 they start at about
  300 m.
- **Tutorial**: flight 1 is a straight line of 12 gems, enough for the first pull. Hazards start on
  flight 3, and nothing is lost to hits or crashes during the first 3 flights. A brand-new player starts on
  their feet a few steps in front of the cannon (out of reach of its "Get in" button), facing it, and the first
  step is "Tap LAUNCH to blast off!" with the gold arrow on LAUNCH (kept clear of JUMP and the other buttons);
  LAUNCH walks them over and in. A coach guides new players: a big bouncing yellow banner, low on the screen just above the buttons so it never hides the
  sky or the town, says what to do, and a cartoon hand shows how. It presses and
  holds to charge, swipes to steer on flight 2, taps the parachute (or says to press Space), and at the
  base points down at the next button (the action button once you're on a platform, Upgrades, Launch).
  When the next step is to walk somewhere, it shows the WASD keys (a dragging thumb on touch) until you've
  walked about 2 seconds by yourself (after that they'd only flash on every later step), and a
  trail of gold chevrons on the ground flows from the player to the goal, with a green arrow bobbing
  over it until you arrive (from right behind it, it would fill a phone's screen); at the first machine the line
  then changes to "Now tap the button to pull a brainrot!". From flight 2, the apex shows the next zone's gem value and the cannon level that reaches it.
  The coach keeps it short and visual (keys named as flat outlined labels, like [E]). No tutorial hint looks
  like a button: the coach's line and the bottom prompt are flat, dark, see-through captions with white text
  (no gold, no candy fill, no 3D edge, no bobbing), and the WASD hint is flat key outlines that light up gold in
  turn, so nobody taps a hint instead of the real control. While it leads you somewhere the
  action button only offers that step once you're there, not whatever you pass on the way (gacha pads always
  offer their pull, so you can pick ×10 or another machine). When a step means
  pressing a button (the action button, PARACHUTE, LAUNCH, Upgrades), a big gold outlined arrow bounces toward it:
  above it pointing down, or beside or under it when the coach's line or the screen edge is in the way. The hand
  is kept for gestures on the screen (hold to charge, drag to walk).
- **First minutes, one thing at a time** (Poki: reveal buttons gradually): a new player starts with just the
  cannon, the wallet and the Settings gear (sound and music switches live in Settings, to keep the corner clear; the corner's Settings and Profile are round icon-only buttons, named in their tooltips); Bag and Book come with the first brainrot, Profile on flight 2, the Free tile (the
  gift and boosts) and Upgrades and Emote on flight 3 (or as soon as the coach sends you to the shop), each popping in. The run's gem counter shows only in flight. The first
  brainrot ever gets the full celebration whatever its rarity: a flash, confetti, a fanfare and a "YOUR FIRST
  BRAINROT!" banner. No ad breaks during the first seven flights. The tutorial only sends you to unlock more
  showcase slots once you can afford them.
- **New zones**: entering a zone on the way up shows its name and gem value; the first time ever, it's a
  big NEW ZONE banner with a sparkle and a moment of slow motion. The cannon's first levels climb fast
  (90 m at level 1, 155 m at level 6), so a good launch reaches Cloud Kingdom within the first few
  minutes; after that, each level adds less.
- **Each rebirth opens the next area.** Before the first rebirth, flights top out just under the Storm
  Layer (at 394 m): the apex shows "Storm Layer: rebirth to break through!" and the cannon can't be
  upgraded past the rebirth's level (21), so no coins go into upgrades that couldn't help. After the
  rebirth the ceiling lifts, and the Storm Layer (400 m) is reached at about cannon Lv 25 (a perfect launch
  from about Lv 22). The same happens one area up: until the second rebirth, flights stop just under the
  Edge of Space and the cannon stops at that rebirth's level (25); after it, the Edge of Space is reached at
  about cannon Lv 31 (a perfect launch from about Lv 27).
- **Edge of Space** (650 m and up): the fourth area. The sky turns deep navy, the haze clears and stars come
  out, the clouds are left below, and gems are worth 45 each. Its hazards are satellites: gold-foil
  bodies with blue solar wings, drifting across. The Galaxy machine (700 m) unlocks up here.
- **Outer Space** (1,000 m and up): the end-game area, opened by the third rebirth and reached around cannon
  Lv 36 (the cannon now goes to Lv 51). The sky is nearly black and full of stars, meteors (cratered rocks) tumble across, and its gems
  are celestial: worth 150 each, shimmering through every colour.
- **Celestial**: the end-game rarity, above Mythic. It's never pulled from a machine: the only way to get one
  is to merge 5 Mythics. Each earns 3,000 coins/s (a Mythic earns 350). Two characters: Galattico Gufo, an
  owl made of the night sky with a crown of stars and a ringed planet in orbit, and Pianeta Pinguino, a
  penguin who is also a planet, circled by a tilted ring of moons. Celestials are shaded as a slow-moving
  nebula of deep blue, violet and cyan, flecked with twinkling gold stars. Each one is a trophy: merging it
  sets off a "TROPHY!" banner with fireworks, a gold cup appears for each one you own (on top of your name
  board while the base has one floor, then on the top deck above the board, where no deck cuts through it), and the book has a Celestial · Trophies page (5,000,000 coins when complete).
- **Third brainrot per rarity**: every rarity now has three characters. Common: Biscottino Bassotto, a
  biscuit dachshund with chocolate chips, wagging. Uncommon: Ombrellino Orsetto, a teddy bear twirling a
  polka-dot umbrella. Rare: Bollitore Bradipo, a sloth hugging a kettle that puffs steam. Epic: Trombetta
  Tucano, a toucan with a golden trumpet for a beak. Legendary: Lavatrice Leone, a washing-machine lion
  with socks spinning in its drum. Mythic: Astronauta Assolotto, an axolotl astronaut in a bubble helmet
  on a jetpack. Celestial: Nebulosa Medusa, a nebula jellyfish with drifting tentacles and stars inside.
- **Profile** (the Profile button, top right, which shows your own head: skin, face, hat and hat colour, drawn in the icons' ink style and redrawn whenever you save): your name and avatar, with a live 3D preview you can drag
  to turn. Pick a head (block, round, tall), a face (smile, grin, cool, wink, wow, sleepy, cat), skin
  colour, a hat (cap, none, beanie, top hat, cowboy, crown, a spinning propeller beanie, party hat) and
  its colour, a shirt pattern (stripe, plain, stripes, dots, star, split, zigzag) and colour, pants colour
  and parachute colour. Save dresses your player; your name goes on your base's board ("NAME'S BASE")
  and the leaderboard. The board's text is printed flat on it now, so it never cuts into the board.
- **Shields** (in the shop): each level adds one shield, and each shield blocks one hazard hit per flight
  (no gems lost, no stun). They're stingy: 300 coins for the first (a few minutes in), then ten times the
  last for each (3K, 30K, 300K, 3M), up to 5. In flight a faint cyan bubble surrounds you with a ring
  orbiting per shield left, and a counter under the run's gems shows how many; a block flares the bubble
  with a glassy ping ("BLOCKED! 1 shield left"), and the last one pops it. Shields refill every flight
  and reset on rebirth.
- **Upgrades** (the shop): cannon power (to level 51), gem finder (+10% gems per pickup
  each), gem magnet (+10% grab radius each), steering (+6% turn speed each), parachute (+5% safe window
  each).
- **Rebirth** has its own station in the hub: a marble dais under a floating golden crystal in turning
  rings, with a pillar of light once you can rebirth; its sign says what you'd get, or the cannon level
  still needed with a progress bar. The first unlocks at cannon level 21 (about 40 minutes in), and each one
  after asks for 4 more levels (25, 29, 33, then the top level, 37). Stand on
  its gold pad, press E and confirm. It resets coins, gems, upgrades, slot levels and the backpack, locks the gacha
  machines again (they unlock as this run's flights reach their heights; your all-time best stays on the
  leaderboard),
  keeps the rarest brainrot and every open slot, adds +50% income for each of the first three rebirths (×1.5, ×2, ×2.5), then
  every end-game rebirth after that (once Outer Space is open) multiplies income by ×1.3 again,
  compounding (×3.25, ×4.2, ×5.5, ×7.1...), and you can rebirth as many times as you like, and recolours the cannon;
  the first two also add a floor to your base. It's grand and short (about three seconds): the crystal
  dips and blasts up in a pillar of light with a shockwave across the ground, the screen flashes gold, a
  huge REBIRTH! banner slams in over turning rays and confetti, the camera tilts up, and a volley of
  fireworks whistles up behind the station and bursts in colour with a crackle. Bots rebirth at the
  station too, with a smaller show.
- **Phones**: in flight, steering is a floating joystick. Wherever your finger first touches becomes its
  centre (a ring appears there), and dragging left or right of it steers that way: harder the further you
  drag, up to full tilt at 60 px, with a 6 px dead zone (`FLIGHT_STICK` in `game.ts`). Let go and the flyer
  keeps its line. The game surface claims its touches (touchstart/touchmove prevented, the pointer captured), so
  iOS Safari's long-press and scroll gestures can't cancel a held steering finger; sound also unlocks on the
  finger lifting, as iOS wants. Phones run at most 60 fps (90-120 Hz screens
  otherwise draw twice the frames, heat up and throttle), only objects that moved get their matrices rebuilt
  (`src/perf.ts` patches three.js: the town is ~4,000 objects, nearly all still), and whole plots out of view are
  skipped with one sphere test each. Hidden branches (plots out of view, brainrots too far away to draw) are
  skipped whole by the per-frame matrix walk and not animated either; signs size themselves from last frame's
  matrices; number labels skip the slow `toLocaleString`. Measured on an emulated phone at 4× slower CPU: frame
  work 21.4 → 15.4 ms. Phones keep antialiasing on, start at full sharpness (1.5× at most) and step down only if
  the frame rate actually suffers, never below 1× (resolution was not what made them slow; dropping it only made
  edges jagged). Hitches found on a real mid-range Android phone (Helio G99, Mali GPU) and removed: the first tap
  no longer builds the whole sound system (it's built behind the loading screen and only switched on by the tap:
  first LAUNCH 600-1300 ms → ~70 ms at 4× slower CPU); every shader is drawn once into one pixel while loading
  (`warmShaders` in `src/perf.ts`), since phones without parallel shader compiling finish building a shader on
  its first draw (the first look at the gacha machines stalled ~90 ms); long sounds book their later notes and
  make them a moment before they play (a ×10 gacha ratchet was 200+ audio nodes built on the tap); card
  portraits are drawn for the whole roster while loading, then a few milliseconds' worth per frame, kept on the
  GPU as bitmaps (no PNG encoding) and fetched as soon as a pull starts (×10 pull 41-54 ms → 18 ms of work, card
  flips 120-226 ms → 51-69 ms frames); confetti is one canvas instead of dozens of animated elements; the glowing
  pad buttons, event pill and altitude bar animate only opacity and transforms (no repainted glows or widths).
  Memory no longer grows: each bot sync rebuilt every plot's railings, and plots of departed players stayed on the
  GPU; both are now freed (in idle time) and the GPU's shape count holds steady. All of the loading-time warm-up
  (sound, portraits, shaders) is optional: if a browser refuses any of it, the game still starts and makes that
  thing on first use instead. The PARACHUTE button sizes itself from the screen
  (not the short-screen zoom, which iOS treats differently), iOS text inflation is off, tapping buttons fast
  no longer zooms the page on iOS (`touch-action: manipulation` everywhere, Safari's pinch and double-tap blocked), so iPhone and
  Android match. Touch aiming sweeps the cannon end to end in about 30% of the screen width (110-160 px), and
  the Level-up buttons are placed after the camera moves, so they don't jitter when it turns. The event-start
  banner is lighter on phones: no giant spinning rays, no shimmering title or wide blurred glows, and its confetti
  is drawn on one canvas. Phones and tablets
  also draw lighter: at most 1.5× resolution and plain shadows from a
  1024 px shadow map (desktop keeps soft 2048 px shadows).
- **Camera keeps out of the showcase**: aiming, in flight and on landing the camera sits well behind the player,
  which near your base can be inside the showcase (decks, railings and stairs). When it gets within 6 m of the
  top deck's height there, its target comes in closer, stopping in front of the building, so nothing is ever seen
  from under a floor or through the stairs (`Base.decks()` and `entryAlong` in `game.ts`). At the base the walking
  camera does the same for every base's decks and stairs seen from outside (yours and the bots'), and never
  sits inside a machine, the cauldron, the shop or a pedestal (it comes in toward you until clear).
- **Follow camera**: walking with the keys or the stick, the camera eases round behind the way you're going
  (about 45° a second when walking sideways, so a turn becomes a gentle arc), so you rarely need to drag.
  It leaves you alone while you back up toward it, and for a moment after you turn it by hand.
- **Timed events** (src/events.ts): every 6–10 minutes of play (the first about 3 minutes in, after the
  tutorial flights), a short boost for everyone: **Gem Rush** (×2 gems from the sky, 2 min), **Coin Frenzy**
  (×2 coins from slots, 2 min), **Lucky Spins** (every gacha pull rolls twice and keeps the better, 2 min) or
  **Bullseye Bonanza** (bullseye pays ×3, 2½ min), never the same one twice in a row. Each is announced 45 s
  ahead with a toast, a chime, a feed line and a pill under the wallet counting down ("Gem Rush in 0:42"),
  then starts with a big banner and a fanfare (held back while you're in the air, then shown once you land); the pill fills with the event's colour and counts down to the
  end, blinking in the last 10 s. Tap it for what it does. Other players talk about it as it comes, starts
  and ends. The dev Tune panel has a "Start an event" button.
- **Emotes** (the Emote tile in the dock, or hold G): a wheel of six, like a weapon wheel: point at one and
  click, tap it, press 1-6, or let go of G. Wave, Dance, Clap, Flex, Cry and Laugh, each an animation with
  its emoji popping over your head. Moving ends it. Players standing near may join in (a wave back, a
  dance-off), and others emote now and then on their own or after a big pull.
  The wheel is always a true circle that fits the screen, shrinking on short landscape phones (emojis scale with it).
- **Likes**: 👍 Nice! on someone's brainrot pops a big thumbs up with gold sparkles over it.
- **No chat**: there is no chat box, no speech bubbles and no bot chatter. The other players show what they
  feel with emotes only, so there's nothing to moderate and nothing to switch off.
- **Gacha spin sound**: a coin clunks in, the crank ratchets faster then slows like a prize wheel, capsules
  rattle inside over a motor whirr, and a ka-chunk drops the capsule; a big prize adds a rising shimmer.
  Other players' pulls are heard nearby, quieter with distance.
- **In the air**, the corner's Settings and Profile buttons step aside (Esc still opens Settings on a keyboard).
  The Settings gear is a full, symmetric 8-tooth gear (the old outline ran past the icon's box and was clipped).
  In Settings, Sound and Music are two equal halves, as wide together as the buttons above.
- **Flight buttons**: on phones and tablets, PARACHUTE waits small (55%) high up in the fall and springs to full size
  when the open-now alarm starts, lifted a little so its bounce never runs off the bottom of the screen. It is a big button (190 px) at the bottom centre, right
  under the flyer, a little see-through (50%, 85% during the alarm) so incoming gems stay visible, showing the game's drawn parachute (no words); during the alarm OPEN! flashes under it and
  the button swells and wobbles around its own centre. Desktop has no PARACHUTE button: Space or a click opens it, and the coach says so. While falling, the camera's look up at the
  apex is gentler and it aims a touch lower, so the player always stays above the button; the height card drops
  its "Cloud Kingdom in … m" line and bar (they only matter going up), so it doesn't sit over the player, and
  the "Next: …" card shown at the top of the climb fades out as soon as the fall gets going. On phones, each half of the screen is a steering zone: hold the left half to steer
  left, the right half to steer right, exactly like A and D. A big see-through chevron (‹ ›), set in 10% from
  each edge, marks each side,
  about a third of the width tall in portrait and a quarter of the height in landscape (at most 150 px); it
  brightens, with a soft glow from that edge, while held. PARACHUTE sits on top of the zones. The gauge stands
  at the right edge above PARACHUTE on upright phones, and just inside the › on phones on their side, where it
  keeps its full size (not zoomed down with the rest of the HUD) and takes most of the height.
  Let go and the flyer stops drifting sideways at once (no momentum carries them on), on touch screens and
  with A/D alike. The zones use touch events, which iOS Safari always delivers.
- **Parachute meter**: a fixed column on the right (above ▶ on phones), on a dark track with a white rim so
  it reads on any sky: the red crash band at the bottom, the gold window, and the bullseye as a wide white
  band marked ×1.5 (widened to 0.4 s; the bar now shows the last 3 s, so the zones fill more of it). One
  marker with one chip: the height, OPEN!, a pulsing pink NOW ×1.5, or CRASH!.
- **Readable signs and tags on any screen**: machine signs, the rebirth sign and the odds boards grow (up to 1.5×,
  odds boards more) when the screen is small or they're far, so their text stays about 12 px on a phone; only
  the nearest machine shows its odds board. Name tags stay 18 to 36 px tall: readable across town, never
  filling the screen when a bot stands close (`keepReadable` / `fitSprites` in world.ts).
- **Small touches**: income rates keep a decimal under 10 (🪙 1.3/s), so a level up always shows a change; the
  merge station shows only Close when there's nothing to merge; the welcome-back time reads in hours and
  minutes; the coach's hand points at the action button only when it's the step the banner asks for (otherwise
  it shows walking); the loading bar is full when it says Ready.
- **Card reveal that doesn't fit** (a ×10 on a short phone, or inside a portal's frame with its banners): the cards
  scroll inside the reveal (touch, wheel or drag, no scrollbar) while the heading and Flip all / Continue stay on screen,
  and Flip all or Space brings each card into view as it turns. It only scrolls when the cards themselves overflow, so
  the rays and glows of big pulls still spill past the grid elsewhere.
- **Panels on phones**: every panel's content scrolls inside the panel's own height (no 60% cap, upright or on
  its side), with inner padding so the scrollbar never sits on the content and the last row isn't clipped; the
  Free window's gift is compact upright so both boosts show.
- **Screen sizes**: short screens (phones on their side) shrink the HUD corners, dock and big buttons together;
  on them, panels use the full height (a slim title ribbon, content scrolling inside the panel rather than
  stopping at 60% of the screen) and are wider, the Free window puts the gift and the boosts side by side, and
  the settings window hides the HUD behind it. On phones on their side a ×10 pull's cards take the screen's
  width (names on one line beside their income, bigger pictures, NEW on the picture's corner rather than on the
  name), and the coach's walk hand sits higher, clear of the banner. While charging the cannon, the coach's line
  moves out from behind the power meter: just under it, or under the top bar on short screens. Phones get touch wording in hints from the start and no key labels;
  1080p and up enlarge them a little; tablets put the action button on its own row above the dock. Phones upright stack the bottom in rows:
  the action button beside LAUNCH, then the dock, then the banner, then
  the feed; in flight the feed steps aside for the PARACHUTE button and its gauge. Checked for
  overlaps at 320×640, 360×760, 412×915, 812×375, 768×1024 and 1280×720 (home, gacha pad, cannon, rising,
  falling). Reveal
  cards size themselves from the screen. Every font size is one of 12 steps on a type scale (--fs-xs 12 px
  to --fs-hero 80 px; card micro-text on short screens is the one exception), corner radii are 6, 10, 14, 18,
  22 or pill, Lilita One is only used from 16 px up, and body text is Fredoka 500. Small reveal cards put
  the income under the name so names aren't cut, and the tutorial hand shrinks with the HUD on short screens. The design guide lists the type scale and components.
- **Height card** (top left, in flight): the height and the zone on one line, a thin bar filling toward the
  next zone in the zone's colour, and how far that zone is. Fixed-width digits, so it doesn't shimmer.
- **Climbing**: anyone's base can be climbed, not just your own; their brainrots upstairs can be viewed and
  liked from their deck.
- **Background music**: five recorded CC0 tracks in public/audio (src/music.ts), one per mood: Children's March
  Theme on the main menu, Loop Town at the base, Summers in the Low Sky and Cloud Kingdom, Baby Steps: Adventure in
  the Storm Layer and Qubiliu from the Edge of Space up. They stream through one audio element (only the playing
  track is fetched; iOS keeps letting it play once a press has started it). Changing track fades the old one out
  and the new one in, and each track resumes where it was left. The flight's track holds through the fall and
  hands over to the base track once you land. The Music button turns it off and is saved; Sound off silences it too.
- Offline earnings: brainrots keep earning while you're away, at 20% of their rate (the slots also fill up while
  you're away, up to 10 minutes of income each), stored for up to 2 hours plus
  an hour per rebirth (Rebirth Lv 1: 3 h, Lv 2: 4 h...). The limit shows in the Upgrades panel, the
  Welcome back popup and the rebirth popup; the rebirth station's sign shows your Rebirth Lv.
- Pull reveals shout once: flipping several Rare-or-better cards together (Flip all on a ×10) plays only
  the rarest one's fanfare and sung name, and no new shout starts while one is still sounding.
- The game keeps running when its window is behind another one or its tab is in the background: a timer
  carries on where animation frames stop, and whatever time the browser held back is caught up on return
  (up to 20 seconds played out in full, flights and bots included, and longer gaps as income).
- Daily rewards: a 7-day login streak (coins, a Rare on day 3, an Epic on day 7, both to the backpack).
- Collection book: every character as a silhouette until pulled, with a one-time reward per completed
  page (500, 5,000 and 50,000 coins). Drag it (or any panel) up and down to scroll, with a little glide.
  Tap a caught brainrot for its page: how many you've caught and own now, the coins it has earned (counted
  from this version on, offline earnings included), what it earns right now on display, and a short silly
  story with what it likes (`src/lore.ts`).
- **Settings**: Esc or the purple gear (top right) opens the settings window over the game WITHOUT pausing it
  (flights, bots and income carry on behind; it takes the keys and presses while open): CONTINUE (with a play icon) and MAIN MENU as two
  equally big buttons, one under the other (MAIN MENU is orange and only shows
  at the base or in the cannon, new players included; it saves and opens the landing menu), a white How to play
  button that opens the controls for the device in a card under it (and closes it again), the Sound and Music switches, and a small round cursive "i" in the bottom-right
  corner that opens a bubble with the About note (progress saves automatically, credits). Short screens open How
  to play in a second column beside the buttons. On Poki the pill moves to the top while it's open, clear of the big buttons. Esc first closes the shop if it's open.
  Not over the title menu or a popup. Narrow phones (420 px and under) set the big buttons a size smaller so MAIN
  MENU stays on one line.
- **Landing menu**: returning players open on a title screen, not the game; the town stands still behind it (no
  bots, income or events run) until PLAY. Its stage (`menuScene.ts`, drawn instead of the town) is a little island floating in the sky over a sea of clouds, with far islands in the haze:
  their character, dressed as they are, stands on a gold-ringed launch pad with an arm up at the sky, the cannon
  behind with gems circling its muzzle, their two best brainrots on pedestals either side, lit warm from the front
  with a cool rim light behind, from a fixed camera. Top left, the game's logo (gradient letters on a thick ink
  outline with an extruded edge and a gloss line, tilted, dropping in). Bottom left: a nameplate (rebirth badge,
  name, best height, income, a collection bar), one hero PLAY button (Space or Enter; a light sweeps across it now
  and then), and two tiles in the dock's style, Collection (the book) and Customize (the profile editor; the
  character on the stage changes as soon as it's saved). Sound and music sit top right. The stage is framed into
  whatever room the menu leaves: right of the column on wide screens; on phones upright the logo sits under sound
  and music, the dock at the bottom and the island in between; short screens tighten everything; on Poki phones
  the column starts right of Poki's pill. New players never see it: they land straight in the tutorial, standing in
  front of the cannon. Offline earnings and the daily reward open after PLAY, the HUD and events wait behind the menu, and the
  portal's gameplay start fires on PLAY.
- **Voices**: when a Rare or better is revealed, it sings its name in a babble of recorded vocal blips (like the
  gibberish voices in cosy games), built from the syllables of its name with its own pitch and rhythm;
  rarer ones sing lower and longer with an echo. Brainrots no longer call out from the base while idle.
- **Sounds**, recorded CC0 files (Kenney's sound packs and OpenGameArt; public/audio/CREDITS.txt), fetched and
  decoded behind the loading screen and played through Web Audio, so they layer, vary a little in pitch and muffle
  with distance: footsteps, capsule pop, card flips, jingles by rarity, suspense rise, coins on upgrades,
  level-up, bubbling merge, new-zone sting, panel whoosh, the launch (a cannon blast, a crack and a whoosh), a wind
  loop that swells with speed, parachute, hits and landings, teleport, the dive's whoop, the cannon's gulp, the
  helmet's clonk, the parachute alarm, a machine-unlock jingle, a ratchet while a machine spins, fireworks, and
  other players' cannon shots, quieter and duller with distance. Voices are babbles of short vocal blips, one per
  syllable of the brainrot's name, sung up and down. Effects are levelled to the same peak when converted.
  (Playgama requires recorded audio files; synthesised sound isn't accepted.)
- **Animation** follows the classic principles where it can: anticipation (the dive's crouch, a machine's
  squat, the lever yanked down, the padlock shaking before it bursts), squash and stretch (pop-ins, the
  dive, the cannon's charge, kick and gulp, the cauldron), slow in and out (springs and eased spins),
  arcs (the dive), follow-through and overshoot (the cannon's swing settling, machines popping up and
  settling, the helmet's bounce), secondary action (the keeper waving, bulbs chasing, capsules rattling,
  water arcing, the canopy fluttering), and staging (a three-quarter camera for the dive, a camera cut
  for teleports).

Older saves carry over: catches that were being carried go to the backpack, and bases bigger than 10
slots move their extra brainrots to the backpack.

Not in this build: fusion of named characters, sky events, the rival, the spin wheel, and ads.

## CrazyGames requirements

- Only the CrazyGames SDK loads from outside the game; fonts and everything else ship in `dist` with relative paths.
- SDK: `loadingStart`/`loadingStop` around the loading screen, `gameplayStart`/`gameplayStop` on breaks (shop,
  popups, reveals, the landing menu) but not on focus loss, `happytime` for rare highlights, and the mute setting
  overrides the game's sound.
- New players land directly in gameplay: on their feet in front of the cannon, the coach saying "Tap LAUNCH to
  blast off!" (or "Press LAUNCH or [F]") with the gold arrow on LAUNCH; returning players get the landing menu,
  one click from play (the most the gameplay requirements allow).
- No chat or user-generated text anywhere, so no moderation or chat setting is needed.
- Phone or desktop comes from the SDK's system info (a coarse pointer outside CrazyGames), never touch detection;
  it sets `body.mobile`, which hides the keyboard hints.
- Progress saves through the SDK Data module, so turn on **Progress Save** in the submission form.
- A signed-in CrazyGames player who hasn't chosen a name uses their CrazyGames username.
- No ads, no external links, no login, no fullscreen button.
- Cover images for the submission are in `store/covers/` (1920×1080, 800×1200, 800×800), made from the AI key art
  in `store/covers/source/`. Landscape and square use the close-up (big face and gem, which read at thumbnail
  size) and portrait the cannon scene. All three share one logo: gradient letters, a thick ink outline, an extruded
  edge, a gloss and a soft dark halo, placed clear of CrazyGames' top-left label zone. `alt-scene-1920x1080.png` is
  an A/B alternative, and `ingame/` has backups rendered from the game itself.
- Preview videos (18 s, silent, H.264, 1920×1080 and 1080×1620) are kept out of git in `store/videos/` (the
  November ones are kept as `-old`). Each is real gameplay cut into eight shots: walking up and diving into the
  cannon, charging and a PERFECT LAUNCH, the climb into Cloud Kingdom grabbing gems, the fall with OPEN
  PARACHUTE and a BULLSEYE, the canopy opening, a ×10 pull at the COSMIC machine (the spin, the cards, EPIC,
  LEGENDARY and MYTHIC), and a showcase of brainrots piling up coins. They're recorded from the dev server by
  `scripts/video/rec.mjs` (a headless Edge running the page in slow motion: DevTools slows the page timeline,
  the page's clock reads it and timers stretch to match, so every frame is captured and the takes play back
  smooth) and cut by `scripts/video/edit.py` (resampled to 30 fps from each frame's time, encoded with ffmpeg).
  `node scripts/video/rec.mjs <outDir> landscape|portrait [takes]` (set `REBIRTHS=0` for a one-floor showcase),
  then `python scripts/video/edit.py <outDir>/<device> out.mp4 '<cut list>'`.
- Playgama covers: `store/covers/playgama/` (800×800, 1080×1920, 1920×1080), all from the in-game renders in
  `ingame/` rather than the illustrated art, after Playgama warned that titles with raw AI graphics are rarely
  approved. The trailer's title and end cards use the in-game cover too.
- Blender covers: `store/covers/blender/`, rendered in Cycles from the game's own models, so they stay true to the
  game. `hero-*` (800×800, 1080×1920, 1920×1080) is for Playgama: seen from above, the player flies up at the camera
  (about half the frame, wind streaks rushing past) out of the cannon below, its dark bore ringed with smoke, on plain
  grass with nothing else on the ground; the player is sharp, the cannon a little soft, the logo in the bottom corner.
  The camera is placed from the barrel (up, out to its side, along the line of flight) and the tall cover rolls it so
  the player sits above the cannon; streaks that would cross the player or the cannon are dropped.
  `cover-*` and `thumbnail-941x941` are the wider island shot, the player bursting out of the cannon.
  `node scripts/cover/export.mjs <dir> hero|island` (camera and pose settings in `make-hero.sh`) stages the scene in headless Edge on the dev server (port 5175)
  and exports `cover.glb`; then `sh scripts/cover/make-hero.sh <dir>` (or `make.sh` for the island set) renders it
  with `render.py` (outlines, the Mythic and Celestial shaders and a sky gradient rebuilt in Blender) and adds a
  light glow and the logo with `compose.py`. Needs Blender 5.3 (winget `BlenderFoundation.Blender`).
- The trailer (`store/videos/trailer-1920x1080.mp4`, 35 s with sound, out of git like the previews) is built by
  `python scripts/video/trailer.py <outDir>/landscape out.mp4` from the same takes plus four more in rec.mjs:
  `menu`, `high` (a flight from the Storm Layer to Outer Space; record it with `REBIRTHS=5`), `merge` (four Epics
  into a Legendary) and `rebirth`. It opens and ends on the cover art, puts a big outlined caption on each shot
  (HOP IN!, BLAST OFF!, CATCH GEMS!, FLY TO SPACE!, OPEN YOUR PARACHUTE!, PULL BRAINROTS!, MERGE THEM UP!, EARN
  COINS!, REBIRTH!, PLAY NOW!) and mixes the menu march with the game's own sound effects on the beats.
- Screenshots for store pages: `store/screenshots/` (12 at 1920×1080, frames from those takes: the cannon,
  takeoff, gems, Storm Layer, Outer Space, parachute bullseye, gacha machines, a Mythic pull, a Legendary merge,
  the showcase, rebirth and the main menu).

## Look

- **UI**: chunky candy-coloured cartoon style. Lilita One for titles and numbers and Fredoka for text
  (bundled with the game from @fontsource, Latin files only, with system fallbacks), glossy 3D buttons with thick ink outlines that press down,
  currency pills, a dock of icon tiles (Upgrades, Bag, Book), a prompt banner, and panels
  that open with a coloured ribbon.
- **Loading screen**: shown the moment the page opens (inline in `index.html`). It has the stacked title, a
  little cannon lobbing a ball at a gem (drawn in the game's style: a blue faceted gem with an ink outline, not
  the 💎 emoji), a striped progress bar with what's loading, and rotating tips. It
  waits for the fonts (2.5 s at most), builds the world, compiles the shaders, then fades into the first
  frame. If the game can't start, it says so and offers Try again.
- **Cannon, machines, cauldron, stall and fountain**: smooth and glossy. The cannon is a turned barrel with
  brass bands, trunnions and a muzzle ring, on a carriage with spoked wheels over a round stone base; the
  cauldron has a rounded belly on three legs over a crackling fire, a gold rim and handles, and a bubbling,
  glowing brew; the fountain is turned on a lathe, with gold bands and a turning gold gem on top.
- **Less clutter**: the far snowy mountains (which looked half there from high up), the bunting, lanterns, flower beds, street lamps and cottage are gone, and the
  ground cover around the town is about half as dense. A smooth wooden fence with gold-capped posts runs
  round the town's edge, where walking stops. Paving marks the hub, the lane (with gold studs
  down the middle) and the fountain's circle; the gacha corner has a pink carpet.
- **Brainrots**: smooth and rounded (soft-edged boxes, finely divided balls and cylinders, so the cel
  shading reads as clean bands), with big glossy eyes (two shines each) that blink now and then, rosy
  cheeks and fuller smiles. Each has details that sell its joke: the cannon pigeon has wings, a tail,
  wheels and a fizzing fuse and kicks back as it puffs smoke rings; the toaster's toast has butter and pops
  with a squash; the snail crawls like an inchworm under a threaded, glowing bulb, its eye stalks wobbling;
  the ostrich's toothbrush neck has blue-and-white bristles and toothpaste; the gelato gymnast has
  sprinkles, a cherry and a drip; the pelican's pizza has pepperoni and it flaps as it shows it off; the
  fan turtle paddles its feet under a plated shell; the macchiato ninja has latte art, steam and
  fluttering headband tails; the helicopter hippo has ears, nostrils and a tail rotor and tips forward as
  it lifts; the fridge flamingo has magnets on its door and a pink wing.
- **Brainrot icons**: every card shows that character's own portrait, rendered once from its 3D model
  and cached. Characters not yet pulled show as a dark silhouette in the book.
- The player is a blocky avatar with rounded edges: a square head with a drawn face, a cap, a T-shirt,
  jeans and sneakers, and a glossy crash helmet with goggles in the cannon and in flight. It has a walk
  cycle at the base, reaches up on the way up, flails in free fall and
  hangs from the straps under the parachute.
- Brainrots are cel-shaded with a dark outline, round cartoon eyes with a shine, and a smile. On display
  they bounce gently, and land with a squash when placed.
- The world around the base has a gradient sky with a sun, sun shadows, swaying trees, mountains, a
  windmill, a cottage, a pond, lanterns, bunting and butterflies. Beyond it lies countryside made to read
  from the air on the way down: patchwork crop fields with ploughed rows, hedges and hay bales, dirt roads
  leading out of town, a winding river with a wooden bridge, a lake, little woods, and farms with a red barn,
  a farmhouse and a silo (`src/countryside.ts`; seeded, and merged into a few meshes).

## CrazyGames

The CrazyGames HTML5 SDK v3 loads from `index.html`, and `src/platform.ts` wraps it so the game runs
the same without it (blocked script, offline, or any domain other than localhost or CrazyGames).

- Loading start and stop around game setup.
- Gameplay start once the cannon (or the base) is ready. Gameplay stop and start around menus and the
  landing result.
- Saves go through the SDK's data module, which follows a signed-in player across devices.
- CrazyGames' mute setting overrides the game's own. Test it locally with `?muteAudio=true`.
- A happytime celebration on Legendary pulls and merges, and on rebirth.
- No ads: CrazyGames disables them during Basic Launch, so the CrazyGames build turns rewarded ads off
  (`CRAZY_REWARDED` in `src/platform.ts`): no "Watch" buttons, boosters or offers that would do nothing; free
  claims still work. Set it true for a Full Launch.

On localhost the SDK runs in its local mode and logs every call to the console.

### Upload

```bash
npm run build
```

Then drag the files inside `dist/` (not the folder, and not a zip: the portal doesn't take archives) into the
upload zone in the CrazyGames developer portal.

`python scripts/zip_builds.py` zips both builds into `store/build/` (for Poki, or to keep a copy). It stores
paths with forward slashes as the zip format requires; Windows PowerShell's `Compress-Archive` uses
backslashes, which a server unpacking on Linux can turn into files named `assets\index.js`.

## Poki

`npm run build:poki` makes the Poki build in `dist-poki/`: the same game with the Poki SDK v2 script in place of
CrazyGames' (the build mode swaps it in `index.html`, and `PORTAL` in `src/platform.ts` picks the calls). Checked
against Poki's requirements (developers.poki.com, read in full on 27 Nov 2026):

- **SDK events.** `gameLoadingFinished` when loading is done. `gameplayStart` only on the player's first input,
  never on load. `gameplayStop` on every interruption: the landing menu, the shop and popups, and the
  landing at the end of each flight. Never the same event twice in a row, and nothing at all while an ad plays.
- **Ads.** No `commercialBreak` (between-play video ads) at all: the only place for one was leaving the pause
  screen, and Settings no longer pauses, so the game shows rewarded ads only. No purchases, no other ad systems.
- **Rewarded ads** (`rewardedBreak`, CrazyGames' `requestAd('rewarded')`), only ever when the player taps a button
  marked with the 🎬 video icon (Poki requires it, and rewarded buttons are gold, never green), and only after the
  tutorial flights. The Free tile in the dock (a red dot when the gift is ready)
  opens Free rewards:
  - **The gift**, one at a time, every 7 minutes of play: gems (half a pull on the best open machine), coins
    (2 minutes of income) or, now and then, a lucky pull, never the same kind twice running. A big shiny gold
    Two buttons the same size: "Claim" takes it free (first, as Poki requires the plain choice to be at least as
    big and beside or above the ad), and a glowing gold "🎬 Get ×3" gives three times as much for an ad.
  - **Two boosts on offer** (ad only), from Lucky Pulls, Double Gems, Double Coins (5 minutes each, stacking with
    events, up to 15) and the Jetpack (the next 3 launches fly 30% higher). Take one and a different one comes up.
    The same two stand around town as glowing boosters: walking into one offers it, and the ad plays only if the
    player taps Watch. The Jetpack is also offered beside LAUNCH while it's on offer, and while it has launches
    left the player wears it, at the base and in flight, and it fires on each launch.

  The game stops, goes silent and takes no keys while an ad plays, and the reward comes only if it was watched to
  the end; without an SDK (an ad blocker) the reward buttons don't show at all, and there's no "ads unavailable" message (Poki rule). Sizes tell Poki
  how big the reward is (small for gems and coins, medium for boosts and pulls). Boost time and the gift's timer
  count play time and are saved.
- **The jetpack** (no ad): on about one flight in seven from the 4th, a jetpack floats somewhere on the way up.
  Fly into it and it straps on and fires: the climb goes 35% of a launch higher (under the zone's ceiling), with a
  fresh line of gems up the extra stretch. At the ceiling already, it pays a bag of gems instead.
- **No emoji, anywhere.** Every icon is the game's own drawing (`src/art.ts`): coin, gem, jetpack, the video
  mark on ad buttons, boosts and events (clover, target), the lock on locked signs, gift, shield, lucky pull
  (a capsule) and the six emotes (wave, dance, clap, flex, cry, laugh), in the candy style with ink outlines.
  Text carries them as tokens like `{coin}`: on the page they become inline SVG (a watcher converts any that
  arrive as plain text), and on canvases (signs, boards, the pops over heads) they're drawn with Path2D.
- **No connection needed.** Everything the game uses (models, sounds, music, fonts) is in the build, and the
  game never says it's offline: lose the connection mid-game and it just plays on. The SDK script loads `async`,
  so a slow or missing connection can't hold up the page (the wrapper waits at most 4 s for it). Ad breaks are
  skipped while there's no connection, and an ad that hasn't started within 12 s (or whose connection drops while
  it's being fetched) is given up on, so the game can never hang waiting for one. While ads can't play, the
  rewarded-ad buttons, the boosters in town and the height offer quietly step aside; free claims keep working.
- **Settings** on Esc (it doesn't pause the game; there is no pause any more).
- **No page scrolling.** Arrow keys and Space never scroll the page round the game, and the mouse wheel only
  scrolls a panel that can scroll (the backpack, the shop, the book).
- **The pill.** Poki lays a small button over the left edge, 24 px down by default, right on the coins. The game
  moves it (`movePill`) just below the coins, gems and altitude panel, measured for each screen size.
- **Ad blockers and incognito.** Without the SDK (blocked) or when its init fails, the game runs normally with no
  ad breaks and no messages. Both cases were played through (load, flight, landing, pause) with the SDK script
  blocked and with an SDK whose init fails. Saves are in localStorage behind try/catch (Poki syncs it for logged-in players).
- **When progress saves:** every 3 seconds of play, straight away after anything that matters (a pull, a
  purchase, a claim, a merge, a landing), and when the page is hidden or closed. Two tabs of the game on one
  device share one save, so the tab in use claims it (on opening, coming to the front, or a touch) and any other
  open tab stops saving and shows "Playing in another tab" with a Reload button, so an old copy left open can
  never overwrite newer progress.
- **No external requests** besides the SDK: fonts, models and sounds are all in the build. No chat, no external
  links, no login, no tracking. The tuning panel isn't in either build.
- **Screens.** No overlaps or anything off-screen at Poki's 640×360, 836×470 and 1031×580, phones upright and on
  their side (320 to 412 px wide), and tablets, at the base, aiming, charging and in flight.
- **Single-player** with bots (said plainly in a loading tip and a note after the first flight), original characters (no meme IP), and new players land straight in the
  tutorial (returning players get a one-click landing menu).

### Poki assets

In `store/poki/`:

- `thumbnail-941x941.png`: the static thumbnail. Full-bleed square, no text (Poki asks for at least 628×628,
  no titles), from the close-up key art.
- `screenshot-1-flight.jpg`, `screenshot-2-parachute.jpg`, `screenshot-3-base.jpg`: three 1920×1080 gameplay
  screenshots of the current build (climbing through gems past a bird, the PARACHUTE moment over the town with
  the gauge in the gold zone, a base of brainrots piling up coins), captured from the dev build with a headless
  browser at full HD, with the dev-only Tune button and the SDK's test pill hidden.
- Poki also wants an animated thumbnail (1080×1080 or more, 4 to 6 s, 50 fps+, muted mp4) before global release;
  it isn't needed to apply or to playtest.

### Upload

```bash
npm run build:poki
```

Upload the `dist-poki/` folder (or a zip of its contents) as a new version in Poki for Developers, or drag the
folder into the Poki Inspector (inspector.poki.dev) first to check the SDK event log.

## Playgama

`npm run build:playgama` makes the Playgama build in `dist-playgama/`, with the Playgama Bridge SDK
(https://wiki.playgama.com/playgama/sdk/getting-started). Playgama publishes it on playgama.com and passes it on to
its partner sites, so Bridge stands in for whichever platform the game ends up on. `npm run dev:playgama` runs it
locally, where Bridge runs as its "mock" platform.

What the build does, following Playgama's required steps:

- **Bridge first.** Its script is the first in `<head>` and loads synchronously; the game waits for
  `bridge.initialize()` (at most 6 seconds; if Bridge is blocked the game still starts, without ads or cloud save).
- **Loading and ready.** The loading screen's progress goes to `bridge.setGameLoadingProgress`, and
  `game_ready` is sent once the first frame is drawn and the loading screen is going.
- **Saves through Bridge only.** The save is read once at start with `bridge.storage.get` and written back with
  `bridge.storage.set` (at most every 20 seconds while playing, and at once when the page is hidden or closed), so
  it follows the player wherever the platform keeps saves. The game never touches localStorage there.
- **After an ad.** Bridge pauses the game while an ad shows but doesn't always send the resume when it closes, which
  left the game frozen until the next tap. Now a closed ad ends that pause itself (unless the page is hidden), a pause
  that arrives within 2 s after an ad is ignored as that ad's, and the sound wakes up straight away rather than on
  the next tap.
- **Sound and pause.** Bridge's audio state (`isAudioEnabled` at start, then `audio_state_changed`) mutes the game,
  and `pause_state_changed` stops the game and its sound until the platform resumes it.
- **Ads.** Interstitials at the end of a flight (a natural pause), from the 3rd flight on, so the tutorial stays
  clear, and at most one every 8 flights and 8 minutes (the first no sooner than 5 minutes in; Bridge's own gap
  alone let one play after every landing); Bridge can still skip one, and the game
  freezes and goes silent while one plays. Rewarded ads only on the player's request: the buttons show when
  `isRewardedSupported` is true, and the reward is given only on the `rewarded` state. A stalled ad gives up after
  12 seconds and play goes on.
- **No Esc.** Playgama doesn't allow the Esc key (browsers keep it for leaving full screen), so in this build
  Settings opens and closes with **P** (and the gear); the key label on CONTINUE says P.
- **Silent when hidden.** In every build the sound system sleeps while the page is hidden (another tab, the app in
  the background) and wakes when it's back.
- **Sign in.** Whenever the player isn't signed in (even where Bridge reports no account support, since
  Playgama's QA tool asks for a visible sign-in; pressing it there says sign-in isn't available), a purple **Sign in** pill sits beside the main menu's gear and a "Sign in to save to your account" row
  sits in Settings; both call `bridge.player.authorize()` from the press and disappear once signed in. Signing in
  can switch Bridge to the account's storage, so the game then reads it: if the account's save is further along
  (rebirths, then flights) the page reloads to play it; otherwise this device's save is written to the account.
  Locally (`mock` platform) the buttons show and say sign-in isn't available.
- **Device.** `bridge.device.type` decides the phone or desktop layout.
- **Config.** `playgama-bridge-config.json` sits beside `index.html` (written by `vite.config.ts`, in dev and in
  the build), as Playgama's build check requires.
- **Language.** English only, so `platform.language` isn't used.

### Upload

```bash
npm run build:playgama
python scripts/zip_builds.py
```

Upload `store/build/cannon-catch-brainrot-playgama-1.0.0.zip` (or the contents of `dist-playgama/`) at
developer.playgama.com.

## Economy simulator

```bash
npm run sim
```

It plays the real cost, gacha and merge rules with a simple player model and prints the median time to
each milestone over 200 simulated players. Try other numbers without editing the config:

```bash
SIM='{"cannon":{"growth":1.3},"gems":{"bigChance":0.2}}' npm run sim
```

It reports the first two minutes (the hook), the run to the first rebirth, and the whole journey (a
player who rebirths as soon as allowed, through the end game). With the current numbers (medians):

| When | What happens |
| --- | --- |
| 33 s | First pull |
| 67 s | First cannon upgrade |
| 3 min | First Cloud Kingdom run |
| 9 min | First slot expansion, first Epic |
| 24 min | First Legendary |
| 29 min | All 10 ground-floor slots open |
| 36 min | Rebirth 1 (×1.5), Floor 2 |
| 53 min | First Storm Layer run |
| 1.1 h | Rebirth 2 (×2), Floor 3 |
| 1.7 h | First Edge of Space run |
| 1.8 h | First Mythic; rebirth 3 (×2.5), Floor 4 |
| 2.8 h | First Outer Space run |
| 3.2 h | Every slot on every floor open |
| 3.3 h | Rebirth 4 (×3.25) |
| 4.5 h | Rebirth 5 (×4.2) |
| 5.8 h | First Celestial (trophy) |
| 6.3 h | Rebirth 6 (×5.5) |
| 8.5 h | Rebirth 7 (×7.1) |
| 12.7 h | Rebirth 8 (×9.3) |

End-game rebirths (the 4th on) need at least cannon Lv 36, the level that reaches Outer Space, so it's
never skipped. Offline earnings aren't modelled.

It also prints each gacha tier's value per 1,000 gems, pity included, so a pricier tier is always
checked to be worth more per gem (Super: 1.67 Legendaries and 5.6 Epic-or-better per 1,000 gems,
against Basic's 1.21 and 3.5).

## Tuning

Development builds only (`npm run dev`; release builds remove it): press **T** (or the Tune button) for
the tuning panel: cannon level, a game-speed slider (×1 to ×20, not
saved), active play time (game time, which counts sped-up time, and real time; only while the tab is on
screen), hazards, coin buttons (+1K to +1B), gem buttons (+10 to +10K), and a full reset that needs a
second tap. **M** mutes.
All first-pass numbers live in `src/config.ts`.

## Code map

| File | What it does |
| --- | --- |
| `src/config.ts` | Rarities, roster, zones and their gem values, gacha tiers, merge recipe, upgrades, economy |
| `src/game.ts` | The state machine: run, landing, base, gacha, merging, backpack, level-up buttons, shop, tutorial arrows, camera |
| `src/economy.ts` | Upgrade costs, income, slots, pulls with hidden pity, merging and selling |
| `src/meta.ts` | Offline earnings, the daily streak, and collection book pages |
| `src/lore.ts` | A short story and a "likes" line for every brainrot, shown in the book |
| `src/pickups.ts` | The jetpack (in the sky, and worn) and the boosters standing in town, and where boosters can stand |
| `src/platform.ts` | The portal SDK wrapper: CrazyGames or Poki by build mode, events, ad breaks, the pill |
| `src/pause.ts` | The settings window (doesn't pause): CONTINUE, MAIN MENU, How to play, sound and music, About |
| `src/base.ts` | A plot's showcase (floor, name board, pedestals, brainrots, coins), and what's solid and how high the floor is, town-wide |
| `src/hub.ts` | The shared hub: paving, the cauldron, the shop stall and keeper, the five gacha machines with their pads and locks, the fountain |
| `src/tiles.ts` | The Lego-style tile texture for paving and plot floors |
| `src/characters.ts` | The 12 character models, their idle animations, blinking, and the Mythic rainbow |
| `src/world.ts` | Sky pieces, cannon, player avatar, gems, hazards, guide arrows, labels |
| `src/layout.ts` | The town: the lane, the eight plot slots, where the hub's things stand, and walking limits |
| `src/net.ts` | The town's bots: bot players on the real economy, events, emotes, standings |
| `src/remote.ts` | Draws other players (avatars, name tags, poses, parachutes) and their plots from server snapshots; anyone right at the camera, or standing between the camera and the player, steps out of the shot, and name tags within 5 m of it are left off |
| `src/menu.ts` | The landing menu for returning players: logo, nameplate, PLAY, the Collection and Customize tiles, sound and music |
| `src/menuScene.ts` | The landing menu's stage: a floating sky island with the player, the cannon and their best brainrots, framed into the menu's free room |
| `src/scenery.ts` | Sky dome, ground, hills, mountains, swaying trees, ground cover, windmill, pond, butterflies, the leaderboards |
| `src/countryside.ts` | The land seen from the air: fields, hedges, hay, roads, the river and bridge, the lake, farms |
| `src/fx.ts` | Particle bursts and wind streaks |
| `src/hud.ts` | HTML overlay: wallet and gems, altitude, run gems, meters, dock, shop, modals, level-up buttons, tuning panel |
| `src/icons.ts` | Brainrot portraits for cards, rendered from the 3D models |
| `src/input.ts` | Mouse, keyboard and touch input |
| `src/audio.ts` | Sound effects and voices from the recorded files in public/audio |
| `src/store.ts` | Local save: coins, gems, slots, backpack, upgrades, rebirths, flights, hints, settings |
| `scripts/sim.ts` | The economy simulator |

In dev builds, `window.game.debugStep(seconds)` advances the game at a fixed 60 fps,
`window.game.debugPaused = true` stops the frame loop, and opening the page with `?nosave` starts
fresh without reading or writing the real save. These are for scripted tests in throttled tabs.

## Y8

`npm run build:y8` makes the Y8 build in `dist-y8/`, with Y8's own SDK (https://docs.y8.com); `npm run dev:y8` runs
it locally. The code is in `src/y8.ts`.

**Ids.** The App ID and Game ID (314033) come from the game's SDK Initialization tab at developer.y8.com and sit in
`.env.y8` (they're public, not secrets). Without the App ID the game plays normally but
has no Y8 sign-in, cloud save or ads; without the Game ID, no ads. The build warns when one is empty.

What the build does, following Y8's game requirements and ad rules:

- **Focus.** The game stops and goes silent when the tab is hidden or the player clicks outside it, and carries on
  from the same spot when focus comes back or the game is pressed (no catching up on the time away).
- **Ads.** Y8 allows interstitials only after a press on a button, never by themselves, so they come after LAUNCH,
  before the player walks to the cannon: from the 3rd flight on, at most one every 8 flights and 8 minutes, the first
  no sooner than 5 minutes in. One that doesn't start within 4 seconds is skipped. Rewarded ads only on request, paid
  only on `adViewed`. An ad that turns up late still stops the game while it shows.
- **Saves.** Always on the device. Signed in to Y8, a copy goes to the account at most every 20 seconds (Y8's limit is
  30 KB); at sign-in the save that's further along (rebirths, then flights) is kept.
- **Sign in.** Y8 signs players in by itself where the browser allows it; the Sign in buttons (main menu and
  Settings) cover the rest. Guests can play everything.

To upload: `npm run build:y8`, `python scripts/zip_builds.py`, then
`store/build/cannon-catch-brainrot-y8-1.0.0.zip` at developer.y8.com. Y8 also asks for a gameplay video (16:9, at
least 1280×720 and 15 s, MP4 or MOV, 50 MB at most), screenshots at exactly 1280×720 or 760×570, promo images at
1920×1080, 1080×1920 or 760×570, and an accurate AI Declaration.

Those images are in `store/y8/`: `standard-760x570/` (recorded at 4:3 with `rec.mjs <dir> standard`), `widescreen-1280x720/`
(from `store/screenshots/`) and `promo/` (the hero covers, plus a 760×570 game card of the same scene).
The gameplay video is `store/y8/video/gameplay-1920x1080.mp4` (21.5 s, no sound, out of git like the other videos): one
unbroken flight, since Y8 turns down clips edited together. Record it with `rec.mjs <dir> landscape full` and encode it
with `edit.py <dir>/landscape out.mp4 '[["full",0.6,22.1]]'`.
