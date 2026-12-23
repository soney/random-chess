// The six kinds of piece: names, hints, colors and artwork.
export const TYPES = ["K", "Q", "R", "B", "N", "P"];
export const INFO = {
  K: { name: "King",   color: "#e5483d", deep: "#b93a31", light: "#eb7068", hint: "One step any way. Keep him safe!" },
  Q: { name: "Queen",  color: "#f07a1a", deep: "#a65412", light: "#f07a1a", hint: "Zooms any direction, as far as she likes!" },
  R: { name: "Rook",   color: "#e0a100", deep: "#8d6500", light: "#e0a100", hint: "Rolls straight: up, down, or side to side." },
  B: { name: "Bishop", color: "#1fa36a", deep: "#17794e", light: "#35ac79", hint: "Slides along the diagonals." },
  N: { name: "Knight", color: "#2f7de1", deep: "#2769bd", light: "#5d9ae8", hint: "Hops in an L, and can jump over pieces!" },
  P: { name: "Pawn",   color: "#8b4fe0", deep: "#8049ce", light: "#ad82e9", hint: "Marches forward (two steps on its first move)." },
};
export const img = (side, t) => `pieces/${side}${t}.svg`;

// piece color plus its accessible text shades (deep: light mode, light: dark mode)
export function setPieceVars(el, t) {
  el.style.setProperty("--piece-color", INFO[t].color);
  el.style.setProperty("--piece-deep", INFO[t].deep);
  el.style.setProperty("--piece-light", INFO[t].light);
}

// preload images so the reel never flickers
for (const s of ["w", "b"]) for (const t of TYPES) new Image().src = img(s, t);
