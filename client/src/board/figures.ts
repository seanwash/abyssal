/**
 * The case board's engraved figures, one per question, as inline SVG so they add no images to the
 * download. A figure draws only the clues pinned so far, and leaves the line that joins them up
 * until the party has settled the question.
 */

const text = (x: number, y: number, s: string, cls = "") =>
  `<text x="${x}" y="${y}" class="${cls}">${s}</text>`;

const line = (d: string, cls = "") => `<path d="${d}" class="${cls}"/>`;

/** A dashed ring with a question mark, where a clue is still to be pinned. */
const unknown = (x: number, y: number, r: number) =>
  `<circle cx="${x}" cy="${y}" r="${r}" class="faint dash"/>${text(x, y + 5, "?", "faint-text")}`;

type Figure = (has: (item: string) => boolean, done: boolean) => string;

const FLOOR = 100;
const level = (nitrate: number) => FLOOR - nitrate * 2.1;

const SAMPLES = [
  { item: "nitrate-barren", x: 42, value: 4, label: "barren" },
  { item: "nitrate-anchovy-1", x: 112, value: 12, label: "1st drift" },
  { item: "nitrate-anchovy-2", x: 170, value: 21, label: "2nd drift" },
  { item: "nitrate-anchovy-3", x: 228, value: 34, label: "3rd drift" },
];

/** Each sample's nitrate as a stem along the way from the barren out to Moss Landing. */
const nitrate: Figure = (has, done) => {
  const stems = SAMPLES.map(({ item, x, value, label }) => {
    const name = text(x, FLOOR + 15, label);
    if (!has(item)) {
      return unknown(x, FLOOR - 14, 9) + name;
    }
    const y = level(value);
    const stem = line(
      `M${x - 3} ${FLOOR}V${y}M${x} ${FLOOR}V${y}M${x + 3} ${FLOOR}V${y}`,
      "fine"
    );
    return `${stem}<circle cx="${x}" cy="${y}" r="5" class="bead"/>${text(x, y - 9, String(value), "value")}${name}`;
  }).join("");
  const rise = done
    ? line(
        `M112 ${level(12)}Q150 ${level(17)} 170 ${level(21)}T228 ${level(34)}Q262 ${level(42)} 288 8`,
        "ink draw"
      ) + line("M280 4L289 8L281 14", "ink late")
    : "";
  return `${line(`M10 ${FLOOR}H320`)}${text(10, 14, "µmol/L", "start")}${stems}${text(294, FLOOR - 6, "Moss")}${text(294, FLOOR + 15, "Landing &rarr;")}${rise}`;
};

const ring = (x: number) =>
  `<circle cx="${x}" cy="56" r="42"/><circle cx="${x}" cy="56" r="39" class="fine"/>`;

/** Three cells of a Pseudo-nitzschia chain, overlapping at their tips. */
const DIATOMS = [-1, 0, 1]
  .map(
    (i) =>
      `<g transform="translate(${55 + i * 15} ${56 - i * 8.7}) rotate(-30) scale(0.82)">${line("M-21 0Q0 -7 21 0Q0 7 -21 0Z", "toxin")}${line("M-12 -2.6V2.6M-8 -3V3M-4 -3.4V3.4M0 -3.5V3.5M4 -3.4V3.4M8 -3V3M12 -2.6V2.6", "fine")}</g>`
  )
  .join("");

const ANCHOVY = [
  [158, 42],
  [172, 57],
  [160, 72],
]
  .map(
    ([x, y]) =>
      `<g transform="translate(${x} ${y})">${line("M-20 0Q-8 -7 10 -1L18 -6L16 0L18 6L10 1Q-8 6 -20 0Z", "wash")}${line("M-13 -1.5Q-11 1 -13 2.5M-9 0H9", "fine")}<circle cx="-15.500" cy="-1" r="1"/></g>`
  )
  .join("");

