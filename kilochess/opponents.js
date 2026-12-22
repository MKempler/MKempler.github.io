// The AIs on the page, easiest first. The one place to change when a file is replaced.
export const OPPONENTS = [16, 32, 64, 128, 256]; // KB
export const fileOf = (kb) => new URL(`models/${kb}.kilo`, import.meta.url).href;
// Lichess blitz ratings, rounded to 50. The 16 and 256 KB ones come from rated games there.
// The rest are placed between those two by how each did against Stockfish in 400 quick games or more.
export const RATING = { 16: 1250, 32: 1350, 64: 1450, 128: 1550, 256: 1700 };
// The strength setting of Stockfish where each would score half the points, to the nearest 50.
// From 400 quick games per setting: 16 and 32 KB against 1320 and 1500, 64 KB against 1500
// and 1800, 128 and 256 KB against 1800.
export const STOCKFISH = { 16: 1400, 32: 1550, 64: 1600, 128: 1800, 256: 1950 };
