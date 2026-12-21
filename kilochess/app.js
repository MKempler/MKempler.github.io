// The page: choosing an opponent, playing, the end of a game, and looking back at it.

// The numbers after ?v= change when that file changes, or browsers keep the old one.
import { Board, SIDE, WORD } from "./board.js?v=2";
import { Game } from "./game.js";
import { OPPONENTS, RATING, STOCKFISH, fileOf } from "./opponents.js?v=4";
import { change, drop as dropGame, read, watch } from "./saves.js";
import { message, pack, unpack } from "./share.js";

const $ = (id) => document.getElementById(id);
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const fullMoves = (plies) => Math.ceil(plies / 2);
const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const PAUSE = 600; // milliseconds before the AI's move shows, or it feels like a glitch

/* ---------- what the page remembers ---------- */

const OTHER_TAB = 3000; // how long another tab gets to show the AI's move before this one does
let saved = read(); // what saves.js describes
let known; // the save of the game on screen, as this page last saw it
const inSave = () => JSON.stringify(saved.games[kb]);
function save(edit) {
  saved = change(edit);
  known = inSave();
}
// Shows the newer game if another tab, or the board on the home page, moved on.
// Returns whether it did.
function catchUp() {
  saved = read();
  if ($("play").hidden) drawStart();
  if ($("play").hidden || mode !== "live" || inSave() === known) return false;
  if (!load(kb)) {
    [game, undos] = [new Game(), 0]; // that game ended or was started over
    known = inSave();
  }
  refresh();
  if (!myTurn()) reply(OTHER_TAB);
  return true;
}

/* ---------- the game on screen ---------- */

let game = new Game(), kb = 64, me = "w", undos = 0;
let mode = "live"; // live, over or review
let result = null; // win, loss or draw, for the person
let selected = null; // the square of the piece that's picked up
let sure = null; // the button that waits for a second tap
let peek = null; // looking at an earlier moment of the running game: the moves played by then
let review = null; // the game being looked back at: { moves, kb, me, ply, shared }
let opened = false; // has a game been opened since the page loaded?

const played = () => game.chess.history().length;
const begun = () => played() > (me === "w" ? 0 : 1); // has the person moved yet?
const myTurn = () => game.turn === me;

function replay(moves) {
  const g = new Game();
  moves.forEach((m) => g.play(m));
  return g;
}

// A game as it was after so many moves. One copy is stepped back and forth, because
// replaying a long game from the start for every step is slow on a phone.
let past = { of: "", game: new Game() };
function after(moves, ply) {
  const of = moves.join(" ");
  if (past.of !== of) past = { of, game: new Game() };
  let at = past.game.chess.history().length;
  for (; at > ply; at--) past.game.undo();
  for (; at < ply; at++) past.game.play(moves[at]);
  return past.game;
}

/* ---------- the AI, in the background ---------- */

const worker = new Worker(new URL("worker.js", import.meta.url), { type: "module" });
const waiting = new Map();
let questions = 0;
worker.onmessage = ({ data }) => {
  const { done, failed } = waiting.get(data.id);
  waiting.delete(data.id);
  if (data.error) failed(new Error(data.error));
  else done(data);
};
worker.onerror = () => {
  for (const { failed } of waiting.values()) failed(new Error("the AI could not start"));
  waiting.clear();
};
// Without a question it only fetches the file, so it's there when it's needed.
function ask(size, question) {
  return new Promise((done, failed) => {
    waiting.set(++questions, { done, failed });
    worker.postMessage({ id: questions, url: fileOf(size), question });
  });
}

let turn = 0; // goes up whenever an answer that's still on its way is no longer wanted
const forget = () => ++turn;

async function reply(wait = PAUSE) {
  const mine = forget();
  $("retry").hidden = true;
  try {
    const pause = new Promise((done) => setTimeout(done, wait));
    const [{ move }] = await Promise.all([ask(kb, game.question()), pause]);
    if (mine !== turn || catchUp()) return;
    game.play(move);
    afterMove(true);
  } catch {
    if (mine !== turn) return;
    say(`${kb} KB didn't load`, "Check your connection, then try again. Your game is saved.");
    for (const id of ["older", "newer", "undo", "resign", "swap"]) $(id).hidden = true;
    $("retry").hidden = false;
  }
}
$("retry").onclick = () => {
  refresh();
  reply();
};

