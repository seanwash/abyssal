import { isSlot, isStat, sumBuild, TIERS } from "./gear";
import type { Line, Piece } from "./gear";

/**
 * The party's gear locker: every piece logged at the field station, shared by both divers, and
 * who wears what. It is the `gear` part of the station log, so it is saved with the finds, and
 * nothing here ever changes the finds themselves.
 */
export interface Locker {
  pieces: Piece[];
  /** Each piece being worn, by the name of the diver who wears it. */
  worn: { by: string; piece: string }[];
}

export const newLocker = (): Locker => ({ pieces: [], worn: [] });

/** Who wears a piece, or undefined while it hangs in the locker. */
export const wearer = (l: Locker, piece: string) =>
  l.worn.find((w) => w.piece === piece)?.by;

/** The pieces diver `by` wears. */
export const wornBy = (l: Locker, by: string) =>
  l.pieces.filter((p) => wearer(l, p.id) === by);

/**
 * Diver `by` puts the piece on, in place of what it wears in that slot, or takes it off when it
 * already wears it. Returns why not, when it can't.
 */
export const wear = (l: Locker, by: string, id: string) => {
  const piece = l.pieces.find((p) => p.id === id);
  if (!piece) {
    return "That piece isn’t in the locker.";
  }
  const on = wearer(l, id);
  if (on !== undefined && on !== by) {
    return `${on} is wearing it.`;
  }
  const slot = new Set(
    wornBy(l, by)
      .filter((p) => p.slot === piece.slot)
      .map((p) => p.id)
  );
  l.worn = l.worn.filter((w) => !slot.has(w.piece));
  if (on === undefined) {
    l.worn.push({ by, piece: id });
  }
  return "";
};

/** Gives a piece away for good. Returns why not, when it can't. */
export const giveAway = (l: Locker, id: string) => {
  const on = wearer(l, id);
  if (on !== undefined) {
    return `${on} is wearing it.`;
  }
  l.pieces = l.pieces.filter((p) => p.id !== id);
  return "";
};

/** What diver `by` wears and the party's logged `finds` add up to. */
export const buildFor = (l: Locker, by: string, finds: { item: string }[]) =>
  sumBuild(wornBy(l, by), new Set(finds.map((f) => f.item)));

const parseLines = (raw: unknown): Line[] =>
  Array.isArray(raw)
    ? raw.filter(
        (x): x is Line =>
          Array.isArray(x) && isStat(x[0]) && Number.isFinite(x[1])
      )
    : [];

const isPiece = (p: Piece | null) =>
  !!p &&
  typeof p.id === "string" &&
  isSlot(p.slot) &&
  TIERS.includes(p.tier) &&
  typeof p.name === "string" &&
  typeof p.make === "string";

/** The locker from a save. A save from before gear has none and gets an empty one; broken entries are dropped. */
export const parseLocker = (raw: unknown): Locker => {
  const r = raw as Partial<Locker> | undefined;
  const l = newLocker();
  if (!r || !Array.isArray(r.pieces)) {
    return l;
  }
  l.pieces = r.pieces.filter(isPiece).map((p) => ({
    ...p,
    lines: parseLines(p.lines),
    named: typeof p.named === "string" ? p.named : undefined,
  }));
  for (const w of Array.isArray(r.worn) ? r.worn : []) {
    // Wearing each piece again keeps one per slot and one diver per piece, whatever the file says.
    if (
      w &&
      typeof w.by === "string" &&
      wearer(l, String(w.piece)) === undefined
    ) {
      wear(l, w.by, String(w.piece));
    }
  }
  return l;
};
