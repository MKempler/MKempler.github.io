// The AIs on the page, easiest first. The one place to change when a file is replaced.
export const OPPONENTS = [16, 32, 64, 128, 256]; // KB
export const fileOf = (kb) => new URL(`models/${kb}.kilo`, import.meta.url).href;
export const RATING = {}; // Lichess ratings, once they have played there: { 16: 1050 }
