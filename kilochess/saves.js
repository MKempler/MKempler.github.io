// The saved games. The home page's board and the full page share them, and both can be
// open at once, so every change starts from what is saved right now.

const KEY = "kilochess";
const object = (x) => (x && typeof x === "object" && !Array.isArray(x) ? x : {});

let refused = null; // the saves, when the browser won't keep them (some private windows)

// beaten: opponents beaten without an undo. games: one unfinished game per opponent.
// last: the opponent of the latest unfinished game. open: the game on screen.
export function read() {
  if (refused) return refused;
  let found = null;
  try {
    found = JSON.parse(localStorage.getItem(KEY));
  } catch {}
  const { beaten, games, last, open } = object(found);
  const whole = Object.entries(object(games)).filter(([, g]) => /^[wb]$/.test(g?.me) && Array.isArray(g.moves));
  const saved = { beaten: Array.isArray(beaten) ? beaten : [], games: Object.fromEntries(whole), last: null, open: null };
  if (saved.games[last]) saved.last = last;
  if (open?.kb) saved.open = open;
  return saved;
}

export function change(edit) {
  const saved = read();
  edit(saved);
  try {
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    refused = saved;
  }
  return saved;
}

// Removes the unfinished game against one opponent.
export function drop(saved, kb) {
  delete saved.games[kb];
  if (saved.last === kb) saved.last = Object.keys(saved.games).map(Number).pop() ?? null;
}

// Calls back when another tab saved something, or the back button brought this page back.
export function watch(changed) {
  addEventListener("storage", (e) => (e.key === KEY || e.key === null) && changed());
  addEventListener("pageshow", (e) => e.persisted && changed());
}
