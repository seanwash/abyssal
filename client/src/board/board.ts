import {
  answer,
  bearsOn,
  isPinned,
  isStruck,
  looseClues,
  missing,
  pageDone,
  question,
  QUESTIONS,
} from "../../../shared/board";
import type { BoardMessage, Mark, Question } from "../../../shared/board";
import { SUITS } from "../../../shared/constants";
import { ITEMS } from "../../../shared/loot/items";
import { BOT_ID } from "../../../shared/protocol";
import type { StationLog } from "../../../shared/station";
import { releaseKeys } from "../input";
import { bold, KEYS, presses } from "../keys";
import type { DiverSnapshot } from "../net";
import { sound } from "../sound";
import { figure } from "./figures";

import css from "./board.css?inline";

const escape = (s: string) =>
  s.replaceAll(/[&<>"']/gu, (c) => `&#${c.codePointAt(0)};`);

const suitColor = (suit: number) =>
  `#${(SUITS[suit]?.color ?? 0).toString(16).padStart(6, "0")}`;

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/** A clue as a paper slip that shows its field note while it is pointed at. */
const slip = (item: string, cls: string, attrs = "") => {
  const it = ITEMS[item];
  return `<button type="button" class="board-slip ${cls} cat-${it?.category ?? "sample"}" data-k="${item}" data-note="${item}" ${attrs}><i>${escape(it?.latin ?? item)}</i><span>${escape(it?.common ?? "")}</span></button>`;
};

const HINT = "Pick up a clue, then pin it to the question it bears on.";
const EMPTY =
  "Nothing loose. Samples and evidence you log at the station wait here to be pinned.";
const DONE =
  "Something out toward Moss Landing may be feeding the bloom, and someone is dumping rock in the bay. The next page asks who.";

/** What the board asks the server for. */
export interface BoardActions {
  pin: (item: string, question: string) => void;
  mark: (question: string, reading: string) => void;
}

/**
 * The case board, a pinned atlas page over the station's screen. Divers pick up loose clues and pin
 * them to questions, then mark the reading they believe; the rules are in `shared/board.ts` and the
 * server keeps the board. Its card on the station's plate, or the board key, opens it. While it is
 * open it takes the key presses, so the action key picks what is focused instead of diving.
 */
export class CaseBoard {
  /** The card on the station's plate that opens the board and says what waits there. */
  readonly card = document.createElement("button");
  private root = document.createElement("div");
  private tray: HTMLElement;
  private note: HTMLElement;
  private page: HTMLElement;
  private log: StationLog | null = null;
  private marks: Mark[] = [];
  private divers: DiverSnapshot[] = [];
  /** Who is here and where, as last drawn: the marks' names and what they wait for depend on it. */
  private party = "";
  /** The clue picked up to be pinned. */
  private held = "";
  /** Questions and clues that changed since the board was last looked at, which ink themselves in. */
  private inked = new Set<string>();
  private actions: BoardActions;

  constructor(actions: BoardActions) {
    this.actions = actions;
    document.head.append(
      Object.assign(document.createElement("style"), { textContent: css })
    );
    this.card.type = "button";
    this.card.className = "board-card";
    this.card.addEventListener("click", () => this.toggle(true));
    this.root.className = "board";
    this.root.setAttribute("role", "dialog");
    this.root.setAttribute("aria-label", "Case board");
    this.root.innerHTML = `
      <div class="board-plate">
        <div class="board-head">
          <div>
            <div class="plate-kicker">Plate III &middot; The case, page one</div>
            <div class="board-title">What is wrong with the bay?</div>
          </div>
          <button type="button" class="board-close" data-k="close">Back to the station ${bold(KEYS.board.name)}</button>
        </div>
        <div class="plate-rule" aria-hidden="true"></div>
        <div class="board-tray"></div>
        <div class="board-note" aria-live="polite"></div>
        <div class="board-page"></div>
      </div>`;
    this.tray = this.root.querySelector(".board-tray") as HTMLElement;
    this.note = this.root.querySelector(".board-note") as HTMLElement;
    this.page = this.root.querySelector(".board-page") as HTMLElement;
    this.root.addEventListener("click", (e) => this.click(e));
    this.listenPointer();
    this.listenKeys();
    document.body.append(this.root);
  }

  get open() {
    return this.root.classList.contains("show");
  }

  /** The party's log changed: a diver joined it or logged finds. */
  news(log: StationLog) {
    this.log = log;
    this.render();
  }

  /** The board changed: a clue was pinned, or a reading marked or settled. */
  changed(m: BoardMessage) {
    if (!this.log) {
      return;
    }
    const before = this.log.board;
    const pins = m.board.pins.filter((p) => !isPinned(before, p.item));
    const settled = m.board.settled.slice(before.settled.length);
    this.log.board = m.board;
    const had = this.marks;
    this.marks = m.marks;
    if (isPinned(m.board, this.held)) {
      this.putBack();
    }
    for (const p of pins) {
      this.inked.add(p.item);
    }
    for (const s of settled) {
      this.inked.add(s.question);
    }
    if (this.open) {
      this.play(pins.length, settled, had.length < m.marks.length);
    }
    this.render();
    this.say(m.error ?? "");
  }

  private play(
    pins: number,
    settled: BoardMessage["board"]["settled"],
    marked: boolean
  ) {
    const board = this.log?.board;
    if (settled.length && board) {
      const right = settled.some((s) => {
        const q = question(s.question);
        return !!q && answer(board, q) === s;
      });
      if (right) {
        sound.calmed();
      } else {
        sound.returned();
      }
    } else if (pins || marked) {
      sound.logged(pins > 0);
    }
  }

  /** Takes the divers each frame, and closes the board once yours is back in the water. */
  update(divers: DiverSnapshot[]) {
    this.divers = divers;
    if (this.open && !this.me?.aboard) {
      this.toggle(false);
    }
    const party = divers
      .map((d) => `${d.id} ${d.name} ${d.suit} ${d.aboard}`)
      .join("|");
    if (party !== this.party) {
      this.party = party;
      this.render();
    }
  }

  private get me() {
    return this.divers.find((d) => d.local);
  }

  /** The other person in the party. The bot has no opinion on the case. */
  private get partner() {
    return this.divers.find((d) => !d.local && d.id !== BOT_ID);
  }

  private toggle(open: boolean) {
    if (open && !(this.me?.aboard && this.log)) {
      return;
    }
    this.root.classList.toggle("show", open);
    this.hold("");
    this.say("");
    if (open) {
      releaseKeys();
      this.render();
      this.focusNext();
      return;
    }
    this.inked.clear();
    // Space acts in the dive, so a button left focused would be pressed by it.
    (document.activeElement as HTMLElement | null)?.blur();
    this.render();
  }

  private listenPointer() {
    const point = (e: Event) => {
      const key = (e.target as Element).closest<HTMLElement>("[data-note]");
      if (key && !this.held) {
        this.say(ITEMS[key.dataset.note ?? ""]?.note ?? "");
      }
    };
    this.root.addEventListener("pointerover", point);
    this.root.addEventListener("focusin", point);
    // A slip can be dragged onto its question as well as picked up and put down.
    this.root.addEventListener("dragstart", (e) => {
      const from = (e.target as Element).closest<HTMLElement>(".loose");
      if (from) {
        e.dataTransfer?.setData("text/plain", from.dataset.k ?? "");
        this.hold(from.dataset.k ?? "");
      }
    });
    this.root.addEventListener("dragover", (e) => {
      if ((e.target as Element).closest(".board-drop")) {
        e.preventDefault();
      }
    });
    this.root.addEventListener("drop", (e) => {
      const to = (e.target as Element).closest<HTMLElement>(".board-drop");
      if (to) {
        e.preventDefault();
        this.put(to.dataset.pin ?? "");
      }
    });
    this.root.addEventListener("dragend", () => this.hold(""));
  }

  private listenKeys() {
    addEventListener("keydown", (e) => {
      // The menu keeps its key presses to itself, so this never opens the board under it.
      if (
        presses(e, KEYS.board) &&
        !e.repeat &&
        !e.metaKey &&
        !e.ctrlKey &&
        !(e.target instanceof HTMLInputElement)
      ) {
        this.toggle(true);
      }
    });
    // Capturing on window runs before the station's, the chart's and the dive's own listeners. The
    // board is built before the menu, so it also hears the menu key first, and closes on it.
    addEventListener(
      "keydown",
      (e) => {
        if (!this.open || presses(e, KEYS.mute) || presses(e, KEYS.numbers)) {
          return;
        }
        e.stopImmediatePropagation();
        this.key(e);
      },
      { capture: true }
    );
    // Some browsers press a focused button when Space comes up, on top of the press on its way down.
    addEventListener(
      "keyup",
      (e) => {
        if (this.open && presses(e, KEYS.act)) {
          e.preventDefault();
        }
      },
      { capture: true }
    );
  }

  private key(e: KeyboardEvent) {
    const go = (x: number, y: number) => {
      e.preventDefault();
      this.move(x, y);
    };
    if (presses(e, KEYS.act)) {
      e.preventDefault();
      const at = document.activeElement;
      if (!e.repeat && at instanceof HTMLElement && this.root.contains(at)) {
        at.click();
      }
    } else if (presses(e, KEYS.menu) || presses(e, KEYS.board)) {
      if (e.repeat || e.metaKey || e.ctrlKey) {
        return;
      }
      if (this.held) {
        this.putBack();
      } else {
        this.toggle(false);
      }
    } else if (presses(e, KEYS.left)) {
      go(-1, 0);
    } else if (presses(e, KEYS.right)) {
      go(1, 0);
    } else if (presses(e, KEYS.forward)) {
      go(0, -1);
    } else if (presses(e, KEYS.back)) {
      go(0, 1);
    } else if (presses(e, KEYS.nextRow)) {
      e.preventDefault();
      const all = this.buttons();
      const i = all.indexOf(document.activeElement as HTMLButtonElement);
      all.at((i + (e.shiftKey ? -1 : 1)) % all.length)?.focus();
    }
  }

  /** The buttons that can be picked now: while a clue is held, only the questions. */
  private buttons() {
    return [
      ...this.root.querySelectorAll<HTMLButtonElement>(
        this.held ? ".board-drop" : "button:not(.board-drop, :disabled)"
      ),
    ];
  }

  /** Moves the focus to the nearest button in a direction. */
  private move(dx: number, dy: number) {
    const from = document.activeElement;
    if (!from || !this.root.contains(from)) {
      this.focusNext();
      return;
    }
    const a = from.getBoundingClientRect();
    let best: HTMLButtonElement | undefined;
    let least = Infinity;
    for (const b of this.buttons()) {
      const r = b.getBoundingClientRect();
      // The gap between facing edges, and how far the two miss each other sideways.
      const along = dx
        ? dx * (r.left + r.right - a.left - a.right)
        : dy * (r.top + r.bottom - a.top - a.bottom);
      const aside = dx
        ? Math.max(0, r.top - a.bottom, a.top - r.bottom)
        : Math.max(0, r.left - a.right, a.left - r.right);
      // One that lines up always beats one off to the side.
      const cost = along / 2 + (aside ? 1e4 + aside * 4 : 0);
      if (b !== from && along > 4 && cost < least) {
        least = cost;
        best = b;
      }
    }
    best?.focus();
  }

  /** Focuses what there is to do next: a loose clue, then an open reading, then the way back. */
  private focusNext() {
    const next =
      this.root.querySelector<HTMLElement>(".loose") ??
      this.root.querySelector<HTMLElement>(".board-reading:not(:disabled)") ??
      this.root.querySelector<HTMLElement>(".board-close");
    next?.focus();
  }

  private click(e: Event) {
    const b = (e.target as Element).closest("button");
    if (!b) {
      if (this.held) {
        this.putBack();
      } else if (e.target === this.root) {
        this.toggle(false);
      }
      return;
    }
    const { k = "", pin, reading, q = "" } = b.dataset;
    if (k === "close") {
      this.toggle(false);
    } else if (pin) {
      this.put(pin);
    } else if (reading) {
      this.actions.mark(q, reading);
    } else if (b.classList.contains("loose")) {
      if (this.held === k) {
        this.putBack();
        return;
      }
      this.hold(k);
      this.say(ITEMS[k]?.note ?? "");
      this.root.querySelector<HTMLElement>(".board-drop")?.focus();
    }
  }

  /** Picks a clue up, or puts it down with "". Only classes change, since redrawing a slip would end its drag. */
  private hold(item: string) {
    this.held = item;
    this.root.classList.toggle("holding", !!item);
    for (const s of this.tray.querySelectorAll<HTMLElement>(".loose")) {
      s.classList.toggle("held", s.dataset.k === item);
    }
  }

  private putBack() {
    const { held } = this;
    this.hold("");
    this.root.querySelector<HTMLElement>(`[data-k="${held}"]`)?.focus();
  }

  /** Pins the held clue to a question, or puts it back when it has nothing to say there. */
  private put(id: string) {
    const { held } = this;
    const q = question(id);
    if (!held || !q) {
      return;
    }
    if (bearsOn(held, q)) {
      // Its button is about to hide, so the slip keeps the focus until the pin comes back.
      this.putBack();
      this.actions.pin(held, id);
      return;
    }
    this.putBack();
    this.say(`That clue says nothing about this: “${q.ask}”`, true);
  }

  private say(text: string, off = false) {
    const loose = this.log ? looseClues(this.log).length : 0;
    this.note.textContent = text || (loose ? HINT : "");
    this.note.classList.toggle("off", off);
  }

  private render() {
    this.renderCard();
    if (!this.open || !this.log) {
      return;
    }
    const at = document.activeElement as HTMLElement | null;
    const focused = this.root.contains(at) ? at?.dataset.k : undefined;
    const loose = looseClues(this.log);
    this.tray.innerHTML = loose.length
      ? loose
          .map((item) =>
            slip(
              item,
              item === this.held ? "loose held" : "loose",
              'draggable="true"'
            )
          )
          .join("")
      : `<div class="board-empty">${EMPTY}</div>`;
    this.page.innerHTML =
      QUESTIONS.map((q) => this.panel(q)).join("") + this.summary();
    if (focused === undefined) {
      return;
    }
    const same = this.root.querySelector<HTMLButtonElement>(
      `[data-k="${focused}"]:not(:disabled)`
    );
    // A slip just pinned is still there, on its question; carry on with the next thing instead.
    if (
      same &&
      !(
        focused &&
        isPinned(this.log.board, focused) &&
        at?.classList.contains("loose")
      )
    ) {
      same.focus();
    } else {
      this.focusNext();
    }
  }

  private renderCard() {
    const { log } = this;
    if (!log) {
      return;
    }
    const loose = looseClues(log).length;
    const theirs = this.marks.find((m) => m.diver === this.partner?.id);
    const mine = this.marks.some(
      (m) => m.question === theirs?.question && m.diver === this.me?.id
    );
    const open = QUESTIONS.filter(
      (q) =>
        q.readings.length && !missing(log.board, q) && !answer(log.board, q)
    ).length;
    let what = "Nothing new to pin";
    if (theirs && !mine) {
      what = `${escape(this.partner?.name ?? "")} has marked a reading`;
    } else if (loose) {
      what = `${plural(loose, "clue")} to pin`;
    } else if (open) {
      what = `${plural(open, "question")} to answer`;
    } else if (pageDone(log.board)) {
      what = "Page one is worked out";
    }
    const html = `<span class="t">Case board ${bold(KEYS.board.name)}</span><span class="w">${what}</span>`;
    if (this.card.innerHTML !== html) {
      this.card.innerHTML = html;
    }
    this.card.classList.toggle(
      "wants",
      !!(theirs && !mine) || !!loose || !!open
    );
  }

  /** One question: its figure, its pinned clues, and its readings or what was settled. */
  private panel(q: Question) {
    const { board } = this.log as StationLog;
    const done = answer(board, q);
    const has = (item: string) => isPinned(board, item);
    const short = missing(board, q);
    const pinned = board.pins
      .filter((p) => bearsOn(p.item, q))
      .map((p) =>
        slip(p.item, this.inked.has(p.item) ? "pinned new" : "pinned")
      )
      .join("");
    const gaps = '<span class="board-gap" aria-hidden="true"></span>'.repeat(
      short
    );
    let rest = "";
    if (short) {
      rest = `<p class="board-ask">${short === q.needs.length ? "No clues pinned yet." : `Needs ${plural(short, "more clue")}.`}</p>`;
    } else if (!q.readings.length) {
      rest = `<p class="board-ask">${q.close}</p>`;
    } else if (done) {
      rest = `<p class="board-close-text">${q.close}</p><p class="board-by">Worked out by ${done.by.map(escape).join(" &amp; ")}</p>`;
    } else {
      rest = this.readings(q);
    }
    return `<section class="board-q ${done ? "done" : ""} ${this.inked.has(q.id) ? "new" : ""}" data-q="${q.id}">
      <h3>${q.ask}</h3>${figure(q.id, has, !!done)}
      <div class="board-pins">${pinned}${gaps}</div>${rest}
      <button type="button" class="board-drop" data-k="pin-${q.id}" data-pin="${q.id}" aria-label="Pin it to: ${q.ask}"><span>Pin it here</span></button>
    </section>`;
  }

  private readings(q: Question) {
    const { board } = this.log as StationLog;
    const rows = q.readings
      .map((r) => {
        if (isStruck(board, q, r)) {
          return `<div class="board-struck"><s>${r.text}</s><span>${r.against}</span></div>`;
        }
        const seals = this.divers
          .filter((d) =>
            this.marks.some(
              (m) =>
                m.question === q.id && m.reading === r.id && m.diver === d.id
            )
          )
          .map(
            (d) =>
              `<span class="board-seal" style="--suit:${suitColor(d.suit)}">${d.local ? "You" : escape(d.name)}</span>`
          )
          .join("");
        return `<button type="button" class="board-reading" data-k="${q.id}-${r.id}" data-q="${q.id}" data-reading="${r.id}"><span>${r.text}</span>${seals}</button>`;
      })
      .join("");
    return `${rows}<p class="board-ask">${this.waiting(q)}</p>`;
  }

  /** What a question with open readings waits for: your mark, your buddy's, or for you two to agree. */
  private waiting(q: Question) {
    const of = (d: DiverSnapshot | undefined) =>
      this.marks.find((m) => m.question === q.id && m.diver === d?.id)?.reading;
    const mine = of(this.me);
    const { partner } = this;
    if (!partner) {
      return mine
        ? "Your buddy has left. Mark it again to settle it."
        : "Which one do the clues bear out?";
    }
    const name = escape(partner.name);
    const theirs = of(partner);
    if (mine && theirs) {
      return "You read it differently. Talk it over.";
    }
    if (theirs) {
      return `${name} has marked one. Do you agree?`;
    }
    if (mine) {
      return partner.aboard
        ? `Waiting for ${name} to mark one.`
        : `${name} can mark one after climbing out.`;
    }
    return "Talk it over, then both mark the same one.";
  }

  private summary() {
    const { board } = this.log as StationLog;
    const asked = QUESTIONS.filter((q) => q.readings.length);
    const got = asked.filter((q) => answer(board, q)).length;
    return pageDone(board)
      ? `<div class="board-sum done"><b class="board-stamp">Page one</b><p>${DONE}</p></div>`
      : `<div class="board-sum"><p>${got} of ${asked.length} worked out on this page.</p></div>`;
  }
}