/* ---------- words ---------- */

function say(text, hint = "") {
  $("status").textContent = text;
  $("hint").textContent = hint;
}
const castled = (m) => /[kq]/.test(m.flags);
const did = (m) => (castled(m) ? "castled" : `played ${WORD[m.piece]} to ${m.to}`);

// the AI's last move
function itsMove() {
  const m = game.chess.history({ verbose: true }).at(-1);
  if (!m) return "";
  if (castled(m)) return "It castled: king and rook moved together.";
  const one = m.piece === "k" || m.piece === "q" ? "its" : "a";
  const text = m.captured
    ? `Its ${WORD[m.piece]} took your ${WORD[m.captured]} on ${m.to}.`
    : `It moved ${one} ${WORD[m.piece]} to ${m.to}.`;
  return text + (m.promotion ? ` The pawn became a ${WORD[m.promotion]}.` : "");
}

function lead(chess) {
  let by = 0;
  for (const p of chess.board().flat()) if (p) by += VALUE[p.type] * (p.color === me ? 1 : -1);
  $("lead").textContent = by > 0 ? `You're ahead by ${by}` : by < 0 ? `It's ahead by ${-by}` : "";
}

let toastTimer;
function toast(text) {
  $("toast").textContent = text;
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("toast").hidden = true), 2600);
}

/* ---------- playing ---------- */

const board = new Board($("board"), { touch, drop, release: () => refresh() });

function show(which) {
  for (const id of ["live", "over", "review"]) $(id).hidden = id !== which;
  mode = which;
  $("board").classList.toggle("still", which !== "live");
}

function opponent(size, text) {
  $("chip").textContent = size;
  $("oppName").textContent = `${size} KB`;
  $("oppSub").textContent = text ?? `Lichess about ${RATING[size]}`;
}

function listMoves(moves, ply) {
  const one = (i) =>
    i < moves.length
      ? `<button data-ply="${i + 1}"${i + 1 === ply ? ' aria-current="true"' : ""}>${moves[i]}</button>`
      : "<span></span>";
  const list = $("moves");
  list.innerHTML = moves
    .map((_, i) => (i % 2 ? "" : `<span class="no">${i / 2 + 1}.</span>${one(i)}${one(i + 1)}`))
    .join("");
  const current = list.querySelector("[aria-current]");
  list.scrollTop = current ? current.offsetTop - list.clientHeight / 2 : 0;
}
$("moves").onclick = (e) => {
  const ply = Number(e.target.dataset.ply);
  if (!ply) return;
  if (mode === "live") look(ply);
  else if (mode === "over") lookBack(ply);
  else goTo(ply);
};

// Everything on the play screen, from the state of the game.
function refresh(slide = false) {
  const mine = myTurn(), started = begun();
  selected = sure = peek = null;
  board.draw(game.chess, me, { slide });
  listMoves(game.chess.history(), played());
  lead(game.chess);
  $("now").hidden = true;
  $("retry").hidden = true;
  $("swap").hidden = started;
  for (const id of ["older", "newer", "undo", "resign"]) $(id).hidden = !started;
  $("older").disabled = $("undo").disabled = $("resign").disabled = !mine;
  $("newer").disabled = true;
  $("swap").textContent = me === "w" ? "Play as Black instead" : "Play as White instead";
  $("undo").textContent = "Undo";
  $("resign").textContent = "Resign";
  for (const id of ["undo", "resign"]) $(id).classList.remove("sure");
  if (!mine) say(`${kb} KB is picking a move`);
  else if (game.chess.isCheck()) {
    const became = game.chess.history({ verbose: true }).at(-1)?.promotion;
    const news = became ? `Its pawn became a ${WORD[became]}. ` : "";
    say("You're in check", `${news}Your king is attacked. Move it, block, or take the attacker.`);
  } else if (!started) say("Your move", `You're ${SIDE[me]}. Tap a piece to see where it can go.`);
  else say("Your move", itsMove());
  $("note").textContent = undos ? `${plural(undos, "undo")} used, so a win won't count as beating ${kb} KB.` : "";
}

