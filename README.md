# Abyssal: rendering and multiplayer spike

A kelp forest off Cannery Row with a glowing Pacific sea nettle, and two divers who see each other move under an authoritative server.

## Run it

Needs Node 22.18 or newer.

```bash
npm install
npm run dev
```

This starts the dive server on port 2567 and the game on port 5173. Open `http://localhost:5173` on this computer. On a second device on the same wifi, open `http://<this computer's IP>:5173` (Vite prints the Network address).

Opening the game without a party code starts a new party and puts its code in the address bar, for example `?party=KQTD`. **Copy invite link** in the bottom-right card copies a link to the same party; whoever opens it joins your dive. A party holds two divers.

If a tab reloads, a laptop sleeps or the connection drops, the tab rejoins on its own and gets its diver back where it was. The server holds a dropped diver's seat for 15 minutes. Each tab or window is its own diver, so two windows on one computer make a party of two.

Controls: **WASD** or the arrow keys swim, **K** rises, **J** sinks. **Space** acts on the nearest thing in front of you: hold it to calm the lingcod, buddy-breathe a downed diver or bag a find, press it to harpoon the drone or ping with sonar, climb out at the station's line or dive again. On the station's screen, **A** and **D** pick a kit. **Alt** shows the labels of every find your lamp reaches. **B** seats a bot buddy in the empty second seat, or removes it. **M** mutes the sound. A gamepad works too (left stick, X or right trigger to act).

The dive is zone 1, Cannery Row: a shore dive from San Carlos Beach north along the breakwater, then west under the kelp past McAbee Boulders and the Urchin Barren, through a gap in a granite wall (the Surge Gate) to the cannery's ruins, about 250 m in all. The Anchovy Line runs off it north-east into the bay. Each part of the route has its own water: green-gold and bright in the shallows, darker and bluer out on the Anchovy Line and past the Surge Gate, nearly black at the ruins. Its name shows top left as you swim into it. The zone is authored in `shared/zones/cannery-row.ts` as layers (ground and its reef, barren and fill, crevices, rocks, kelp groves and the lanes kept clear through them, and what lives and lies in each part), and `shared/zones/build.ts` turns that into the level the server and both browsers share. Each diver's lamp lights by 3D distance, so the floor only shows when you swim down to it. A shadow and a plumb line under each diver show its height above the ground.

**The first fight.** A sick lingcod guards its egg mass among the rocks of the Kelp Corridors and goes for whichever diver is nearest its eggs: it stalks them, coils, and lunges. It glows violet until you calm it, and it can only be calmed between lunges. Read the coil: let go of the action key and slip aside, since a diver still holding on a moment into a coil, a lunge or a seizure knocks a quarter off the animal's calm, and again each second they hold on. Calming goes twice as fast for the diver it is not going for, so one diver draws it over the eggs while the other calms it; the caption at the bottom says who it is after. A survey drone patrols midwater over the Urchin Barren, hunts a diver it can see and charges an electric shock. While it hunts or charges a diver it turns its plating to them and their harpoon glances off, so they slip the shock and hit it as it cools down, or their buddy hits it from the side. These shared rules live in `shared/creatures/calm.ts` and `choosePrey` in `shared/creatures/common.ts`, so later animals, such as the octopus, follow them by calling them. Air drains faster the deeper you are and refills at the surface; bites and shocks cost air. A diver out of air sinks until the other diver holds the action key beside them. An area is calm once every sick animal in it is calmed and every machine wrecked, and it stays that way for the evening, with no reset and no air given back.

**Kits.** Each diver picks a kit on the field station's screen before a dive and keeps it until the dive ends at the exit; a station line partway along never swaps it, and a wipe keeps it too. Two divers carry different kits, and the bot buddy takes the harpoon if it is free, else the field medic's kit. The **harpoon** is the only kit that wrecks machines. **Sonar** pings with a press of the action key in open water: within 15 m it brings a hidden cabezon off the rock without his ambush, shows the labels of the finds around it, and marks a machine, whose plating then turns no harpoon for a few seconds, so sonar marks and the harpoon fires. The **field medic** buddy-breathes twice as fast from arm's length, and holds the action key on a buddy running low to pass them air. The rules are in `shared/kits.ts`; the arena and the bot buddy ask it what a kit can do.

