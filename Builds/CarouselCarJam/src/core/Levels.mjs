/**
 * Level templates & balanced passenger/vehicle generator (`CarouselCarJam.Core`).
 */

export const LOT_SIZE = 6;
export const COLORS = ["red", "blue", "green", "yellow", "purple"];

const TEMPLATES = [
  {
    level: 1,
    name: "Plaza Gate",
    bays: 4,
    cars: [
      { r: 0, c: 1, len: 2, dir: "L", type: "car", color: "blue" },
      { r: 0, c: 3, len: 2, dir: "R", type: "car", color: "red" },
      { r: 1, c: 0, len: 2, dir: "U", type: "car", color: "green" },
      { r: 2, c: 1, len: 3, dir: "L", type: "van", color: "yellow" },
      { r: 2, c: 4, len: 2, dir: "R", type: "car", color: "blue" },
      { r: 3, c: 2, len: 2, dir: "D", type: "car", color: "red" },
      { r: 4, c: 0, len: 2, dir: "L", type: "car", color: "green" },
      { r: 4, c: 3, len: 3, dir: "R", type: "van", color: "yellow" },
      { r: 5, c: 1, len: 2, dir: "D", type: "car", color: "blue" },
      { r: 5, c: 4, len: 2, dir: "D", type: "car", color: "red" },
    ],
  },
  {
    level: 2,
    name: "Roundabout Rush",
    bays: 4,
    cars: [
      { r: 0, c: 0, len: 2, dir: "U", type: "car", color: "purple" },
      { r: 0, c: 2, len: 3, dir: "R", type: "van", color: "green" },
      { r: 1, c: 1, len: 2, dir: "L", type: "car", color: "red" },
      { r: 1, c: 4, len: 2, dir: "R", type: "car", color: "blue" },
      { r: 2, c: 0, len: 2, dir: "L", type: "car", color: "yellow" },
      { r: 2, c: 3, len: 2, dir: "U", type: "car", color: "purple" },
      { r: 3, c: 1, len: 3, dir: "L", type: "van", color: "red" },
      { r: 3, c: 5, len: 2, dir: "D", type: "car", color: "blue" },
      { r: 4, c: 0, len: 2, dir: "D", type: "car", color: "green" },
      { r: 4, c: 2, len: 2, dir: "R", type: "car", color: "yellow" },
      { r: 5, c: 1, len: 2, dir: "D", type: "car", color: "purple" },
      { r: 5, c: 3, len: 3, dir: "R", type: "van", color: "blue" },
    ],
  },
  {
    level: 3,
    name: "Gridlock Plaza",
    bays: 4,
    cars: [
      { r: 0, c: 0, len: 3, dir: "L", type: "van", color: "red" },
      { r: 0, c: 3, len: 2, dir: "U", type: "car", color: "yellow" },
      { r: 1, c: 1, len: 2, dir: "U", type: "car", color: "blue" },
      { r: 1, c: 4, len: 2, dir: "R", type: "car", color: "green" },
      { r: 2, c: 0, len: 2, dir: "L", type: "car", color: "purple" },
      { r: 2, c: 2, len: 2, dir: "R", type: "car", color: "red" },
      { r: 2, c: 5, len: 2, dir: "U", type: "car", color: "blue" },
      { r: 3, c: 1, len: 2, dir: "D", type: "car", color: "yellow" },
      { r: 3, c: 3, len: 3, dir: "R", type: "van", color: "green" },
      { r: 4, c: 0, len: 2, dir: "D", type: "car", color: "purple" },
      { r: 4, c: 2, len: 2, dir: "L", type: "car", color: "blue" },
      { r: 5, c: 1, len: 2, dir: "D", type: "car", color: "red" },
      { r: 5, c: 3, len: 2, dir: "D", type: "car", color: "yellow" },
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
    const capacity = v.type === "van" ? 6 : 4;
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

  // Generate exact balanced passenger pool matching every vehicle seat
  const pool = [];
  for (const v of vehicles) {
    for (let s = 0; s < v.capacity; s++) {
      pool.push(v.color);
    }
  }
  // Shuffle passenger order mildly so colors interleave cleanly
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  // Split passengers evenly between Left Gate & Right Gate
  const leftQueue = [];
  const rightQueue = [];
  pool.forEach((col, i) => {
    if (i % 2 === 0) leftQueue.push(col);
    else rightQueue.push(col);
  });

  return {
    level: Math.max(1, levelNum),
    name: shift > 0 ? `${tpl.name} II` : tpl.name,
    initialBays: tpl.bays,
    vehicles,
    leftQueue,
    rightQueue,
  };
}
