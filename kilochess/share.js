// A finished game as a link. The moves are in the link itself, so no server is needed.
// Each move is two characters, for the squares it goes from and to, and a third for
// the new piece when a pawn promotes.

import { Game } from "./game.js";

const CODE = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const PROMOTIONS = "qrbn";

const code = (square) => CODE[(square.charCodeAt(1) - 49) * 8 + square.charCodeAt(0) - 97];
const square = (c) => {
  const i = CODE.indexOf(c);
  if (i < 0) throw new Error("broken link");
  return "abcdefgh"[i % 8] + (1 + (i >> 3));
};
const isPromotion = (game, from, to) =>
  game.chess.get(from)?.type === "p" && (to[1] === "1" || to[1] === "8");

// moves as in game.chess.history({ verbose: true })
export function pack({ kb, me, moves }) {
  const body = moves.map((m) => code(m.from) + code(m.to) + (m.promotion ?? ""));
  return `${kb}.${me}.${body.join("")}`;
}

// The game back from its link, or null if the link is broken.
export function unpack(text, sizes) {
  try {
    const [kb, me, body] = text.split(".");
    if (!sizes.includes(+kb) || !"wb".includes(me) || me.length !== 1 || !body) return null;
    const game = new Game();
    for (let i = 0; i < body.length; ) {
      const from = square(body[i++]), to = square(body[i++]);
      let promotion;
      if (isPromotion(game, from, to)) {
        promotion = body[i++];
        if (!promotion || !PROMOTIONS.includes(promotion)) return null;
      }
      game.play({ from, to, promotion });
    }
    return { kb: +kb, me, moves: game.chess.history() };
  } catch {
    return null;
  }
}

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function message({ kb, result, resigned, moves, undos, beaten, sizes }) {
  const helped = undos ? `, with ${plural(undos, "undo")}` : "";
  if (result === "win") {
    const steps = sizes.map((k) => `${k} ${beaten.includes(k) ? "\u25a0" : "\u25a1"}`).join("  ");
    return `I beat the ${kb} KB chess AI in ${plural(moves, "move")}${helped}. It never looks ahead.\n${steps}`;
  }
  if (result === "draw")
    return `I got a draw against a ${kb} KB chess AI${helped}. It never looks ahead. Can you beat it?`;
  if (resigned) return `I resigned against a ${kb} KB chess AI after ${plural(moves, "move")}. Can you beat it?`;
  return `A ${kb} KB chess AI just beat me in ${plural(moves, "move")}. Can you beat it?`;
}
