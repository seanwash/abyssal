import type { ItemKey } from "./loot/items";
import type { StationLog } from "./station";

/**
 * The case board, a page at the field station where the party works out what its clues mean. A
 * logged clue waits loose until a diver pins it to the question it bears on. Once a question has
 * the clues it needs, each diver marks the reading they believe, and it is settled when everyone
 * in the party marks the same one. A reading the clues rule out is struck with the reason, and the
 * others stay open. Pins and settled readings are part of the party's save.
 */

/** One possible answer to a question. */
export interface Reading {
  id: string;
  text: string;
  /** What in the clues rules it out. The reading without this is the one they bear out. */
  against?: string;
}

export interface Question {
  id: string;
  ask: string;
  /** The clues that have to be pinned before its readings open. */
  needs: ItemKey[];
  /** Clues that bear on it too, but that it can be answered without. */
  also?: ItemKey[];
  /** Empty while the game does not hold enough to answer it. */
  readings: Reading[];
  /** What the page says once the right reading is settled, or why it can't be answered yet. */
  close: string;
}

/**
 * Page one, Cannery Row. A later beat adds its clue to a question's `needs` or `also`; the machine
 * question waits for the clues that will give it readings.
 */
export const QUESTIONS: Question[] = [
  {
    id: "nitrate",
    ask: "Where is the nitrate coming from?",
    needs: [
      "nitrate-barren",
      "nitrate-anchovy-1",
      "nitrate-anchovy-2",
      "nitrate-anchovy-3",
    ],
    readings: [
      {
        id: "barren",
        text: "Off the Urchin Barren, now its kelp is gone",
        against: "Then the barren would read highest. It reads 4.",
      },
      { id: "moss-landing", text: "From somewhere out toward Moss Landing" },
      {
        id: "upwelling",
        text: "Up from the deep, with the season's cold water",
        against:
          "Upwelling brings cold water. The line got no colder as the nitrate climbed.",
      },
    ],
    close:
      "It climbs from 12 to 34 along the anchovies, while the barren reads an ordinary 4. The source lies out toward Moss Landing.",
  },
  {
    id: "sickness",
    ask: "What is making the sea lion sick?",
    needs: ["bloom-sample", "sealion-swab"],
    // The lingcod has anchovies in its teeth, the link between the bloom and the sea lion.
    also: ["lingcod-swab"],
    readings: [
      {
        id: "hunger",
        text: "Hunger, with the urchins eating the kelp",
        against:
          "The sea lion was well fed, and hunger puts no domoic acid in its blood.",
      },
      {
        id: "wasting",
        text: "The wasting disease that took the sea stars",
        against: "Wasting is a disease of sea stars. Sea lions don't catch it.",
      },
      { id: "bloom", text: "Poison from the bloom" },
    ],
    close:
      "The bloom's diatoms make domoic acid. Anchovies eat the diatoms, and sea lions eat the anchovies.",
  },
  {
    id: "ammonite",
    ask: "How did an ammonite get here?",
    needs: ["ammonite"],
    readings: [
      { id: "hauled", text: "In a load of rock from somewhere else" },
      {
        id: "beds",
        text: "Out of the bay's own fossil beds",
        against:
          "The beds around the bay are 3 to 17 million years old. Ammonites were gone 66 million years ago.",
      },
      {
        id: "surf",
        text: "Down the coast, rolled along by storm surf",
        against: "Surf would have worn it smooth. Its ribs are sharp.",
      },
    ],
    close:
      "No fossil bed around the bay is old enough to hold it, and the pale rock isn't McAbee's. Somebody hauled it in and dumped it.",
  },
  {
    id: "machine",
    ask: "Whose machine was it?",
    needs: ["drone-housing"],
    readings: [],
    close: "The maker's mark is filed half away. It will take more than this.",
  },
];

export interface Pin {
  item: string;
  /** Who pinned it. */
  by: string;
  at: number;
}

/** A reading the whole party agreed on, right or wrong. */
export interface Settled {
  question: string;
  reading: string;
  by: string[];
  at: number;
}

export interface Board {
  pins: Pin[];
  settled: Settled[];
}

/** One diver's mark on a reading, waiting for the rest of the party. Marks are not saved. */
export interface Mark {
  question: string;
  reading: string;
  /** The diver's id in the synced state. */
  diver: string;
}

/** The board as the server sends it on joining and after every change. */
export interface BoardMessage {
  board: Board;
  marks: Mark[];
  error?: string;
}

export const newBoard = (): Board => ({ pins: [], settled: [] });

/** A board read from a save. A save from before the board, or one with a damaged board, gives an empty one. */
export const parseBoard = (raw: unknown): Board => {
  const r = raw as Partial<Board> | null | undefined;
  const pins = Array.isArray(r?.pins) ? r.pins : [];
  const settled = Array.isArray(r?.settled) ? r.settled : [];
  return {
    pins: pins.filter(
      (p) =>
        p &&
        typeof p.item === "string" &&
        typeof p.by === "string" &&
        Number.isFinite(p.at)
    ),
    settled: settled.filter(
      (s) =>
        s &&
        typeof s.question === "string" &&
        typeof s.reading === "string" &&
        Array.isArray(s.by) &&
        Number.isFinite(s.at)
    ),
  };
};

export const question = (id: string) => QUESTIONS.find((q) => q.id === id);

/** Whether a clue has anything to say about a question. */
export const bearsOn = (item: string, q: Question) =>
  [...q.needs, ...(q.also ?? [])].some((k) => k === item);

export const isPinned = (board: Board, item: string) =>
  board.pins.some((p) => p.item === item);

/** The logged clues not pinned yet, one of each, in the order they were logged. */
export const looseClues = (log: StationLog) =>
  [...new Set(log.finds.map((f) => f.item))].filter(
    (item) =>
      !isPinned(log.board, item) && QUESTIONS.some((q) => bearsOn(item, q))
  );

/** How many clues a question needs before its readings open. */
export const missing = (board: Board, q: Question) =>
  q.needs.filter((k) => !isPinned(board, k)).length;

/** The settled reading the clues bear out, once the party has it. */
export const answer = (board: Board, q: Question) =>
  board.settled.find(
    (s) =>
      s.question === q.id &&
      q.readings.some((r) => r.id === s.reading && !r.against)
  );

/** Whether the party has already settled on this reading and seen it ruled out. */
export const isStruck = (board: Board, q: Question, r: Reading) =>
  !!r.against &&
  board.settled.some((s) => s.question === q.id && s.reading === r.id);

/** Whether divers can mark this reading now. */
export const canMark = (board: Board, q: Question, reading: string) =>
  missing(board, q) === 0 &&
  !answer(board, q) &&
  q.readings.some((r) => r.id === reading && !isStruck(board, q, r));

/** Whether every question that has readings is answered. */
export const pageDone = (board: Board) =>
  QUESTIONS.every((q) => !q.readings.length || !!answer(board, q));
