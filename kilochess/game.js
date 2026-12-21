// A game of chess for the page: the rules come from chess.js, and this turns a
// position into what the model reads and the model's answer back into a move.
// It must do the same as kilochess/encoding.py and best_moves in
// kilochess/model.py: web/check_games.mjs tests that on whole games.

import { Chess } from "./vendor/chess.js";

const PIECES = "pnbrqk";
const WINNING = 0.6; // winning chances from which the AI turns down a repetition
const VARIED_MOVES = 4; // how many of its own first moves it picks at random
const NEARLY = 1 / 5; // among the moves it likes at least this much as much as its favourite

const file = (square) => square.charCodeAt(0) - 97;
// 0 is a1, 7 is h1, 63 is h8. Black sees the board flipped, like White does.
const index = (square, turn) => {
  const rank = square.charCodeAt(1) - 49;
  return (turn === "w" ? rank : 7 - rank) * 8 + file(square);
};

export class Game {
  constructor(fen) {
    this.chess = fen ? new Chess(fen) : new Chess();
    this.normal = this.chess.fen() === new Chess().fen(); // the normal starting position
    this.seen = [this.key()]; // every position so far, to notice repetitions
  }

  get turn() {
    return this.chess.turn();
  }

  moves() {
    return this.chess.moves({ verbose: true });
  }

  // a move like { from, to, promotion }, or written like "Nf3"
  play(m) {
    const move = this.chess.move(typeof m === "string" ? m : { from: m.from, to: m.to, promotion: m.promotion });
    this.seen.push(this.key());
    return move;
  }

  undo() {
    this.seen.pop();
    return this.chess.undo();
  }

  // the board as the side to move sees it
  encode() {
    const turn = this.turn, other = turn === "w" ? "b" : "w";
    const squares = new Array(64).fill(0);
    for (const row of this.chess.board())
      for (const p of row)
        if (p) squares[index(p.square, turn)] = PIECES.indexOf(p.type) + (p.color === turn ? 1 : 7);
    const own = this.chess.getCastlingRights(turn), their = this.chess.getCastlingRights(other);
    const castling = [own.k, own.q, their.k, their.q].map(Number);
    // only when the capture is really legal
    const passing = this.moves().find((m) => m.flags.includes("e"));
    return { squares, castling, ep: passing ? file(passing.to) : 8 };
  }

  // two positions are the same when the pieces, the side to move and the rights match
  key() {
    const { squares, castling, ep } = this.encode();
    return this.turn + squares.join() + castling.join("") + ep;
  }

  // Why the game is over, or null.
  over() {
    const c = this.chess;
    if (c.isCheckmate()) return "checkmate";
    if (c.isStalemate()) return "stalemate";
    if (c.isInsufficientMaterial()) return "insufficient";
    const now = this.seen[this.seen.length - 1];
    if (this.seen.filter((k) => k === now).length >= 3) return "repetition";
    if (Number(c.fen().split(" ")[4]) >= 100) return "fifty";
    return null;
  }

  // What the AI needs to choose a move. It only ever promotes to a queen.
  question() {
    const turn = this.turn;
    const options = this.moves()
      .filter((m) => !m.promotion || m.promotion === "q")
      .map(({ from, to, promotion }) => {
        this.play({ from, to, promotion });
        const repeats = this.seen.slice(0, -1).includes(this.seen[this.seen.length - 1]);
        this.undo();
        return { from, to, promotion, repeats, index: index(from, turn) * 64 + index(to, turn) };
      });
    const opening = this.normal && this.chess.moveNumber() <= VARIED_MOVES;
    return { ...this.encode(), options, opening };
  }
}

// How much the AI likes each option, adding up to 1.
export function shares(options, scores) {
  const top = Math.max(...options.map((o) => scores[o.index]));
  const liked = options.map((o) => Math.exp(scores[o.index] - top));
  const all = liked.reduce((a, b) => a + b, 0);
  return liked.map((x) => x / all);
}

// The AI's move, from its scores for every move and its winning chances. When it
// thinks it is winning, moves that bring back an earlier position are skipped if
// there are others. With random, its first moves in games from the normal start are
// drawn from its favourites, each as often as it likes them, so games don't repeat.
export function choose({ options, opening }, scores, win, random = null) {
  let allowed = options;
  if (win > WINNING) {
    const fresh = options.filter((o) => !o.repeats);
    if (fresh.length) allowed = fresh;
  }
  if (random && opening) {
    const liked = shares(allowed, scores);
    const least = NEARLY * Math.max(...liked);
    const kept = liked.map((x) => (x < least ? 0 : x));
    let at = random() * kept.reduce((a, b) => a + b, 0);
    const drawn = kept.findIndex((x) => x && (at -= x) < 0);
    if (drawn >= 0) return allowed[drawn];
  }
  return allowed.reduce((best, o) => (scores[o.index] > scores[best.index] ? o : best));
}
