// Minimal 5x7 bitmap font for synthetic camera labels. Each glyph is seven rows of five bits.
const G = {
  "0": [14, 17, 19, 21, 25, 17, 14], "1": [4, 12, 4, 4, 4, 4, 14], "2": [14, 17, 1, 2, 4, 8, 31],
  "3": [31, 2, 4, 2, 1, 17, 14], "4": [2, 6, 10, 18, 31, 2, 2], "5": [31, 16, 30, 1, 1, 17, 14],
  "6": [6, 8, 16, 30, 17, 17, 14], "7": [31, 1, 2, 4, 8, 8, 8], "8": [14, 17, 17, 14, 17, 17, 14],
  "9": [14, 17, 17, 15, 1, 2, 12], A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30],
  C: [14, 17, 16, 16, 16, 17, 14], D: [28, 18, 17, 17, 17, 18, 28], E: [31, 16, 16, 30, 16, 16, 31],
  F: [31, 16, 16, 30, 16, 16, 16], G: [14, 17, 16, 23, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17],
  I: [14, 4, 4, 4, 4, 4, 14], J: [7, 2, 2, 2, 2, 18, 12], K: [17, 18, 20, 24, 20, 18, 17],
  L: [16, 16, 16, 16, 16, 16, 31], M: [17, 27, 21, 21, 17, 17, 17], N: [17, 17, 25, 21, 19, 17, 17],
  O: [14, 17, 17, 17, 17, 17, 14], P: [30, 17, 17, 30, 16, 16, 16], Q: [14, 17, 17, 17, 21, 18, 13],
  R: [30, 17, 17, 30, 20, 18, 17], S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4],
  U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 21, 10],
  X: [17, 17, 10, 4, 10, 17, 17], Y: [17, 17, 10, 4, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31],
  " ": [0, 0, 0, 0, 0, 0, 0], ":": [0, 12, 12, 0, 12, 12, 0], ".": [0, 0, 0, 0, 0, 12, 12],
  "-": [0, 0, 0, 31, 0, 0, 0], "/": [1, 1, 2, 4, 8, 16, 16], "#": [10, 10, 31, 10, 31, 10, 10],
  "P_": [0, 0, 0, 0, 0, 0, 0],
};

// Draw text into an 8-bit plane. Returns the drawn width in pixels.
export function drawText(plane, stride, x0, y0, text, scale, value, backing = null) {
  const advance = 6 * scale;
  // Clip to the row so long labels never wrap onto the next line.
  const maxChars = Math.max(0, Math.floor((stride - x0 - scale) / advance));
  text = text.slice(0, maxChars);
  const width = text.length * advance + scale;
  if (backing !== null) {
    for (let y = y0 - scale; y < y0 + 8 * scale; y++) plane.fill(backing, y * stride + x0 - scale, y * stride + Math.min(stride, x0 + width));
  }
  for (let i = 0; i < text.length; i++) {
    const glyph = G[text[i].toUpperCase()] || G[" "];
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < 5; col++) {
        if (!(glyph[row] & (16 >> col))) continue;
        const px = x0 + i * advance + col * scale;
        for (let dy = 0; dy < scale; dy++) plane.fill(value, (y0 + row * scale + dy) * stride + px, (y0 + row * scale + dy) * stride + px + scale);
      }
    }
  }
  return width;
}
