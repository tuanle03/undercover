export type Seat = { x: number; y: number; scale: number }

/** Back row (0-4) sits higher and smaller — fake perspective. Front row (5-9) is full size. */
export const SEATS: Seat[] = [
  { x: 18, y: 40, scale: 0.85 },
  { x: 34, y: 38, scale: 0.85 },
  { x: 50, y: 37, scale: 0.85 },
  { x: 66, y: 38, scale: 0.85 },
  { x: 82, y: 40, scale: 0.85 },
  { x: 14, y: 72, scale: 1 },
  { x: 32, y: 74, scale: 1 },
  { x: 50, y: 75, scale: 1 },
  { x: 68, y: 74, scale: 1 },
  { x: 86, y: 72, scale: 1 },
]

export const seatOf = (index: number): Seat => SEATS[index % SEATS.length]