// The running game as it was after so many moves.
function look(ply) {
  const all = game.chess.history();
  if (mode !== "live" || !myTurn() || !begun() || board.choosing) return;
  refresh();
  ply = Math.max(0, ply);
  if (ply >= all.length) return;
  peek = ply;
  const then = after(all, ply).chess, last = then.history({ verbose: true }).at(-1);
  board.draw(then, me);
  listMoves(all, ply);
  lead(then);
  $("undo").hidden = $("resign").hidden = true;
  $("now").hidden = false;
  $("older").disabled = ply === 0;
  $("newer").disabled = false;
  say(
    "Looking back",
    last ? `Move ${fullMoves(ply)}: ${last.color === me ? "you" : `${kb} KB`} ${did(last)}.` : "This is how the game started.",
  );
}
$("older").onclick = () => look((peek ?? played()) - 1);
$("newer").onclick = () => look((peek ?? played()) + 1);
$("now").onclick = () => refresh();

function store() {
  save((s) => {
    if (result || !begun()) return dropGame(s, kb);
    s.games[kb] = { me, undos, moves: game.chess.history() };
    s.last = kb;
  });
}

// Puts the unfinished game on the board. Returns false if there is none, or it's broken.
function load(size) {
  const old = saved.games[size];
  forget();
  try {
    game = replay(old.moves);
  } catch {
    return false;
  }
  kb = size;
  me = old.me;
  undos = old.undos ?? 0;
  result = null;
  known = inSave();
  return true;
}

function start(size, side = "w") {
  forget();
  game = new Game();
  kb = size;
  me = side;
  undos = 0;
  result = null;
  store();
  openPlay();
}

// Starts a game, or carries on with the unfinished one.
function choose(size) {
  saved = read();
  if (!load(size)) return start(size);
  save((s) => (s.last = size));
  openPlay();
}

function openPlay() {
  opened = true; // or route() would bring back the game from the last visit instead
  go("play");
}

function showPlay() {
  opened = true;
  save((s) => (s.open = { kb, me }));
  show("live");
  opponent(kb);
  refresh();
  if (!myTurn()) reply();
  else ask(kb).catch(() => {}); // a missing file is reported when it's the AI's turn
}

function afterMove(slide) {
  const why = game.over();
  if (why) return finish(why === "checkmate" ? (myTurn() ? "loss" : "win") : "draw", why, slide);
  store();
  refresh(slide);
  if (!myTurn()) reply();
}

function attempt(from, to, slide) {
  // castling also works by choosing the rook
  const rook = (m) => (m.flags.includes("k") ? "h" : m.flags.includes("q") ? "a" : "-") + m.from[1];
  const move = game.chess.moves({ square: from, verbose: true }).find((m) => m.to === to || rook(m) === to);
  if (!move) return false;
  const play = (promotion) => {
    game.play({ from: move.from, to: move.to, promotion });
    afterMove(slide);
  };
  if (!move.promotion) {
    play();
    return true;
  }
  selected = null;
  board.draw(game.chess, me);
  say("Pick a piece", "Your pawn reached the end, so it turns into a new piece.");
  board.choosePiece(to, me, play, () => refresh());
  return true;
}

function touch(square) {
  if (mode !== "live" || catchUp() || !myTurn()) return false;
  if (peek !== null) {
    refresh();
    return false;
  }
  if (sure) refresh();
  if (selected && square !== selected && attempt(selected, square, true)) return false;
  const piece = game.chess.get(square), inCheck = game.chess.isCheck();
  if (piece?.color === me) {
    const again = selected === square;
    selected = square;
    board.draw(game.chess, me, { selected });
    if (game.chess.moves({ square }).length) say("Your move", "Tap a dot to move there.");
    else if (inCheck) say("You're in check", "That piece can't stop it. Try another one.");
    else say("That piece can't move yet", "Something is in its way, or it's protecting your king.");
    return again ? "again" : true;
  }
  if (selected) {
    selected = null;
    board.draw(game.chess, me);
    if (inCheck) stillInCheck();
    else say("Your move", "That piece can't go there. Pick a piece to try again.");
  } else if (piece) say("Your move", `That's ${kb} KB's piece. Yours are ${SIDE[me]}.`);
  return false;
}

