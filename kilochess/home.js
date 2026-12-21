// The board on the home page of maxkempler.com. The page itself only has a picture of
// the starting position, inside a link to the full game. The first tap loads the rest.

const box = document.querySelector(".kc");
const cover = box.querySelector(".kc-cover");

let loading = null;
function start(at) {
  loading ??= import("./homegame.js").then(({ play }) => play(box, at));
  return loading.catch(() => (location.href = cover.href)); // the full page can still try
}

cover.addEventListener("click", (e) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey) return; // a new tab was asked for
  e.preventDefault();
  const r = cover.getBoundingClientRect(), eighth = (v, size) => Math.min(7, Math.max(0, Math.floor((v / size) * 8)));
  // Enter has no place on the board
  start(e.detail ? eighth(e.clientY - r.top, r.height) * 8 + eighth(e.clientX - r.left, r.width) : null);
});

// Somebody who left a game against this AI unfinished sees it again.
try {
  if (JSON.parse(localStorage.getItem("kilochess"))?.games?.[16]) start(null);
} catch {}