**Station lines and wipes.** A station's line is the float with the lantern; there is one at San Carlos Beach, one at McAbee Fork where the McAbee branch leaves the route, and one at the exit past the ruins. Swimming past a line makes it the dive's checkpoint, which the Tab chart marks. If both divers go down, both start again at the last line passed with full air, and only the areas they went down in reset, and there only the animals and machines not yet calmed or wrecked. A diver who climbs out at a line goes back in at the same line. `shared/progress.ts` keeps this for the evening.

**The Kelp Corridors.** Two sick nest guards wait under the canopy. A cabezon lies camouflaged on the granite beside his eggs, in a nook north of the route by the east crevice; the action key and the HUD pass over him until he bursts up at a diver almost on top of him. Once revealed he guards the nest and is calmed between lunges like the lingcod, and left alone for a while he hides again. Schools of blue rockfish mill over each nest and in the open kelp; a school bolts with a flash and a rush of tail beats when a diver swims into it, and when a creature near it starts hunting, which the top rule announces, so a scatter warns of a nest ahead. Each calmed animal lets you take a swab, a water-sample find for the log.

**San Carlos Beach and the Breakwater.** The dive opens on the sand with a guide line in the caption that names the keys, and a sea lion seizing on the breakwater, announced at the top and heard from the beach. Along the breakwater rocks the guide teaches rising, sinking, acting and labels. The sick sea lion lies hauled out on a flat rock at the surface: rise beside it and hold the action key between its seizures to calm it, then take its serum swab. Two healthy sea lions loop the breakwater and buzz past divers. Down on the rocks are an opalescent nudibranch, a sea lemon, and a wolf eel in the crevice.

**The Anchovy Line and the Urchin Barren.** From the Kelp Corridors a trail of dead anchovies runs north-east out into the bay, deeper and darker with each drift; the first time a diver comes upon a drift it glints and the top rule announces it, and the chart marks each one. Under each drift lies a water sample, and their nitrate climbs from one to the next toward Moss Landing: the reading is on each sample's ground label. West along the route, the Urchin Barren is kelp grazed down to bare rock by patches of purple urchins. Their spine tips glow violet as a diver comes low over them, and a diver who touches down among them is spined and loses air, so the barren's own water sample and urchin tests are taken hovering. Its sample reads ordinary: the barren is a red herring.

**Bag, surface, come back tomorrow.** Each diver starts the evening at the field station, the dive's town, with the party's shelf of everything logged so far, and dives from there. Finds lie on the reef with their Latin names on the ground, coloured by kind the way Diablo II colours items: specimens plain, water samples blue, fossils green, evidence gold. Some lie in the open; the rest are low in the kelp, out on the Anchovy Line, and at the far ends of crevices you have to swim down into. The ammonite lies in McAbee's rubble, a heap of pale fill that doesn't match the granite around it. Holding the action key on a find bags it, six to a bag. A fossil or the ammonite takes both divers holding the key on it at once to pry free (the bot buddy helps, and swims over from wherever it is). The wrecked drone drops a housing with a maker's mark. Finds count once a diver climbs out at a station's line, which logs and saves them. A bag that is never logged is lost if both divers go down, and its finds go back where they lay. Logged fossils and evidence are gone from the reef for good; specimens and samples grow back by the next evening.

**Lost gear.** Dive gear drops with random stats, and what a diver wears changes how they dive. There are four slots (tank, fins, lamp, rig) and three tiers: tuned (blue), rare (yellow) and named (orange), each named piece with a power that changes a rule. The swell uncovers six pieces over the zone, better the deeper they lie, and replaces the ones taken each time the party goes in from the station. A calmed animal leaves the lost gear that was snagged beside it, and a wrecked machine leaves rare or named salvage, once an evening each since both stay calmed or wrecked. No animal is looted, and no gear is made from one. A piece takes a bag slot, is lost with the bag, and hangs in the party's locker once logged. **G** opens the locker at the station, where **Space** wears a piece and **X** twice gives it away. A piece is worn by one diver at a time, by name. Filled Atlas families give both divers a small boon. Boons only read the log, and gear never goes among the finds, so nothing here spends a clue.

