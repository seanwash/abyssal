# Adding to the dive

Each piece has files of its own, and a line in a few shared lists. The compiler names every list that lacks a line, except where this page says it cannot. Run these from `blood/`:

```sh
blood check
blood test rules
```

## A zone

Copy `rules/trial.blood`, the smallest zone there is. `rules/cannery_row.blood` is a full one.

| Your files | What is in them |
| --- | --- |
| `rules/<zone>.blood` | Its `Place` (areas with their water and light, station lines, finds, gear spots, drone patrol), its animals, and its `Plan` with the route kept clear of kelp |
| `client/<zone>.blood` | What people built there, if anything, as `client/built.blood` does for Cannery Row |

Then give it a line in these lists:

- `rules/zones.blood`: `Zone`, `Zone.place`, `Zone.reef` and `Reef.animals`. Add new zones at the end. Saves hold them by name.
- `rules/travel.blood`: `Log.opens`, which says when a party may dive there. Most zones open with a page of the case: `l.board.worked_out(.One)`.
- `client/stage.blood`: `Built.raise` and `has_shoal`.

The station offers the zone once it is open, and the server and saves need nothing more. A zone has no drone unless it has a `patrol`, and no Surge Gate unless it is `gated`; both are where Cannery Row has them.

Elkhorn Slough's tide runs in any zone whose `Place` is `tidal`. `d.tide.now(d.clock)` says which tide runs and how long is left, and `d.stream(p, d.clock)` how fast the water moves at a point; both are in `rules/tide.blood`. The current follows the slough's own channel, so another tidal zone needs a channel of its own there. Grass is planted in `client/meadow.blood`.

To look at any zone without a party, open the page with `?at=u,v,height&zone=elkhorn_slough`. Add `&tide=40` to start 40 seconds into the tide's turn, `&calm=1` to find the animals well already, and `&quiet=1` to find the machines wrecked. The otter leads through the docks only with both. `&still=1` finds Cannery Row as it is once the ebb pump has stopped, with its animals still sick unless you add `&calm=1`. The octopus's den is at `?at=-96.3,-4.6,-5&calm=1&still=1`.

A zone keeps its own evening while the party is elsewhere: animals, drone, finds, gate, tide and line. If your zone has something else that belongs to an evening, such as another machine, add it to `Evening` in `rules/travel.blood` and to both halves of `Dive.travel`. The compiler does not notice if `Dive.travel` forgets it. What the log holds goes along by itself.

Kits go along too, and climbing out at any zone's exit lets a diver change theirs. So a party can leave a zone part way, swap kits at another zone's exit and come back. That is meant: each zone swum to its exit is a dive of its own.

## An animal

| Your files | What is in them |
| --- | --- |
| `rules/<kind>.blood` | Its `Nature`, song, what it does each step, and its bytes |
| `rules/<kind>_tests.blood` | What it promises the divers |
| `client/<kind>.blood` | Its body, voice and words |

Then give it a line in each list in `rules/creatures.blood` and `client/creatures.blood`, and put it in its zone's animals. `read_mind` is the one list the compiler cannot check: it must read what `Mind.write` wrote. An animal's place in its zone's list is how messages and finds know it, so add new ones at the end.

An animal that lives at the surface sets `afloat` in its `Nature`, and then moves itself, because no diver's body can go up there. The otter does, in `rules/otter.blood`. `client/cove.blood` lays glints and rings on the water over her, since this camera looks straight through the surface. An animal that should keep its finds for a while after it is calm says so in `Dive.keeps_back`, and hands them over later with `Dive.give_up`.

A second zone's animals load their voices when the party first goes there. `checks/two.mjs` names only the sounds Cannery Row loads, so a new kind's sounds go by number there until you name them.

## A find

`rules/items.blood`: a line in `Item` at the end, its facts, and its zone in `Item.zone`, which ends in a catch-all, so the compiler does not ask. Its look goes in `client/finds.blood`. It lies on the reef by the zone's `spots`, or an animal leaves it by `Beast.leaves`.

A find that is a clue needs a place to look for it. One in the zone's `spots` has that already. For one that an animal or a machine gives up, add where to `Item.sought_at` in `rules/heading.blood`, and to `Dive.goal_of` how near its mark goes out if 3 m is too close. The board and the marks may name the place, and never what waits there. If the place’s own name would tell, `Dive.goal_of` gives a direction until the party has been there. A zone with banks or walls lists its deep ways in `Zone.deeps`, so that marks lead round them, and `rules/heading_tests.blood` swims every way.

## A machine

There are three: the survey drone, in `rules/drone.blood` and `client/drone.blood`, the hammer, in `rules/hammer.blood` and `client/hammer.blood`, and the ebb pump, in `rules/pump.blood` and `client/pump.blood`.

