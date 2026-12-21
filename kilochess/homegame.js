// A small game against the 16 KB AI on the home page. It's saved in the same place as
// the full page's games, so a game started here can be carried on there.

import { Board, SIDE, WORD } from "./board.js";
import { Game } from "./game.js";
import { fileOf } from "./opponents.js";

const KB = 16, KEY = "kilochess", PAUSE = 600, ROWS = 4;

// Taps only: dragging would get in the way of scrolling the page.
class TapBoard extends Board {
  listen() {
    this.el.addEventListener("click", (e) => {
      const b = e.target.closest(".s");
      if (b && !this.choosing) this.on.touch(b.dataset.square);
    });
  }
}

function read() {
  try {
    return { beaten: [], games: {}, last: null, open: null, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
  } catch {
    return { beaten: [], games: {}, last: null, open: null };
  }
}
function change(edit) {
  const saved = read();
  edit(saved);
  try {
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {} // private windows can refuse: the game still works
}

export function play(box, at) {
  const $ = (name) => box.querySelector(`.kc-${name}`);
  let game = new Game(), me = "w", undos = 0, selected = null, over = null, failed = false, turn = 0;

  const old = read().games[KB];
  if (old) {
    try {
      const g = new Game();
      old.moves.forEach((m) => g.play(m));
      [game, me, undos] = [g, old.me, old.undos];
    } catch {} // a broken save: start fresh
  }

  /* the AI, in the background */
  let worker = null, questions = 0;
  const waiting = new Map();
  function answered(id, error, data) {
    const { done, fail } = waiting.get(id);
    waiting.delete(id);
    if (error) fail(new Error(error));
    else done(data);
  }
  // Without a question it only fetches the file, so it's there when it's needed.
  function ask(question) {
    if (!worker) {
      worker = new Worker(new URL("worker.js", import.meta.url), { type: "module" });
      worker.onmessage = ({ data }) => answered(data.id, data.error, data);
      worker.onerror = () => {
        worker = null;
        for (const id of [...waiting.keys()]) answered(id, "the AI could not start");
      };
    }
    return new Promise((done, fail) => {
      waiting.set(++questions, { done, fail });
      worker.postMessage({ id: questions, url: fileOf(KB), question });
    });
  }

  async function reply() {
    const mine = ++turn;
    failed = false;
    say("It's thinking.", "");
    try {
      const pause = new Promise((done) => setTimeout(done, PAUSE));
      const [{ move }] = await Promise.all([ask(game.question()), pause]);
      if (mine !== turn) return;
      game.play(move);
      moved();
    } catch {
      if (mine !== turn) return;
      failed = true;
      say("It didn't load.", "Check your connection, then tap the board to try again.");
    }
  }

  /* the words and the moves next to the board */
  function say(title, text) {
    $("turn").textContent = title;
    $("help").textContent = text;
  }

  function draw(slide = false) {
    board.draw(game.chess, me, { slide, selected });
    const moves = game.chess.history(), rows = [];
    for (let i = 0; i < moves.length; i += 2) rows.push(me === "w" ? [moves[i], moves[i + 1]] : [moves[i + 1], moves[i]]);
    const cells = (row) => {
      const li = document.createElement("li");
      li.append(...row.map((text) => Object.assign(document.createElement("span"), { textContent: text ?? "" })));
      return li;
    };
    $("moves").replaceChildren($("moves").firstElementChild, ...rows.slice(-ROWS).map(cells));
    $("moves").hidden = $("new").hidden = !moves.length;
  }

  function yours() {
    const m = game.chess.history({ verbose: true }).at(-1);
    if (game.chess.isCheck()) say("You're in check.", "Move your king, block, or take the attacker.");
    else if (!m) say("Your move.", `You're ${SIDE[me]}. Tap a piece, then tap where it goes.`);
    else if (m.captured) say("Your move.", `It took your ${WORD[m.captured]} on ${m.to}.`);
    else if (/[kq]/.test(m.flags)) say("Your move.", "It castled.");
    else say("Your move.", `It moved ${m.piece === "k" || m.piece === "q" ? "its" : "a"} ${WORD[m.piece]} to ${m.to}.`);
  }

  function moved() {
    selected = null;
    over = game.over();
    draw(true);
    if (over) return finish();
    if (game.chess.history().length > (me === "w" ? 0 : 1))
      change((s) => {
        s.games[KB] = { me, undos, moves: game.chess.history() };
        s.last = KB;
      });
    if (game.turn === me) yours();
    else reply();
  }

  function finish() {
    const won = over === "checkmate" && game.turn !== me;
    change((s) => {
      delete s.games[KB];
      if (s.last === KB) s.last = Object.keys(s.games).map(Number).pop() ?? null;
      if (won && !undos && !s.beaten.includes(KB)) s.beaten.push(KB);
    });
    const count = Math.ceil(game.chess.history().length / 2), moves = `${count} move${count === 1 ? "" : "s"}`;
    if (won) say("You won!", `Checkmate in ${moves}. Now try the 32 KB one.`);
    else if (over === "checkmate") say("You lost.", `Checkmate in ${moves}, by an AI of 16 KB.`);
    else
      say(
        "It's a draw.",
        {
          stalemate: "There's no legal move, but no check either.",
          insufficient: "Neither side has enough pieces left to win.",
          repetition: "The same position came up three times.",
          fifty: "50 moves went by with no capture and no pawn move.",
        }[over],
      );
  }

  /* tapping */
  function go(from, to) {
    // castling also works by choosing the rook
    const rook = (m) => (m.flags.includes("k") ? "h" : m.flags.includes("q") ? "a" : "-") + m.from[1];
    const move = game.chess.moves({ square: from, verbose: true }).find((m) => m.to === to || rook(m) === to);
    if (!move) return false;
    const act = (promotion) => {
      game.play({ from, to: move.to, promotion });
      moved();
    };
    if (!move.promotion) act();
    else {
      selected = null;
      draw();
      say("Pick a piece.", "Your pawn reached the end, so it turns into a new piece.");
      board.choosePiece(move.to, me, act, () => (draw(), yours()));
    }
    return true;
  }

  function touch(square) {
    if (over) return;
    if (game.turn !== me) return failed ? reply() : undefined;
    if (selected && square !== selected && go(selected, square)) return;
    const mine = game.chess.get(square)?.color === me;
    selected = mine && square !== selected ? square : null;
    draw();
    if (!selected) return yours();
    if (game.chess.moves({ square }).length) say("Your move.", "Tap a dot to move there.");
    else say("Your move.", "That piece can't move right now. Try another one.");
  }

  $("new").addEventListener("click", () => {
    turn++;
    [game, me, undos, selected, over, failed] = [new Game(), "w", 0, null, null, false];
    change((s) => {
      delete s.games[KB];
      if (s.last === KB) s.last = Object.keys(s.games).map(Number).pop() ?? null;
    });
    draw();
    yours();
  });

  const el = $("board");
  el.replaceChildren();
  el.setAttribute("aria-label", "Chess board");
  el.setAttribute("role", "group");
  const board = new TapBoard(el, { touch });
  draw();
  if (game.turn === me) {
    yours();
    ask().catch(() => {}); // fetch the AI now; a problem is reported when it has to move
    if (at !== null && !old) touch(board.nameOf(at));
  } else reply();
  if (at === null && !old) board.squares[52].focus({ preventScroll: true });
}