**The bot buddy** follows you, surfaces for its own air, buddy-breathes you and helps pry. When you near a nest it draws the guard by hovering over the eggs and slips its lunges, so you calm it twice as fast; it never calms anything itself. It harpoons the drone, or, as the medic, swims in close on the far side as the decoy; either way it slips the shock when the drone hunts the bot. As the medic it also passes you air when you run low. It bags the finds you swim past without taking, and any find near you once your bag is full.

The save is one file per party code, written each time a diver logs finds: in the deployment's data directory on an Amp Box (`$AMP_DEPLOYMENT_DATA_DIRECTORY/saves`), which survives deploys and restarts, and in `./saves` otherwise (`ABYSSAL_SAVES` picks another folder). Coming back with the same party link picks up the same log.

Useful URL options:

| Option | Effect |
| --- | --- |
| `?party=KQTD` | Join this party instead of starting a new one |
| `?name=Jaime` | Diver name shown to the other player |
| `?lines=600` | Render about this many rows before upscaling to the screen (default 450) |
| `?fps=0` | Draw on every display refresh instead of capping at 60 fps |
| `?webgl` | Force the WebGL2 backend instead of WebGPU |
| `?scale=0.5` | Render at lower resolution on a slow machine |
| `?server=ws://host:2567` | Point at another dive server |

If the server can't be reached, the client dives solo after a few seconds and keeps trying to join.

The card in the bottom-right corner also shows the frame time, the frame rate and the ping.

## Host it

```bash
npm run build   # the client into dist/, the server into build/server.mjs
npm start       # serves both on $PORT (default 2567)
```

One process serves the built client and the dive server's websocket on one port, so the game is one link. `build/server.mjs` bundles the server's dependencies and needs only `dist/` beside it. `.amp/box.yaml` deploys it to an Amp Box with `amp boxes deploy`.

## Check it

Run these before committing:

```bash
npm run typecheck      # tsc
npm run lint           # oxlint with Ultracite's core preset (oxlint.config.ts)
npm run format:check   # oxfmt with Ultracite's preset (oxfmt.config.ts); npm run format rewrites files in place
```

Besides Ultracite's rules, `lint/keys.js` adds one of the game's own, `abyssal/keys-from-table`: it reports a key name written bold by hand, such as `<b>Space</b>`, and a key event's `code` or `key` compared with a string, since both belong in `client/src/keys.ts`. Fix what the linter reports rather than turning its rules off. GitHub Actions runs the same three on every push to main and every pull request (`.github/workflows/check.yml`).

## Bots

`npm run bots` opens two separate browsers against a running `npm run dev`, swims both divers with real key presses, and saves screenshots and one video per client in `bots/out`.

```bash
npx playwright install chromium   # once
npm run bots
```

Without a GPU (CI, cloud boxes) use the bundled software-rendered Chromium and slow the key presses down to match its frame rate:

```bash
BROWSER=sparticuz PACE=4 W=800 H=450 QS='&scale=0.5' npm run bots
```

`bots/smoke.ts` checks the server alone: party rooms, input acknowledgement, a full party, and a dropped diver rejoining its own seat and position (`npx tsx bots/smoke.ts`; set `SERVER_URL` to check another server).

`bots/save.ts` checks bagging, prying with the bot buddy, logging at the station and the save against the built server, run the way a Box runs it: it stops the server, starts a second read-only release on the same data directory, and checks the party's log and the reef are as they were. It also loads a save from before gear, and checks that worn gear is saved (`npm run build && npx tsx bots/save.ts`).

## How it fits together