function drop(from, to) {
  if (to && to !== from && attempt(from, to, false)) return;
  board.draw(game.chess, me, { selected });
  if (to && to !== from && game.chess.isCheck()) stillInCheck();
}

function stillInCheck() {
  say("You're in check", "That move doesn't stop it.");
  board.flash();
}

$("swap").onclick = () => start(kb, me === "w" ? "b" : "w");

// Undo and Resign ask for a second tap. The other button becomes the way out.
$("resign").onclick = () => {
  if (sure === "resign") return finish("loss", "resigned");
  if (sure === "undo") return refresh();
  refresh();
  sure = "resign";
  $("undo").textContent = "Keep playing";
  $("resign").textContent = "Tap to confirm";
  $("resign").classList.add("sure");
  say(`Give up against ${kb} KB?`, "This ends the game as a loss.");
};
$("undo").onclick = () => {
  if (sure === "resign") return refresh();
  if (undos || sure === "undo") return takeBack();
  refresh();
  sure = "undo";
  $("resign").textContent = "Keep playing";
  $("undo").textContent = "Undo anyway";
  $("undo").classList.add("sure");
  say("Undo your last move?", `If you undo, a win won't count as beating ${kb} KB.`);
};
function takeBack() {
  game.undo(); // the AI's move
  game.undo(); // and yours
  undos++;
  store();
  refresh();
  say("Move undone", "Try something else.");
}

/* ---------- the end of a game ---------- */

function finish(kind, why, slide = false) {
  forget();
  result = { kind, why };
  selected = null;
  if (kind === "win" && !undos && !saved.beaten.includes(kb)) save((s) => s.beaten.push(kb));
  store();
  showResult(slide);
}

function showResult(slide = false) {
  const { kind, why } = result, moves = plural(fullMoves(played()), "move");
  show("over");
  opponent(kb);
  board.draw(game.chess, me, { slide });
  listMoves(game.chess.history(), played());
  $("lead").textContent = "";
  $("head").textContent = {
    win: `You beat ${kb} KB`,
    loss: `You just lost to ${kb} KB`,
    draw: `It's a draw with ${kb} KB`,
  }[kind];
  const reason = {
    checkmate: `Checkmate in ${moves}.`,
    resigned: `You resigned after ${moves}.`,
    stalemate: `${SIDE[game.turn]} has no legal move, but isn't in check. That's a draw, called stalemate.`,
    insufficient: "Neither side has enough pieces left to win.",
    repetition: "The same position came up three times.",
    fifty: "50 moves went by with no capture and no pawn move.",
  }[why];
  const used = undos ? ` You used ${plural(undos, "undo")}.` : "";
  $("why").textContent = reason + used + (used && kind === "win" ? ` Win without undoing to mark ${kb} KB as beaten.` : "");

  const i = OPPONENTS.indexOf(kb), smaller = OPPONENTS[i - 1], bigger = OPPONENTS[i + 1];
  const again = ["Play again", () => start(kb, me)];
  const easier = smaller && [`Try ${smaller} KB (easier)`, () => choose(smaller)];
  const next = bigger ? [`Next: ${bigger} KB`, () => choose(bigger)] : ["Share that you beat the biggest one", share];
  const main = kind === "win" ? (undos ? [again, bigger && next] : [next, again]) : kind === "loss" ? [again, easier] : [again];
  const others = [["Share", share], ["Look back at the game", () => lookBack()]];
  const button = (style) => ([text, act], j, all) => {
    const b = document.createElement("button");
    b.className = `btn ${style || (j ? "" : "go")}`;
    b.textContent = text;
    b.onclick = act;
    if (all.length === 1) b.style.gridColumn = "1/-1";
    return b;
  };
  $("acts").replaceChildren(...main.filter(Boolean).map(button("")), ...others.map(button("quiet")));
  $("sharebox").hidden = true;
}