/** A sea lion hauled out, head thrown back. */
const SEA_LION = `<g transform="translate(275 56) scale(0.86) translate(-275 -60)">${line("M247 82Q252 70 262 64Q268 58 269 46Q269 36 276 31Q283 27 287 31L295 32Q297 35 292 37Q286 39 285 44Q286 56 293 64Q299 72 298 82L308 86Q302 90 292 87L288 80Q280 87 264 86Q256 90 244 90Q242 86 247 82Z", "wash")}${line("M288 80Q283 74 284 66M264 86Q272 84 276 78M273 46Q276 52 275 58M270 52Q272 58 270 64", "fine")}<circle cx="283" cy="33.500" r="1.200"/>${line("M291 35L297 39M290 36L295 42", "fine")}</g>`;

/** The bloom, the anchovies and the sea lion as three roundels, joined into a food chain at the end. */
const sickness: Figure = (has, done) =>
  [
    has("bloom-sample") ? ring(55) + DIATOMS : unknown(55, 56, 42),
    text(55, 114, "the bloom"),
    done
      ? `<g class="late">${ring(165)}${ANCHOVY}${text(165, 114, "the anchovies")}</g>${line("M99 56H118M112 51L119 56L112 61", "ink draw")}${line("M209 56H228M222 51L229 56L222 61", "ink draw")}`
      : "",
    has("sealion-swab") ? ring(275) + SEA_LION : unknown(275, 56, 42),
    text(275, 114, "the sea lion"),
  ].join("");

/** A point on the ammonite's coil, `turn` whole turns out from its heart. */
const coil = (turn: number, scale = 1) => {
  const r = 2.4 * 2.15 ** turn * scale;
  const a = turn * Math.PI * 2;
  return `${(248 + Math.cos(a) * r).toFixed(1)} ${(42 + Math.sin(a) * r).toFixed(1)}`;
};

const steps = (n: number, at: (i: number) => string) =>
  Array.from({ length: n }, (_, i) => at(i)).join("");

/** The coil out from its heart, the ribs across its last turn and a half, and its open mouth. */
const AMMONITE =
  line(
    `M${coil(0)}${steps(84, (i) => `L${coil((i + 1) / 28)}`)}L${coil(2)}`,
    "wash"
  ) +
  line(
    steps(34, (i) => {
      const turn = 1.5 + i / 22.6;
      return `M${coil(turn, 0.56)}L${coil(turn, 0.97)}`;
    }),
    "fine"
  );

/** Years run right to left along the rule: `ma` million years ago. */
const ago = (ma: number) => 20 + ma * 2.6;

/** The bay's fossil beds and the ammonites' time on one rule of years. */
const ammonite: Figure = (has, done) => {
  const y = 84;
  const beds = `<rect x="${ago(3)}" y="${y - 10}" width="${ago(17) - ago(3)}" height="10" class="wash"/>${text(ago(3), y - 32, "the bay's", "start")}${text(ago(3), y - 17, "fossil beds", "start")}`;
  const ticks = [0, 25, 50, 75, 100]
    .map(
      (ma) =>
        line(`M${ago(ma)} ${y}v5`) + text(ago(ma), y + 18, String(ma || "now"))
    )
    .join("");
  const theirs = has("ammonite")
    ? `<rect x="${ago(66)}" y="${y - 10}" width="${320 - ago(66)}" height="10" class="gold"/>${AMMONITE}`
    : unknown(248, 42, 20);
  const hauled = done
    ? line(`M208 40Q150 6 ${ago(24)} 34`, "ink draw") +
      line(
        `M${ago(24) + 9} 24L${ago(24) - 1} 35L${ago(24) + 13} 36`,
        "ink late"
      ) +
      text(152, 44, "hauled in", "late")
    : "";
  return `${line(`M10 ${y}H320`)}${ticks}${text(320, y + 32, "million years ago", "end")}${beds}${theirs}${hauled}`;
};

/** Each question's figure by the question's id; a question without one shows only its clues. */
const FIGURES: Record<string, Figure> = { nitrate, sickness, ammonite };

export const figure = (
  id: string,
  has: (item: string) => boolean,
  done: boolean
) => {
  const draw = FIGURES[id];
  return draw
    ? `<svg class="board-fig" viewBox="0 0 330 120" aria-hidden="true">${draw(has, done)}</svg>`
    : "";
};