To put a hammer in another zone, give its `Place` a `Footing` in `hammers`: where it stands, and which finds its wreck leaves. A zone can have several. The floor for 5 m round it should be bare, level and at least 4 m deep, so that a diver can get above its ring. Its blows break any song within 22 m along the floor (`DIN`), and `Dive.shudder` says how hard a point shudders from the last one.

The ebb pump stands at `PUMP`, in any zone whose `Place` is `pumped`. The jetty, the way behind it and its pipe hang off that point, in `rules/jetty.blood`, and the mites it calls are in `rules/mite.blood`. Its hull never moves, so it is one mesh made once, in `client/pump_body.blood`. The current its mouths make runs only down their lanes. A diver holding the key on something at the pump keeps hold of it by `Dive.pump_grip`.

Anything that should change once the pump is wrecked asks one of two things. `Dive.quiet()` says it is stopped this evening, and stills the hammers. `Log.stilled` says the party has stopped it on some evening, and is kept in their save for good, so it can be asked in any zone.

Cannery Row heals once `Log.stilled` is set. `Dive.healed()` in `rules/heal.blood` asks for both that and the zone, and everything that changes there hangs on it: which animals are well, what the octopus sets out, the water in each area and the finds that no longer lie along the Anchovy Line. Her fresh shells and the crackle of the reef are in `client/row.blood`. The octopus and the sea lion stay well on every later evening too, and each has a piece of gear out in place of the one its fight gave. A seal leads divers to whatever its `Haunt` `shows`, which is how the sea lion takes them to its piece. A diver who joins the party finds the row as the party has it. Nothing on the plate may say why it changed, since the case only says the noise fits the animals' sickness.

A machine's stiff parts go to the graphics card once, through `Rigid` in `client/steel.blood`, and each frame sends only where every part is. Number the parts, build each at `ORIGIN` with its skin `of_part`, and give `Rings.machine` their places. Ropes and other thin things that bend go as rings. Sending every point again each frame makes Chrome stop and wait. A look that draws only steel and bronze starts with `#define MACHINE`, which leaves the animals' hides out of its shader.

Another kind of machine needs a field of its own in `Dive`, in `Evening`, in both halves of `Dive.travel`, and in `Dive.write` and `Dive.read`. If it moves, it also needs a last body in `Dive.bodies`. A list with one entry for each that stands in the zone, as the hammers have, leaves it out of zones without one.

## Wildlife

Healthy animals that live in the background are not in `creatures.blood`. Nothing can aim at, hurt or bump into them, and they never glow or bruise, because both mean a sick animal.

Harbor seals come to look at divers, so the server moves them, in `rules/seal.blood`. To put one in another zone, give its `Place` a `Haunt` in `seals`: where it hauls out, and the places in the water it swims between. Keep it away from anything that needs a diver's attention.

Fish, crabs, clams and shorebirds are in `client/wildlife.blood`, and their bodies and shader in `client/critters.blood`. Each browser works them out for itself, so what they do may depend only on the dive's clock and tide and on where divers and their lamps are. Then two divers see nearly the same thing without a message being sent. `Wildlife.settle` lists where each lives in the slough, and `settle_row` the fish that come back to Cannery Row once it has healed.

## A rough evening

A party that has worked out page one and brought something back from the slough can choose a rougher evening in Cannery Row, for a prize. The rules are in `rules/rough.blood`, with who is offered what in `Dive.offers`. `client/evenings.blood` is the station's list and `client/night.blood` the lamps and the dark water.

A condition changes a rule. It never gives an animal more health or a song more notes, and any kit must still win every fight in it. To add one, give `Sky` a field and `Sky.bits` a bit of its own. The evening and the shelf send those bits, and `write_tonight` keeps the next two for itself, so a third condition has to move them. The compiler asks for none of this. Then put it in `Dive.offers` and give it its words in `client/evenings.blood`.

A condition holds only where the party chose it. Animals that are already well, as in a healed Cannery Row, stay well, and the last one calmed frees the prize. The story may never wait for a rough evening.

By night only living things glow. Machines take a grey, moonlit edge, so a new one needs `#define MACHINE` as above.

To look at an evening without a party, add `&night=1`, `&restless=1` or both to `?at=u,v,height`.

Re-rigging is in `rules/rerig.blood` and `client/rerig.blood`. A line moves only between pieces for the same slot, so it never goes where it could not have been rolled. It opens with a party's first rare or named piece.

Two things cost more than their spare, and give the plain and tuned ones a use. A knack takes `KNACK_COSTS` more, and a power `POWER_COSTS`. A power may come off a named piece for any slot, and a rare or named piece holds one besides its own. `cheapest` picks the spares, and never a rare or named one.

## Gear

Every number is in `rules/gear.blood`. `Stat.facts` holds how much a line rolls and the most that counts, however much gear adds up to. Make a step big enough to notice in the water. After raising a `most`, or adding a power, check that no fight becomes trivial with four pieces at their best.

