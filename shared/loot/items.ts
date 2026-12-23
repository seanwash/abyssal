/**
 * Everything a diver can bag, by the `item` key the level, the network and the save use. Each
 * entry is data only: how its ground label reads, its category, and whether it takes both divers.
 * The rules live in `haul.ts`; each item's look lives in `client/src/loot/looks.ts`.
 */

/**
 * Ground labels take their colour from the category, the way Diablo II colours items by quality:
 * specimens are plain, samples blue, fossils green like set items (their families grant set boons
 * later), and evidence gold like uniques.
 */
export type Category = "specimen" | "sample" | "fossil" | "evidence";

export interface Item {
  /** The binomial or classification on the ground label, in italics. */
  latin: string;
  common: string;
  category: Category;
  /** A short field note for the station's shelf and the case board: what a diver saw, never what it means, which the board leaves to them. */
  note: string;
  /** Prying it free takes both divers holding the action key at once. */
  pry?: boolean;
  rare?: boolean;
}

const items = {
  "urchin-test": {
    latin: "Strongylocentrotus purpuratus",
    common: "Purple urchin test",
    category: "specimen",
    note: "The bare shell of a purple urchin. Whole barrens of them can mow a kelp forest down to rock.",
  },
  "opalescent-nudibranch": {
    latin: "Hermissenda opalescens",
    common: "Opalescent nudibranch",
    category: "specimen",
    note: "A sea slug striped in electric blue and orange, grazing hydroids on the breakwater's rocks.",
  },
  "sea-lemon": {
    latin: "Doris montereyensis",
    common: "Monterey sea lemon",
    category: "specimen",
    note: "A yellow nudibranch that feeds on sponges and smells faintly of fruit out of the water.",
  },
  "wolf-eel": {
    latin: "Anarrhichthys ocellatus",
    common: "Young wolf eel, sketched",
    category: "specimen",
    note: "Orange and slender, not yet the grey giant it will be. Sketched for the atlas where it lay in its den, and left there.",
  },
  "turban-snail": {
    latin: "Tegula pulligo",
    common: "Dusky turban snail",
    category: "specimen",
    note: "Grazes high on the kelp and drops to the floor when the canopy thins.",
  },
  "abalone-shell": {
    latin: "Haliotis rufescens",
    common: "Red abalone shell",
    category: "specimen",
    note: "Empty, the nacre still bright. Abalone keep under ledges where the surge cannot reach.",
  },
  "sunflower-star": {
    latin: "Pycnopodia helianthoides",
    common: "Sunflower star, wasting",
    category: "specimen",
    note: "Its arms are falling away from the wasting disease. With the stars gone, hunting urchins falls to the sea otters, and they pass over the starved ones on the barrens.",
  },
  "bloom-sample": {
    latin: "Pseudo-nitzschia australis",
    common: "Water sample, bloom diatoms",
    category: "sample",
    note: "Murky brown water from beside the last anchovy drift, thick with diatoms. This kind can make domoic acid.",
  },
  "nitrate-barren": {
    latin: "Nitrate, 4 µmol/L",
    common: "Water sample, Urchin Barren",
    category: "sample",
    note: "Taken over the grazed rock. An ordinary reading for the season.",
  },
  "nitrate-anchovy-1": {
    latin: "Nitrate, 12 µmol/L",
    common: "Water sample, first anchovy drift",
    category: "sample",
    note: "Taken under the first drift of dead anchovies, where the line leaves the kelp. A little high.",
  },
  "nitrate-anchovy-2": {
    latin: "Nitrate, 21 µmol/L",
    common: "Water sample, second anchovy drift",
    category: "sample",
    note: "Taken under the second drift, farther out along the line. The water is no colder here than in the kelp.",
  },
  "nitrate-anchovy-3": {
    latin: "Nitrate, 34 µmol/L",
    common: "Water sample, third anchovy drift",
    category: "sample",
    note: "Taken under the last drift before the dark, the farthest out toward Moss Landing.",
  },
  "lingcod-swab": {
    latin: "Ophiodon elongatus, mucus",
    common: "Swab from the calmed lingcod",
    category: "sample",
    note: "Taken once it settled. No wound and no parasite, and anchovy scales between its teeth.",
  },
  "cabezon-swab": {
    latin: "Scorpaenichthys marmoratus, mucus",
    common: "Swab from the calmed cabezon",
    category: "sample",
    note: "Taken once it settled. Two sick nest guards a few metres apart is no accident.",
  },
  "sealion-swab": {
    latin: "Zalophus californianus, serum",
    common: "Blood serum from the seizing sea lion",
    category: "sample",
    note: "Well fed and unhurt, yet seizing, its head weaving side to side. Its serum holds domoic acid, which attacks the nerves.",
  },
  "capitola-shells": {
    latin: "Mollusca, Purisima Fm.",
    common: "Capitola shells, 3 to 7 million years",
    category: "fossil",
    note: "Clams and snails packed into pale sandstone, like the shell beds in the cliffs below Depot Hill.",
    pry: true,
  },
  "megalodon-tooth": {
    latin: "Otodus megalodon",
    common: "Megalodon tooth",
    category: "fossil",
    note: "The legendary find. Real ones turn up in the bay's rock now and then.",
    pry: true,
    rare: true,
  },
  ammonite: {
    latin: "Ammonoidea",
    common: "Ammonite, out of place",
    category: "evidence",
    note: "Ammonites died out with the dinosaurs, 66 million years ago. This one's ribs are sharp, and the pale rock around it doesn't match McAbee's granite.",
    pry: true,
    rare: true,
  },
  "drone-housing": {
    latin: "Machina exploratrix",
    common: "Survey drone housing",
    category: "evidence",
    note: "A brass sampling housing off the wrecked drone, stamped with a maker's mark someone filed half away.",
  },
} satisfies Record<string, Item>;

/** An item's key: one of the entries above, which the level's finds, species' drops and the looks are checked against. */
export type ItemKey = keyof typeof items;

/** Every find by its key. Lookups take any string, since snapshots and saves carry the key as text. */
export const ITEMS: Record<string, Item> = items;