async function share() {
  const moves = game.chess.history({ verbose: true });
  const text = message({ kb, result: result.kind, moves: fullMoves(moves.length), undos, beaten: saved.beaten, sizes: OPPONENTS });
  const url = `${location.origin}${location.pathname}#g=${pack({ kb, me, moves })}`;
  if (navigator.share && matchMedia("(pointer:coarse)").matches)
    try {
      return await navigator.share({ text, url });
    } catch (error) {
      if (error.name === "AbortError") return; // closed without sharing
    }
  $("sharebox").hidden = false;
  $("sharebox").textContent = `${text}\n${url}`;
  try {
    await navigator.clipboard.writeText(`${text}\n${url}`);
    toast("Copied. Paste it anywhere.");
  } catch {
    toast("Select the text to copy it.");
  }
}

/* ---------- looking back ---------- */

function lookBack(ply) {
  openReview({ moves: game.chess.history(), kb, me, ply, shared: false });
}

function openReview(r) {
  review = { ...r, ply: r.ply ?? (r.me === "w" ? 1 : 0) };
  show("review");
  $("seek").max = r.moves.length;
  opponent(r.kb, r.shared ? "A game someone shared" : undefined);
  $("lead").textContent = "";
  $("tryit").textContent = r.shared ? `Play ${r.kb} KB yourself` : "Back to the result";
  drawReview();
}

async function drawReview(slide = false) {
  const { moves, ply, kb: size, me: side } = review, mine = forget();
  const then = after(moves, ply), last = then.chess.history({ verbose: true }).at(-1);
  board.draw(then.chess, side, { slide });
  listMoves(moves, ply);
  $("seek").value = ply;
  $("prev").disabled = ply === 0;
  $("next").disabled = ply === moves.length;
  $("likes").innerHTML = "";
  $("because").textContent = "";
  if (ply === moves.length) {
    $("step").textContent = then.over() === "checkmate" ? "Checkmate. That's the end." : "That's the end of the game.";
    return;
  }
  if (then.turn === side) {
    const who = last?.color === side ? (review.shared ? "They" : "You") : `${size} KB`;
    $("step").textContent = last ? `${who} ${did(last)}` : "The start of the game";
    return;
  }
  $("step").textContent = `Move ${Math.floor(ply / 2) + 1}: the moves ${size} KB liked most`;
  const question = then.question();
  let answer;
  try {
    answer = await ask(size, question);
  } catch {
    if (mine === turn) $("because").textContent = "The AI didn't load, so its favourite moves can't be shown.";
    return;
  }
  if (mine !== turn) return;
  showLikes(then, question, answer, moves[ply]);
}

// Its three favourite moves with how much it liked each, and the one it played.
function showLikes(then, question, { liked }, san) {
  const now = then.chess.moves({ verbose: true });
  const same = (a, b) => a.from === b.from && a.to === b.to && (a.promotion ?? "") === (b.promotion ?? "");
  const all = question.options
    .map((o, i) => ({ ...o, share: liked[i], move: now.find((m) => same(m, o)) }))
    .sort((a, b) => b.share - a.share);
  const it = all.find((o) => o.move.san === san);
  const top = all.slice(0, 3);
  if (it && !top.includes(it)) top[2] = it;
  const percent = (x) => (x < 0.01 ? "<1%" : `${Math.round(100 * x)}%`);
  $("likes").replaceChildren(
    ...top.map((o, i) => {
      const li = document.createElement("li");
      const what = castled(o.move) ? "Castle" : `${WORD[o.move.piece][0].toUpperCase()}${WORD[o.move.piece].slice(1)} to ${o.to}`;
      li.innerHTML =
        `<span class="n">${i + 1}</span><span>${what}${o === it ? " <b>(played)</b>" : ""}</span>` +
        `<span class="m"><i style="width:${100 * o.share}%"></i></span><span class="v">${percent(o.share)}</span>`;
      return li;
    }),
  );
  board.arrows(top);
  if (!it || it === all[0]) return;
  $("because").textContent = question.opening
    ? "It varies its first 4 moves among the ones it likes, so games don't repeat."
    : all[0].repeats
      ? "It thought it was winning, so it skipped moves that would repeat a position."
      : "";
}

