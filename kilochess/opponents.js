// The AIs on the page, easiest first. The one place to change when a file is replaced.
export const OPPONENTS = [16, 32, 64, 128, 256]; // KB
export const fileOf = (kb) => new URL(`models/${kb}.kilo`, import.meta.url).href;
// Lichess blitz ratings, rounded to 50. The 16 KB one comes from rated games there.
// The rest are that rating plus how much better each did against Stockfish in 400 quick games or more.
export const RATING = { 16: 1250, 32: 1350, 64: 1450, 128: 1600, 256: 1800 };