Protection and calming have a cost, so that only a diver who sets out to reach the most of either does. `Slot.facts` lists the `rivals` that a slot has room for only one of, and re-rigging puts one in the place of the other. `room_words` in `client/rerig.blood` says so on the page. Before giving another slot either line, or making one bigger, check how many divers reach the limit by the fifth evening without trying.

A named piece needs its power's `gain` and `lost` in a few words, since the gear page puts those first in every comparison. If a power or a line does nothing without a certain kit or a buddy, say so in `needs`. The page then greys it out and leaves it out of the "better" and "worse" counts.

Every rare piece has a knack: a stat that counts only at certain moments. `When.facts` lists the moments and what each is good for, and `Dive.moments` says when it is one. A knack counts toward the same `most` as any line. Those limits are what keeps fights fair however powers and knacks are combined, so check a new power with every other one on and every stat at its most.

A party finds only plain and tuned pieces until its first rare or named one, which the first drone, a hammer or a boss gives. After `LONG_ENOUGH` trips rare ones turn up anyway.

The prize of a rough evening is rolled to suit the diver who frees it. `Suits` passes over lines, knacks and named pieces that would do nothing with their kit and what they wear in the other slots, while there is anything else to give. Every other find is left to chance.

Gear in a save may never get worse. `Piece.brought_up` raises old lines when a log is read, so if a line's `low` goes up, check that it still raises them.

## A diver in trouble

One diver's trouble must never end the dive for both. The rules are in `rules/stranded.blood`, and their words in `client/stranded.blood`.

A diver out of air for `GIVES_UP_AFTER` may hold the key to start again at the last line. What they had not logged goes back where it was found, and the plate says so first. A rescue stays better: it is quicker and keeps the bag, and giving up does nothing while a buddy has hold of them. The tide carries a diver out of air only as they sink, so they lie near where they fell. If you put in a gate or anything else that can part two divers, check that a buddy can get past it, or that the last line is on the right side of it.

A diver who drops out in the water keeps their place for `GRACE`. After that their buddy, at the station, can go on without them. That brings them out of the water and logs their bag, or puts it back if they were out of air. It never frees their seat, so nobody can be put out of the dive. They come back to wherever the party is, with their kit and gear, for as long as `HOLD`. Anything new that waits for everyone to be out of the water should ask `Dive.stays` and `aboard`, as `Dive.leaves_for` does, and then going on frees it too.

## A page of the case

All of it is in `rules/case.blood`: a line in `CasePage` and its words, then its questions in `Question`, their page in `Question.page` and their puzzles. Saves hold questions and answers by name. Each question's figure goes in `place_in` and `Hud.figure` in `client/board.blood`; draw it in a file of your own, as `client/page_two.blood` does.

A page opens when every question on the one before it is answered, and its clues wait loose until then. The board shows how to turn to it by itself.

Page one also asks whose machine it was, from the first clue to it until page two opens. `Shelf.seeks` says what a question still wants a diver to look for.

A clue can be added to a question at any time. A party that has already answered it keeps the answer, and can still pin the new clue.

## A hint for newcomers

All of it is in `client/lessons.blood`: a line in `Lesson` at the end, where doing the thing teaches it, and what the plate or the station says until then. Each browser keeps what its diver has learned, and one that dived before there were hints knows them all. Open the page with `?new` to be a newcomer again; it changes no save.

## The stories

Two stories are told on a page of the atlas, and `client/story.blood` plays both. Its `Story.eye` says where the plate looks in each `Scene`, and `Game.set_scene` where the divers are. The plate is the game itself, so new looks for divers, animals and kelp show there at once.

`client/opening.blood` has the words and times of the one a new diver sees first. It must give away nothing the case board asks. `?new` shows it again, and so does T at the station.

`client/ending.blood` has those of the end of page two. It is written from the party's log: who brought up what, who worked it out, and any animal they never met. Each diver sees it once at the station, `ended` in the party's save says who has, and T on the case board shows it again. A page three will have to change its last line, which says the story rests there.

## Messages

If you change what `rules/wire.blood` or any `write` sends, `WIRE` has to go up, once, when it is merged. Pages left open then reload.

## Working side by side

Two pieces built at once meet only in the lists above, a line each. Keep everything else in your own files. The likeliest places to collide are `creatures.blood` (both), `Item`, and `Dive` with `Dive.travel`.

## Checking it

`checks/zones.mjs` takes two divers to the trial reef and back through the real server, with a reload and a restart on the way. The trial reef opens only on a server started with `ABYSSAL_TRIAL` set, and only to a party that has worked out page one.

```sh
blood build client --target wasm32-unknown-unknown --emit cdylib -o web/abyssal.wasm
blood build server.main -o build/server
node checks/zones.mjs
```
