// Runs the AI away from the page, so the board never freezes while it picks.

import { choose, shares } from "./game.js";
import { evaluate, loadModel } from "./kilochess.js";

const models = new Map();

async function load(url) {
  if (!models.has(url)) {
    const answer = await fetch(url);
    if (!answer.ok) throw new Error(`could not load ${url}`);
    models.set(url, loadModel(await answer.arrayBuffer()));
  }
  return models.get(url);
}

// Without a question it only loads the model. The answer has the move, how much the
// AI likes each option, and how long it took.
onmessage = async ({ data: { id, url, question } }) => {
  try {
    const model = await load(url);
    if (!question) return postMessage({ id });
    const start = performance.now();
    const { moves, win } = evaluate(model, question.squares, question.castling, question.ep);
    const move = choose(question, moves, win, Math.random);
    postMessage({ id, move, win, liked: shares(question.options, moves), ms: performance.now() - start });
  } catch (error) {
    postMessage({ id, error: String(error.message || error) });
  }
};
