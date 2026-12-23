import {
  buildLines,
  FAMILIES,
  familyCount,
  lineText,
  NAMED,
  SLOT_ORDER,
  SLOTS,
  STATS,
  sumBuild,
  TIERS,
} from "../../../shared/gear/gear";
import type { Piece, StatKey } from "../../../shared/gear/gear";
import { wearer, wornBy } from "../../../shared/gear/locker";
import type { Locker } from "../../../shared/gear/locker";
import type { LockerMessage, StationLog } from "../../../shared/station";
import { bold, KEYS, presses } from "../keys";
import { gearKind } from "../loot/view";
import type { DiverSnapshot } from "../net";
import { sound } from "../sound";

import css from "./gear.css?inline";

const escape = (s: string) =>
  s.replaceAll(/[&<>"']/gu, (c) => `&#${c.codePointAt(0)};`);

/** The element in `root` matching `sel`, which the locker's own markup always has. */
const part = (root: ParentNode, sel: string) => {
  const e = root.querySelector<HTMLElement>(sel);
  if (!e) {
    throw new Error(`The gear locker is missing ${sel}`);
  }
  return e;
};

/** The locker's pieces in the order it shows them: by slot, finest first, newest first. */
const inOrder = (l: Locker) =>
  l.pieces
    .map((p, i) => ({ p, i }))
    .toSorted(
      (a, b) =>
        SLOT_ORDER.indexOf(a.p.slot) - SLOT_ORDER.indexOf(b.p.slot) ||
        TIERS.indexOf(b.p.tier) - TIERS.indexOf(a.p.tier) ||
        b.i - a.i
    )
    .map(({ p }) => p);

/** A piece as its card in the detail column: its name, stats, power and what it is named for. */
const card = (p: Piece, head: string) => {
  const n = p.named ? NAMED[p.named] : undefined;
  const lines = p.lines.map((l) => `<li>${lineText(l)}</li>`).join("");
  return `<div class="gear-card tier-${p.tier}">
    <div class="fresh-head">${head}</div>
    <div class="gear-name">${escape(p.name)}</div>
    <div class="gear-kind">${gearKind(p)}${p.make === p.name ? "" : ` &middot; ${escape(p.make)}`}</div>
    <ul>${lines}</ul>
    ${n ? `<p class="gear-power">${n.power}</p><p class="gear-note">${n.note}</p>` : ""}
  </div>`;
};

/** What changes for the diver on swapping `from` for `to`: each stat's difference, gains first. */
const swapLines = (from: Piece | undefined, to: Piece | undefined) => {
  const none = new Set<string>();
  const a = sumBuild(from ? [from] : [], none).stats;
  const b = sumBuild(to ? [to] : [], none).stats;
  const change = Object.fromEntries(
    Object.keys(STATS).map((k) => [k, b[k as StatKey] - a[k as StatKey]])
  ) as Record<StatKey, number>;
  return buildLines(change)
    .toSorted((x, y) => Number(y[1] > 0) - Number(x[1] > 0))
    .map(
      ([k, v]) =>
        `<li class="${v > 0 ? "up" : "down"}">${v > 0 ? "&#9650;" : "&#9660;"} ${lineText([k, v])}</li>`
    )
    .join("");
};

/**
 * The gear locker, a page over the field station: every piece the party has logged, what your
 * diver wears, and what swapping to the chosen piece would change. The swim keys choose, the
 * action key wears or takes off, and while it is open it takes those keys from the station.
 */
export class GearScreen {
  private root = document.createElement("div");
  private list: HTMLElement;
  private detail: HTMLElement;
  private foot: HTMLElement;
  private log: StationLog | null = null;
  private me: DiverSnapshot | undefined;
  private chosen = "";
  /** The piece the give-away key was pressed on once; a second press gives it away. */
  private giving = "";
  private error = "";
  /** Pieces logged since this tab last closed the locker. */
  private fresh = new Set<string>();
  private readonly onWear: (piece: string) => void;
  private readonly onGive: (piece: string) => void;

  constructor(
    onWear: (piece: string) => void,
    onGive: (piece: string) => void
  ) {
    this.onWear = onWear;
    this.onGive = onGive;
    document.head.append(
      Object.assign(document.createElement("style"), { textContent: css })
    );
    this.root.className = "gear";
    this.root.setAttribute("role", "dialog");
    this.root.setAttribute("aria-label", "Gear locker");
    this.root.innerHTML = `
      <div class="gear-plate">
        <div class="plate-kicker">Plate IV</div>
        <div class="station-title">Gear Locker</div>
        <div class="plate-sub">Everything the two of you brought up. One diver wears a piece at a time.</div>
        <div class="plate-rule" aria-hidden="true"></div>
        <div class="gear-body"><div class="gear-list"></div><div class="gear-detail"></div></div>
        <div class="gear-foot"></div>
      </div>`;
    this.list = part(this.root, ".gear-list");
    this.detail = part(this.root, ".gear-detail");
    this.foot = part(this.root, ".gear-foot");
    this.root.addEventListener("click", (e) => this.onClick(e));
    // The menu and any other open page keep their keys to themselves, so this never opens under them.
    addEventListener("keydown", (e) => {
      if (
        presses(e, KEYS.gear) &&
        !e.repeat &&
        !e.metaKey &&
        !e.ctrlKey &&
        !(e.target instanceof HTMLInputElement)
      ) {
        this.toggle(!!this.me?.aboard);
      }
    });
    // Capturing on window, and made before the menu, so an open locker takes every key but mute and numbers first.
    addEventListener("keydown", (e) => this.onKey(e), { capture: true });
    document.body.append(this.root);
  }

  get open() {
    return this.root.classList.contains("show");
  }

  toggle(open = !this.open) {
    if (open === this.open || (open && !this.log)) {
      return;
    }
    this.root.classList.toggle("show", open);
    this.giving = "";
    this.error = "";
    if (open) {
      this.render();
    } else {
      this.fresh.clear();
    }
  }

  /** The station's log arrived, with the gear just logged if a diver climbed out. */
  news(log: StationLog, gear: Piece[] = []) {
    this.log = log;
    for (const p of gear) {
      this.fresh.add(p.id);
    }
    const [best] = gear.toSorted(
      (a, b) => TIERS.indexOf(b.tier) - TIERS.indexOf(a.tier)
    );
    this.chosen = best?.id ?? this.chosen;
    this.render();
  }

  /** The locker changed, or the server refused this diver's change. */
  changed(m: LockerMessage) {
    if (this.log) {
      this.log.gear = m.gear;
    }
    this.error = m.error ?? "";
    this.giving = "";
    this.render();
  }

  /** The station's row about gear: what your diver wears in each slot, and the way into the locker. */
  summary() {
    const worn = this.worn();
    const slots = SLOT_ORDER.map((s) => {
      const p = worn.find((x) => x.slot === s);
      return `<span class="gear-worn ${p ? `tier-${p.tier}` : "none"}"><small>${SLOTS[s].name}</small>${p ? escape(p.name) : "Plain issue"}</span>`;
    }).join("");
    const n = this.fresh.size;
    return `<div class="fresh-head">Your gear</div><button type="button" tabindex="-1" class="gear-open">${slots}<span class="gear-go">${n ? `<em>${n} new</em> ` : ""}Locker ${bold(KEYS.gear.name)}</span></button>`;
  }

  update(me: DiverSnapshot) {
    const renamed = this.me?.name !== me.name;
    this.me = me;
    if (!me.aboard) {
      this.toggle(false);
    } else if (renamed) {
      this.render();
    }
  }

  private worn() {
    return this.log && this.me ? wornBy(this.log.gear, this.me.name) : [];
  }

  private onClick(e: MouseEvent) {
    const at = e.target as HTMLElement;
    const piece = at.closest<HTMLElement>("[data-piece]");
    const act = at.closest<HTMLElement>("[data-do]")?.dataset.do;
    if (piece) {
      this.choose(piece.dataset.piece ?? "");
    } else if (act === "wear") {
      this.wear();
    } else if (act === "give") {
      this.give();
    } else if (act === "close" || at === this.root) {
      this.toggle(false);
    }
  }

  private onKey(e: KeyboardEvent) {
    if (!this.me?.aboard) {
      return;
    }
    if (!this.open || presses(e, KEYS.mute) || presses(e, KEYS.numbers)) {
      return;
    }
    const steps = [
      [KEYS.left, -1],
      [KEYS.right, 1],
      [KEYS.forward, -this.columns()],
      [KEYS.back, this.columns()],
    ] as const;
    const step = steps.find(([key]) => presses(e, key));
    if (step) {
      this.step(step[1]);
    } else if (presses(e, KEYS.act)) {
      if (!e.repeat) {
        this.wear();
      }
    } else if (presses(e, KEYS.give)) {
      if (!e.repeat) {
        this.give();
      }
    } else if (presses(e, KEYS.gear) || presses(e, KEYS.menu)) {
      this.toggle(false);
    } else {
      // The browser still gets keys such as reload; the game doesn't.
      e.stopImmediatePropagation();
      return;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
  }

  /** How many pieces the list shows side by side. */
  private columns() {
    return getComputedStyle(this.list).gridTemplateColumns.split(" ").length;
  }

  private step(by: number) {
    const all = this.log ? inOrder(this.log.gear) : [];
    const i = all.findIndex((p) => p.id === this.chosen);
    const next = all[Math.min(all.length - 1, Math.max(0, i + by))];
    if (next) {
      this.choose(next.id);
    }
  }

  private choose(id: string) {
    this.chosen = id;
    this.giving = "";
    this.error = "";
    this.render();
    this.list.querySelector(".chosen")?.scrollIntoView({ block: "nearest" });
  }

  private wear() {
    if (this.chosen) {
      this.onWear(this.chosen);
      sound.bagged(0.7);
    }
  }

  private give() {
    if (!this.chosen || (this.log && wearer(this.log.gear, this.chosen))) {
      return;
    }
    if (this.giving === this.chosen) {
      this.onGive(this.chosen);
    } else {
      this.giving = this.chosen;
      this.render();
    }
  }

  private render() {
    if (!this.open || !this.log) {
      return;
    }
    const { gear } = this.log;
    const all = inOrder(gear);
    if (!all.some((p) => p.id === this.chosen)) {
      this.chosen = all[0]?.id ?? "";
    }
    this.list.innerHTML = all.length
      ? all.map((p) => this.tile(p, wearer(gear, p.id))).join("")
      : '<p class="fresh-empty">Nothing here yet. Lost gear lies on the reef in a shaft of coloured light, and comes loose beside the animals you calm.</p>';
    this.renderDetail(all.find((p) => p.id === this.chosen));
  }

  private tile(p: Piece, on: string | undefined) {
    const cls = [
      "gear-tile",
      `tier-${p.tier}`,
      p.id === this.chosen ? "chosen" : "",
    ].join(" ");
    const who = on === this.me?.name ? "Wearing" : escape(on ?? "");
    const tag = who || (this.fresh.has(p.id) ? "New" : "");
    return `<button type="button" tabindex="-1" class="${cls}" data-piece="${p.id}"><small>${SLOTS[p.slot].name}</small><span>${escape(p.name)}</span><em>${tag}</em></button>`;
  }

  private renderDetail(p: Piece | undefined) {
    const worn = p && this.worn().find((x) => x.slot === p.slot);
    const wearing = !!p && worn?.id === p.id;
    let html = "";
    if (p) {
      html += card(p, wearing ? "You are wearing" : "In the locker");
      html += `<div class="fresh-head">${wearing ? "Taking it off" : `In place of ${worn ? escape(worn.name) : "plain issue"}`}</div><ul class="gear-swap">${swapLines(worn, wearing ? undefined : p)}</ul>`;
      if (!wearing && worn?.named) {
        html += `<p class="gear-lost">You would lose: ${NAMED[worn.named]?.power ?? ""}</p>`;
      }
    }
    this.detail.innerHTML = html + this.families();
    this.renderFoot(p, wearing);
  }

  private renderFoot(p: Piece | undefined, wearing: boolean) {
    const free = p && this.log && !wearer(this.log.gear, p.id);
    const give =
      p && this.giving === p.id
        ? `Press ${bold(KEYS.give.name)} again: gone for good`
        : `Give away ${bold(KEYS.give.name)}`;
    this.foot.innerHTML = `<span class="gear-error">${escape(this.error)}</span>${
      free ? `<button type="button" data-do="give">${give}</button>` : ""
    }${
      p
        ? `<button type="button" class="main" data-do="wear">${wearing ? "Take off" : "Wear"} ${bold(KEYS.act.name)}</button>`
        : ""
    }<button type="button" data-do="close">Back ${bold(KEYS.gear.name)}</button>`;
  }

  /** The Atlas families: how much of each the party has logged, and the boon it gives both divers. */
  private families() {
    const logged = new Set(this.log?.finds.map((f) => f.item));
    const rows = FAMILIES.map((f) => {
      const n = familyCount(f, logged);
      return `<li class="${n === f.items.length ? "full" : ""}"><span>${f.name}</span> <small>${n} of ${f.items.length}</small><em>${lineText(f.boon)}</em></li>`;
    }).join("");
    return `<div class="gear-families"><div class="fresh-head">Atlas families, for both divers</div><ul>${rows}</ul></div>`;
  }
}
