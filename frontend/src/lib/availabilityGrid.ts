/** What a cell of the availability calendar says about its night, and where an
 *  arrow key goes from it. Pure; scripts/availability-grid-check.mjs runs it. */

export type Level = "plenty" | "few" | "none"

/** Few: a quarter of the type or less, and always the last one. */
export function level(available: number, total: number): Level {
  if (available <= 0) return "none"
  return available <= Math.max(1, Math.floor(total * 0.25)) ? "few" : "plenty"
}

export interface Spot {
  row: number
  col: number
}

/** The cell an arrow, Home or End key moves to, or null for any other key.
 *  `rtl` swaps left and right, as the columns do. */
export function nextSpot(key: string, at: Spot, rows: number, cols: number, rtl = false): Spot | null {
  const clamp = (n: number, max: number) => Math.min(Math.max(n, 0), max - 1)
  const forward = rtl ? -1 : 1
  switch (key) {
    case "ArrowRight":
      return { row: at.row, col: clamp(at.col + forward, cols) }
    case "ArrowLeft":
      return { row: at.row, col: clamp(at.col - forward, cols) }
    case "ArrowDown":
      return { row: clamp(at.row + 1, rows), col: at.col }
    case "ArrowUp":
      return { row: clamp(at.row - 1, rows), col: at.col }
    case "Home":
      return { row: at.row, col: 0 }
    case "End":
      return { row: at.row, col: cols - 1 }
    default:
      return null
  }
}
