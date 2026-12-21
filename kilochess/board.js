// The board on the page: drawing it, and turning taps, drags and keys into moves.
// It knows nothing about the AI or the screens around it.

export const WORD = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
export const SIDE = { w: "White", b: "Black" };

const SLIDE = 220; // milliseconds a move takes to show
const image = (color, type) => new URL(`pieces/${color}${type.toUpperCase()}.svg`, import.meta.url).href;
const calm = () => matchMedia("(prefers-reduced-motion:reduce)").matches;

export class Board {
  // on.touch(square): a square was pressed. Returns true if a piece is now picked up,
  //   "again" if it already was, else false.
  // on.drop(from, to): a piece was dragged there. to is null outside the board.
  // on.release(): a picked up piece was tapped again.
  constructor(el, on) {
    this.el = el;
    this.on = on;
    this.side = "w";
    this.squares = [];
    for (let i = 0; i < 64; i++) {
      const b = document.createElement("button");
      b.className = "s" + (((i >> 3) + i) % 2 ? " d" : "");
      b.tabIndex = i === 52 ? 0 : -1;
      el.append(b);
      this.squares.push(b);
    }
    el.insertAdjacentHTML("beforeend", '<svg id="arrows" viewBox="0 0 8 8" aria-hidden="true"></svg>');
    this.listen();
    this.keys();
  }

  // the square at place i, counted from the top left
  nameOf(i) {
    const column = i % 8, row = i >> 3;
    return this.side === "w" ? "abcdefgh"[column] + (8 - row) : "abcdefgh"[7 - column] + (row + 1);
  }

  // column and row of a square
  placeOf(square) {
    const column = square.charCodeAt(0) - 97, row = 8 - square[1];
    return this.side === "w" ? [column, row] : [7 - column, 7 - row];
  }

  draw(chess, side, { slide = false, selected = null } = {}) {
    this.side = side;
    const last = chess.history({ verbose: true }).at(-1), check = chess.isCheck();
    const legal = selected ? chess.moves({ square: selected, verbose: true }) : [];
    const slides = slide && last && !calm() ? { [last.to]: last.from } : {}; // to: from
    if (last && slides[last.to] && /[kq]/.test(last.flags)) {
      const rank = last.to[1], short = last.flags.includes("k"); // the rook moves too
      slides[(short ? "f" : "d") + rank] = (short ? "h" : "a") + rank;
    }
    this.el.querySelectorAll(".p, #promo, #veil").forEach((e) => e.remove());
    if (last?.captured && slides[last.to]) this.taken(last);
    this.squares.forEach((b, i) => {
      const square = this.nameOf(i), piece = chess.get(square), move = legal.find((m) => m.to === square);
      b.className = "s" + (((i >> 3) + i) % 2 ? " d" : "");
      b.dataset.square = square;
      b.setAttribute(
        "aria-label",
        square + (piece ? `, ${SIDE[piece.color]} ${WORD[piece.type]}` : "") + (move ? ", you can move here" : ""),
      );
      b.innerHTML =
        (i >> 3 === 7 ? `<em class="f">${square[0]}</em>` : "") + (i % 8 === 0 ? `<em class="r">${square[1]}</em>` : "");
      if (last && (square === last.from || square === last.to)) b.classList.add("last");
      if (square === selected) b.classList.add("sel");
      if (move) b.classList.add(move.captured ? "ring" : "dot");
      if (check && piece?.type === "k" && piece.color === chess.turn()) b.classList.add("check");
      if (piece) this.place(piece, square, slides[square]);
    });
    this.el.querySelector("#arrows").innerHTML = "";
  }

  put(piece, square) {
    const e = new Image(), [column, row] = this.placeOf(square);
    e.src = image(piece.color, piece.type);
    e.alt = "";
    e.className = "p";
    e.draggable = false;
    e.style.left = column * 12.5 + "%";
    e.style.top = row * 12.5 + "%";
    this.el.append(e);
    return e;
  }

  place(piece, square, from) {
    const e = this.put(piece, square);
    e.dataset.at = square;
    if (!from) return;
    const [a, b] = this.placeOf(from), [c, d] = this.placeOf(square);
    const zIndex = 5; // over the other pieces on its way
    e.animate([{ transform: `translate(${(a - c) * 100}%,${(b - d) * 100}%)`, zIndex }, { transform: "none", zIndex }], {
      duration: SLIDE,
      easing: "ease-out",
    });
  }

  // A piece that was just taken stays until the one that takes it gets there.
  taken({ from, to, color, captured, flags }) {
    const square = flags.includes("e") ? to[0] + from[1] : to; // en passant takes a pawn next to it
    const e = this.put({ color: color === "w" ? "b" : "w", type: captured }, square);
    e.animate([{ opacity: 1 }, { opacity: 1, offset: 0.4 }, { opacity: 0 }], { duration: SLIDE, fill: "forwards" }).onfinish =
      () => e.remove();
  }