function goTo(ply) {
  const to = Math.min(review.moves.length, Math.max(0, ply)), slide = to === review.ply + 1;
  if (to === review.ply) return;
  review.ply = to;
  drawReview(slide);
}
$("prev").onclick = () => goTo(review.ply - 1);
$("next").onclick = () => goTo(review.ply + 1);
$("seek").oninput = () => goTo(Number($("seek").value));
$("tryit").onclick = () => (review.shared ? choose(review.kb) : showResult());
addEventListener("keydown", (e) => {
  const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (!by || $("play").hidden || $("board").contains(document.activeElement) || document.activeElement === $("seek")) return;
  if (mode === "live") look((peek ?? played()) + by);
  if (mode === "review") goTo(review.ply + by);
});

/* ---------- the start screen ---------- */

function drawStart() {
  const note = { [OPPONENTS[0]]: "The easiest one", [OPPONENTS.at(-1)]: "The hardest one" };
  const biggest = OPPONENTS.at(-1);
  $("list").innerHTML = OPPONENTS.map((k) => {
    const width = 44 * Math.sqrt(k / biggest);
    return (
      `<button class="row" data-kb="${k}"><span class="sq" style="width:${width}px;height:${width}px"></span>` +
      `<span><span class="kb">${k} KB${saved.beaten.includes(k) ? '<span class="won">&#10003; Beaten</span>' : ""}` +
      (note[k] ? `<span class="note">${note[k]}</span>` : "") +
      `</span><span class="rating">Lichess about <b>${RATING[k]}</b></span>` +
      `<span class="rating">Stockfish about <b>${STOCKFISH[k]}</b></span>` +
      `</span><span class="pill">${saved.games[k] ? "Continue" : "Play"}</span></button>`
    );
  }).join("");
  // the photo is 4:3 and 2 MB, so a square is sqrt(size / 2 MB * 3/4) of its width
  $("steps").innerHTML = OPPONENTS.map((k) => {
    const width = 100 * Math.sqrt((k / 2000) * 0.75);
    const unit = k > 100 ? "<small>KB</small>" : "";
    return `<button data-kb="${k}" tabindex="-1" aria-hidden="true" style="--w:${width.toFixed(2)}cqw"><i><span>${k}${unit}</span></i></button>`;
  }).join("");
  $("resume").hidden = !saved.last;
  $("resume").textContent = `Continue your game against ${saved.last} KB`;
  $("pick").textContent = saved.last ? "Or pick an opponent" : "Pick an opponent";
}
$("start").addEventListener("click", (e) => {
  const b = e.target.closest("[data-kb]");
  if (b) choose(Number(b.dataset.kb));
});
$("resume").onclick = () => choose(saved.last);

/* ---------- moving between screens, so the phone's back button works ---------- */

function go(where) {
  if (location.hash.slice(1) === where) route();
  else location.hash = where;
}

function route() {
  const size = Number(location.hash.slice(1));
  if (OPPONENTS.includes(size)) {
    // a link straight to one opponent, like #64
    history.replaceState(null, "", location.pathname);
    return choose(size);
  }
  const hash = location.hash.slice(1), shared = hash.startsWith("g=") ? unpack(hash.slice(2), OPPONENTS) : null;
  saved = read();
  const playing = hash === "play" || shared !== null;
  forget();
  $("start").hidden = playing;
  $("play").hidden = !playing;
  $("toast").hidden = true;
  scrollTo(0, 0);
  if (shared) openReview({ ...shared, shared: true });
  else if (!playing) drawStart();
  else if (result) showResult();
  else {
    const was = saved.open;
    if (!opened && was) {
      // the page was reloaded in the middle of a game
      if (!load(was.kb)) ({ kb, me } = was);
    }
    showPlay();
  }
}
$("back").onclick = () => (mode === "review" && !review.shared ? showResult() : go(""));
addEventListener("hashchange", route);
watch(catchUp);
route();
