// The board on the home page of maxkempler.com. The page itself only has a picture of
// the starting position, inside a link to the full game. The first tap loads the rest.

const box = document.querySelector(".kc");
const cover = box.querySelector(".kc-cover");
const words = [box.querySelector(".kc-turn"), box.querySelector(".kc-help")];
const usual = words.map((e) => e.textContent);
const say = (...texts) => words.forEach((e, i) => (e.textContent = texts[i]));

let loading = null, failures = 0;
const taps = []; // the squares tapped while it loads

function start(tapped) {
  if (loading) return;
  const slow = setTimeout(() => say("Loading.", ""), 250);
  loading = import("./homegame.js?v=2") // a new number when that file changes
    .then(({ play }) => {
      clearTimeout(slow);
      play(box, taps, tapped);
    })
    .catch(async () => {
      clearTimeout(slow);
      loading = null;
      const wanted = tapped || taps.length > 0;
      taps.length = 0;
      if (!wanted) return say(...usual); // nobody asked for it yet
      say("It didn't load.", "Check your connection, then tap the board to try again.");
      // Some browsers never ask again for a file that failed. The full page can still try,
      // but only go there if it can be reached.
      if (++failures > 1 && (await fetch(cover.href, { cache: "no-store" }).catch(() => null))?.ok) location.href = cover.href;
    });
}

cover.addEventListener("click", (e) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey) return; // a new tab was asked for
  e.preventDefault();
  const r = cover.getBoundingClientRect(), eighth = (v, size) => Math.min(7, Math.max(0, Math.floor((v / size) * 8)));
  // Enter has no place on the board
  if (e.detail) taps.push(eighth(e.clientY - r.top, r.height) * 8 + eighth(e.clientX - r.left, r.width));
  start(true);
});

// Somebody who left a game against this AI unfinished sees it again.
function resume() {
  try {
    if (JSON.parse(localStorage.getItem("kilochess"))?.games?.[16]) start(false);
  } catch {}
}
resume();
addEventListener("pageshow", (e) => e.persisted && resume());