  // Numbered arrows for moves like { from, to, share }, the first one strongest.
  arrows(moves) {
    const ends = (m) => {
      const [a, b] = this.placeOf(m.from).map((v) => v + 0.5), [c, d] = this.placeOf(m.to).map((v) => v + 0.5);
      const length = Math.hypot(c - a, d - b);
      return { a, b, c, d, x: (c - a) / length, y: (d - b) / length };
    };
    const shapes = moves.map((m, i) => {
      const { a, b, c, d, x, y } = ends(m);
      const wide = 0.07 + m.share / 9, head = 0.16 + m.share / 5; // half of their widths
      const tipX = c - x * 0.3, tipY = d - y * 0.3, neckX = tipX - x * head * 1.3, neckY = tipY - y * head * 1.3;
      const points = [
        [a - y * wide, b + x * wide],
        [neckX - y * wide, neckY + x * wide],
        [neckX - y * head, neckY + x * head],
        [tipX, tipY],
        [neckX + y * head, neckY - x * head],
        [neckX + y * wide, neckY - x * wide],
        [a + y * wide, b - x * wide],
      ];
      return `<polygon fill="#123a5c" opacity="${i ? 0.62 : 0.95}" points="${points.map((p) => p.join()).join(" ")}"/>`;
    });
    const numbers = moves.map((m, i) => {
      // two moves by one piece: slide the later number along its own arrow
      const { a, b, x, y } = ends(m), along = moves.slice(0, i).filter((o) => o.from === m.from).length * 0.48;
      const cx = a + x * along, cy = b + y * along;
      return (
        `<circle cx="${cx}" cy="${cy}" r=".2" fill="#123a5c" stroke="#fff" stroke-width=".03"/>` +
        `<text x="${cx}" y="${cy + 0.1}" font-size=".29" font-weight="800" text-anchor="middle" fill="#fff">${i + 1}</text>`
      );
    });
    this.el.querySelector("#arrows").innerHTML = shapes.reverse().join("") + numbers.reverse().join("");
  }

  // The king blinks: that move leaves it in check.
  flash() {
    this.el
      .querySelector(".check")
      ?.animate([{ opacity: 1 }, { opacity: 0.3 }, { opacity: 1 }], { duration: 260, iterations: 2 });
  }

  get choosing() {
    return Boolean(this.el.querySelector("#promo"));
  }

  // Asks what a pawn on its last square turns into.
  choosePiece(square, color, done, cancel) {
    const [column, row] = this.placeOf(square), box = document.createElement("div"), veil = document.createElement("div");
    box.id = "promo";
    veil.id = "veil";
    box.style.left = column * 12.5 + "%";
    box.style.top = row * 12.5 + "%";
    // the tap that brought the pawn here must not also choose a piece
    let fresh = true;
    for (const e of [box, veil]) e.addEventListener("pointerdown", () => (fresh = false));
    const answer = (act) => (e) => {
      if (fresh && e.detail !== 0) return;
      box.remove();
      veil.remove();
      act();
    };
    for (const type of "qnrb") {
      const b = document.createElement("button");
      b.setAttribute("aria-label", WORD[type]);
      b.innerHTML = `<img src="${image(color, type)}" alt="">`;
      b.onclick = answer(() => done(type));
      box.append(b);
    }
    veil.onclick = answer(cancel);
    this.el.append(veil, box);
    box.firstChild.focus({ preventScroll: true });
  }

  under(e) {
    const r = this.el.getBoundingClientRect();
    const column = Math.floor(((e.clientX - r.left) / r.width) * 8), row = Math.floor(((e.clientY - r.top) / r.height) * 8);
    return column < 0 || column > 7 || row < 0 || row > 7 ? null : this.nameOf(row * 8 + column);
  }

  listen() {
    const { el, on } = this;
    let held = null; // the piece under the finger
    el.addEventListener("pointerdown", (e) => {
      if (this.choosing || e.button || held) return;
      const square = this.under(e), got = square && on.touch(square);
      if (!got) return;
      held = { square, x: e.clientX, y: e.clientY, again: got === "again", id: e.pointerId, moved: false };
      try {
        el.setPointerCapture(e.pointerId);
      } catch {}
    });
    el.addEventListener("pointermove", (e) => {
      if (!held || e.pointerId !== held.id) return;
      if (!held.moved && Math.hypot(e.clientX - held.x, e.clientY - held.y) < 7) return;
      const piece = el.querySelector(`.p[data-at="${held.square}"]`);
      if (!piece) return;
      held.moved = true;
      const r = el.getBoundingClientRect(), [column, row] = this.placeOf(held.square), size = r.width / 8;
      const touch = e.pointerType === "touch"; // larger and above the finger, or it can't be seen
      const x = e.clientX - r.left - (column + 0.5) * size, y = e.clientY - r.top - (row + 0.5) * size - (touch ? size * 0.8 : 0);
      piece.classList.add("drag");
      piece.style.transform = `translate(${x}px,${y}px) scale(${touch ? 1.6 : 1.1})`;
      const to = this.under(e);
      for (const b of this.squares)
        b.classList.toggle("over", b.dataset.square === to && (b.classList.contains("dot") || b.classList.contains("ring")));
    });
    const end = (e) => {
      if (!held || e.pointerId !== held.id) return;
      const was = held;
      held = null;
      if (was.moved) on.drop(was.square, e.type === "pointerup" ? this.under(e) : null);
      else if (was.again) on.release();
    };
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
    el.addEventListener("click", (e) => {
      const b = e.target.closest(".s");
      if (b && e.detail === 0 && !this.choosing) on.touch(b.dataset.square); // Enter or a screen reader
    });
  }

  keys() {
    this.el.addEventListener("keydown", (e) => {
      const i = this.squares.indexOf(document.activeElement);
      const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 }[e.key], j = i + by;
      if (i < 0 || !by || j < 0 || j > 63 || (Math.abs(by) === 1 && i >> 3 !== j >> 3)) return;
      e.preventDefault();
      this.squares[i].tabIndex = -1;
      this.squares[j].tabIndex = 0;
      this.squares[j].focus();
    });
  }
}