| Path | Role |
| --- | --- |
| `shared/` | Level layout, constants and diver movement and collision, used identically by client and server |
| `server/` | Colyseus room per party: 30 Hz fixed step, applies queued inputs, broadcasts diver state, holds dropped divers' seats; serves the built client in production |
| `client/src/net.ts` | Predicts your own diver, reconciles with the server, interpolates the other diver, rejoins after a drop |
| `client/src/party.ts` | Party code, invite link, this tab's diver id, frame time and ping card |
| `shared/arena.ts` | The fight: air, buddy breathing, the action key's target and the reef's phases. It runs every creature through one interface. The server runs it |
| `shared/creatures/` | One file per creature's rules (`lingcod.ts`, `drone.ts`), the `Species` interface they share in `common.ts`, and the registry in `index.ts` |
| `server/buddy.ts` | The bot buddy that fills the second seat |
| `client/src/creatures/` | One file per creature's look, registered by kind in `index.ts`. Each view also plays its species' own events, such as the sea lion's seizure, with their sparks, sound and news line |
| `client/src/fight.ts` | Fight effects (harpoon line, shock, the calm release), built from `sparks.ts`, `pulses.ts` (soothing ripples and flashes) and the drawing helpers in `fight-kit.ts` that the creature views share |
| `client/src/sound.ts` | Fight sounds synthesised with Web Audio, so they add nothing to the download, and the `tone` and `hiss` a creature's view builds its own sounds from |
| `client/src/nettle.ts` | Procedural _Chrysaora fuscescens_: scalloped bell, oral arms, tentacles, pulse |
| `client/src/env.ts` | Seafloor with caustics, granite boulders, giant kelp, scatter, light shafts, marine snow |
| `client/src/diver.ts` | Procedural diver with headlamp, plumb line, fin kick and exhaled bubbles |
| `client/src/iso.ts` | Isometric view: orthographic camera, low-resolution pixels, each diver's light radius and drop shadow, bloom |
| `client/src/keys.ts` | Every key the game binds, by action, with the name prompts show. Input, the HUD's prompts and key hints, the zone guides' `{action}` placeholders (such as `{act}`, or `{swim}` for all four swim keys), the station, the chart and the menu's Controls page all read it, so a key change is one edit there |
| `client/src/hud.ts` | Plate-style specimen card with depth, air and bag, specimen label, diver names, action prompts, the station marker |
| `shared/loot/items.ts` | Every find: its Latin and common name, kind, field note, and whether it takes both divers |
| `shared/loot/haul.ts` | Finds on the reef and in the divers' bags: bagging, prying, drops, lost bags. The server runs it |
| `shared/gear/` | Gear: slots, stats, named pieces and family boons (`gear.ts`), how a piece is rolled (`roll.ts`), where the swell leaves it (`tide.ts`), and the party's locker (`locker.ts`) |
| `shared/station.ts` | The field station: where divers climb out, and the party's log of finds, which is the save |
| `server/save.ts` | Reads and writes each party's log as a file, replacing it in one rename |
| `client/src/loot/` | Each find's look (`looks.ts`), and its glint and ground label (`view.ts`) |
| `client/src/gear/` | The locker screen |
| `client/src/station/` | The station's line and lantern on the reef (`line.ts`), and its screen with the shelf (`screen.ts`) |

To add a find: add it to `shared/loot/items.ts`, give it a look in `client/src/loot/looks.ts`, and place it in the level's `loot` list. A creature that leaves something behind names it in its species' `drops`. Item keys are checked names (`ItemKey`), so a find without a look, or a misspelled key in the level or a `drops`, fails `npm run typecheck`.

To add a named piece: add it to `NAMED` in `shared/gear/gear.ts`. A species' `gear` says what comes loose beside it: `least` sets the lowest tier, and `named` gives one piece outright. For a boss's own reward, mark the piece `gift: true`, which keeps it out of every random roll, and name it in the boss's `gear`.

To add a creature: write its rules in `shared/creatures/<kind>.ts` and its look in `client/src/creatures/<kind>.ts`, register both by kind (the rules through `anySpecies` with a type guard that checks `c.kind`, as `isLingcod` does), and place it in the level's `creatures` list. Kinds are checked names (`Kind`, the keys of `SPECIES`), so a kind without a view, or a misspelled kind in the level, fails `npm run typecheck`. Events of its own, such as the sea lion's `seizing`, are a type beside its rules (`SeaLionEvent`) added to `CreatureEvent` in `shared/creatures/index.ts`; its view's `react` plays them and returns their news line, and the HUD's and `main.ts`'s event tables (`FightTable`) reject them. The arena, the network and the HUD need no change.

Rendering uses three.js `WebGPURenderer` with TSL node materials; browsers without WebGPU fall back to WebGL2 automatically.
