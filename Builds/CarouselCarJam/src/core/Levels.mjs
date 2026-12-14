/**
 * Level templates & balanced passenger/vehicle generator (`CarouselCarJam.Core`).
 * 8-column x 6-row wide parking lot for dense, realistic Parking Jam layouts.
 */

export const LOT_COLS = 8;
export const LOT_ROWS = 6;
export const COLORS = ["red", "blue", "green", "yellow", "purple"];

const TEMPLATES = [
  {
    level: 1,
    name: "Plaza Gate",
    bays: 4,
    cars: [
      { r: 0, c: 0, len: 2, dir: "L", type: "car", color: "red" },
      { r: 0, c: 2, len: 2, dir: "R", type: "car", color: "blue" },
      { r: 0, c: 4, len: 2, dir: "L", type: "car", color: "green" },
      { r: 0, c: 6, len: 2, dir: "R", type: "car", color: "yellow" },
      { r: 1, c: 0, len: 2, dir: "U", type: "car", color: "purple" },
      { r: 1, c: 1, len: 2, dir: "L", type: "car", color: "blue" },
      { r: 1, c: 3, len: 3, dir: "L", type: "van", color: "yellow" },
      { r: 1, c: 6, len: 2, dir: "R", type: "car", color: "green" },
      { r: 2, c: 1, len: 2, dir: "L", type: "car", color: "green" },
      { r: 2, c: 3, len: 2, dir: "U", type: "car", color: "red" },
      { r: 2, c: 4, len: 2, dir: "R", type: "car", color: "blue" },
      { r: 2, c: 6, len: 2, dir: "U", type: "car", color: "yellow" },
      { r: 3, c: 0, len: 3, dir: "L", type: "bus", color: "red" },
      { r: 3, c: 4, len: 2, dir: "R", type: "car", color: "green" },
      { r: 3, c: 7, len: 2, dir: "U", type: "car", color: "purple" },
      { r: 4, c: 0, len: 2, dir: "L", type: "car", color: "blue" },
      { r: 4, c: 2, len: 3, dir: "R", type: "van", color: "green" },
      { r: 4, c: 5, len: 2, dir: "R", type: "car", color: "yellow" },
      { r: 5, c: 0, len: 2, dir: "L", type: "car", color: "purple" },
      { r: 5, c: 2, len: 2, dir: "L", type: "car", color: "yellow" },
      { r: 5, c: 4, len: 2, dir: "R", type: "car", color: "blue" },
      { r: 5, c: 6, len: 2, dir: "R", type: "car", color: "red" },
    ],
  },
  {
    level: 2,
    name: "Roundabout Rush",
    bays: 4,
    cars: [
      { r: 0, c: 0, len: 2, dir: "U", type: "car", color: "purple" },
      { r: 0, c: 1, len: 3, dir: "R", type: "van", color: "green" },
      { r: 0, c: 4, len: 2, dir: "L", type: "car", color: "blue" },
      { r: 0, c: 6, len: 2, dir: "R", type: "car", color: "red" },
      { r: 1, c: 1, len: 2, dir: "L", type: "car", color: "blue" },
      { r: 1, c: 3, len: 2, dir: "R", type: "car", color: "yellow" },
      { r: 1, c: 5, len: 2, dir: "L", type: "car", color: "red" },
      { r: 1, c: 7, len: 2, dir: "U", type: "car", color: "green" },
      { r: 2, c: 0, len: 2, dir: "L", type: "car", color: "red" },
      { r: 2, c: 2, len: 2, dir: "U", type: "car", color: "purple" },
      { r: 2, c: 4, len: 2, dir: "R", type: "car", color: "blue" },
      { r: 3, c: 0, len: 2, dir: "L", type: "car", color: "yellow" },
      { r: 3, c: 3, len: 3, dir: "R", type: "bus", color: "yellow" },
      { r: 3, c: 6, len: 2, dir: "R", type: "car", color: "purple" },
      { r: 4, c: 0, len: 2, dir: "L", type: "car", color: "blue" },
      { r: 4, c: 2, len: 2, dir: "R", type: "car", color: "red" },
      { r: 4, c: 4, len: 3, dir: "R", type: "van", color: "yellow" },
      { r: 5, c: 0, len: 2, dir: "L", type: "car", color: "green" },
      { r: 5, c: 2, len: 2, dir: "L", type: "car", color: "purple" },
      { r: 5, c: 4, len: 2, dir: "R", type: "car", color: "yellow" },
      { r: 5, c: 6, len: 2, dir: "R", type: "car", color: "blue" },
    ],
  },
];

export function getLevelConfig(levelNum = 1, rng = Math.random) {
  const idx = (Math.max(1, levelNum) - 1) % TEMPLATES.length;
  const tpl = TEMPLATES[idx];
  const shift = Math.floor((Math.max(1, levelNum) - 1) / TEMPLATES.length);

  const vehicles = tpl.cars.map((v, i) => {
    const cIdx = (COLORS.indexOf(v.color) + shift) % COLORS.length;
    const color = COLORS[cIdx];
    const capacity = v.type === "bus" ? 8 : v.type === "van" ? 6 : 4;
    const isHorizontal = v.dir === "L" || v.dir === "R";
    const cells = [];
    for (let k = 0; k < v.len; k++) {
      cells.push([
        isHorizontal ? v.r : v.r + k,
        isHorizontal ? v.c + k : v.c,
      ]);
    }
    return {
      id: `veh_${i + 1}`,
      r: v.r,
      c: v.c,
      len: v.len,
      dir: v.dir,
      type: v.type,
      color,
      capacity,
      seatsFilled: 0,
      cells,
    };
  });

  const pool = [];
  for (const v of vehicles) {
    for (let s = 0; s < v.capacity; s++) {
      pool.push(v.color);
    }
  }
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  const leftQueue = [];
  const rightQueue = [];
  pool.forEach((col, i) => {
    if (i % 2 === 0) leftQueue.push(col);
    else rightQueue.push(col);
  });

  return {
    level: Math.max(1, levelNum),
    name: shift > 0 ? `${tpl.name} ${shift + 1}` : tpl.name,
    initialBays: tpl.bays,
    vehicles,
    leftQueue,
    rightQueue,
  };
}
