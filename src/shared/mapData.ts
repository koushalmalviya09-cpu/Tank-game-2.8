// Pure shared map bounds, spawn points, and collision obstacle lists.
// No Three.js, DOM, Node, or Math.random allowed in this module.

export type SharedMapId = 'desert' | 'alpine' | 'valley';
export type SharedTeamId = 'blue' | 'red';

export interface SharedBoxObstacle {
  id: string;
  cx: number;
  cz: number;
  hx: number;
  hz: number;
  height: number;
  kind: 'container' | 'wall' | 'shed' | 'sandbag' | 'tower';
}

export interface SpawnSlot {
  x: number;
  z: number;
  yaw: number;
}

export interface SharedMapData {
  mapId: SharedMapId;
  halfExtent: number;
  obstacles: SharedBoxObstacle[];
  spawnSlots: SpawnSlot[];
  teamSpawnBlue: SpawnSlot[];
  teamSpawnRed: SpawnSlot[];
}

export const MAP_HALF_EXTENT = 120; // Default 240x240 battlefield
export const VALLEY_HALF_EXTENT = 600; // Expansive 1200x1200 mega theater

export const DESERT_SPAWN_SLOTS: SpawnSlot[] = [
  { x: -82, z: -64, yaw: Math.PI * 0.25 },
  { x: 82, z: 64, yaw: -Math.PI * 0.75 },
  { x: 82, z: -64, yaw: -Math.PI * 0.25 },
  { x: -82, z: 64, yaw: Math.PI * 0.75 },
  { x: 0, z: -92, yaw: 0 },
  { x: 0, z: 92, yaw: Math.PI },
  { x: -92, z: 0, yaw: Math.PI * 0.5 },
  { x: 92, z: 0, yaw: -Math.PI * 0.5 },
];

export const DESERT_SPAWN_BLUE: SpawnSlot[] = [
  { x: -82, z: -56, yaw: Math.PI * 0.35 },
  { x: -82, z: 56, yaw: Math.PI * 0.65 },
  { x: -96, z: -18, yaw: Math.PI * 0.5 },
  { x: -96, z: 18, yaw: Math.PI * 0.5 },
];

export const DESERT_SPAWN_RED: SpawnSlot[] = [
  { x: 82, z: 56, yaw: -Math.PI * 0.65 },
  { x: 82, z: -56, yaw: -Math.PI * 0.35 },
  { x: 96, z: 18, yaw: -Math.PI * 0.5 },
  { x: 96, z: -18, yaw: -Math.PI * 0.5 },
];

export const ALPINE_SPAWN_SLOTS: SpawnSlot[] = [
  { x: -64, z: -88, yaw: 0.25 },
  { x: 64, z: 88, yaw: Math.PI - 0.25 },
  { x: 64, z: -88, yaw: -0.25 },
  { x: -64, z: 88, yaw: Math.PI + 0.25 },
  { x: 0, z: -92, yaw: 0 },
  { x: 0, z: 92, yaw: Math.PI },
  { x: -28, z: -78, yaw: 0.1 },
  { x: 28, z: 78, yaw: Math.PI + 0.1 },
];

export const ALPINE_SPAWN_BLUE: SpawnSlot[] = [
  { x: -64, z: -88, yaw: 0.25 },
  { x: 0, z: -92, yaw: 0 },
  { x: 64, z: -88, yaw: -0.25 },
  { x: -28, z: -78, yaw: 0.1 },
];

export const ALPINE_SPAWN_RED: SpawnSlot[] = [
  { x: 64, z: 88, yaw: Math.PI - 0.25 },
  { x: 0, z: 92, yaw: Math.PI },
  { x: -64, z: 88, yaw: Math.PI + 0.25 },
  { x: 28, z: 78, yaw: Math.PI + 0.1 },
];

export const VALLEY_SPAWN_SLOTS: SpawnSlot[] = [
  { x: -135, z: -85, yaw: Math.PI * 0.3 },
  { x: 135, z: 75, yaw: -Math.PI * 0.7 },
  { x: 135, z: -85, yaw: -Math.PI * 0.3 },
  { x: -135, z: 75, yaw: Math.PI * 0.7 },
  { x: 0, z: -175, yaw: 0 },
  { x: 0, z: 215, yaw: Math.PI },
  { x: -210, z: 0, yaw: Math.PI * 0.5 },
  { x: 210, z: 0, yaw: -Math.PI * 0.5 },
];

export const VALLEY_SPAWN_BLUE: SpawnSlot[] = [
  { x: -210, z: -48, yaw: Math.PI * 0.45 },
  { x: -210, z: 48, yaw: Math.PI * 0.55 },
  { x: -145, z: -110, yaw: Math.PI * 0.32 },
  { x: -145, z: 110, yaw: Math.PI * 0.68 },
];

export const VALLEY_SPAWN_RED: SpawnSlot[] = [
  { x: 210, z: 48, yaw: -Math.PI * 0.55 },
  { x: 210, z: -48, yaw: -Math.PI * 0.45 },
  { x: 145, z: 110, yaw: -Math.PI * 0.68 },
  { x: 145, z: -110, yaw: -Math.PI * 0.32 },
];

function boxObs(
  id: string,
  cx: number,
  cz: number,
  sx: number,
  sy: number,
  sz: number,
  kind: SharedBoxObstacle['kind'],
  yBase = 0,
): SharedBoxObstacle {
  return {
    id,
    cx,
    cz,
    hx: sx * 0.5,
    hz: sz * 0.5,
    height: yBase + sy,
    kind,
  };
}

function buildDesertObstacles(): SharedBoxObstacle[] {
  const obs: SharedBoxObstacle[] = [];

  const containers: Array<[number, number, number, number, number, number?]> = [
    [-26, -24, 14, 3.8, 4.2],
    [26, 24, 14, 3.8, 4.2],
    [-26, 26, 4.2, 3.8, 14],
    [26, -26, 4.2, 3.8, 14],
    [0, -48, 13, 3.6, 4.0],
    [0, 48, 13, 3.6, 4.0],
    [-50, 0, 4.0, 3.6, 13],
    [50, 0, 4.0, 3.6, 13],
    [-58, -42, 16, 3.8, 4.2],
    [-58, -58, 16, 3.8, 4.2],
    [-44, -68, 4.2, 3.8, 14],
    [-56, 44, 16, 3.8, 4.2],
    [-44, 64, 4.2, 3.8, 15],
    [-64, 62, 14, 3.8, 4.2],
    [56, 44, 16, 3.8, 4.2],
    [66, 62, 4.2, 3.8, 14],
    [56, -42, 16, 3.8, 4.2],
    [44, -66, 4.2, 3.8, 14],
  ];
  // Match exact indices from createDesertOutpostMap (skipping stacked yBase >= 1.5)
  const desertContWithIndices: Array<[number, number, number, number, number, number]> = [
    [0, -26, -24, 14, 3.8, 4.2],
    [2, 26, 24, 14, 3.8, 4.2],
    [4, -26, 26, 4.2, 3.8, 14],
    [5, 26, -26, 4.2, 3.8, 14],
    [6, 0, -48, 13, 3.6, 4.0],
    [7, 0, 48, 13, 3.6, 4.0],
    [8, -50, 0, 4.0, 3.6, 13],
    [9, 50, 0, 4.0, 3.6, 13],
    [10, -58, -42, 16, 3.8, 4.2],
    [11, -58, -58, 16, 3.8, 4.2],
    [12, -44, -68, 4.2, 3.8, 14],
    [13, -56, 44, 16, 3.8, 4.2],
    [14, -44, 64, 4.2, 3.8, 15],
    [15, -64, 62, 14, 3.8, 4.2],
    [16, 56, 44, 16, 3.8, 4.2],
    [17, 66, 62, 4.2, 3.8, 14],
    [18, 56, -42, 16, 3.8, 4.2],
    [19, 44, -66, 4.2, 3.8, 14],
  ];
  void containers;
  for (const [i, x, z, sx, sy, sz] of desertContWithIndices) {
    obs.push(boxObs(`cont_${i}`, x, z, sx, sy, sz, 'container'));
  }

  const walls: Array<[number, number, number, number, number]> = [
    [-14, -8, 1.5, 2.0, 10],
    [14, 8, 1.5, 2.0, 10],
    [-8, 14, 10, 2.0, 1.5],
    [8, -14, 10, 2.0, 1.5],
    [-36, -38, 11, 2.4, 1.6],
    [36, 38, 11, 2.4, 1.6],
    [38, -36, 1.6, 2.4, 11],
    [-38, 36, 1.6, 2.4, 11],
    [-72, -18, 12, 2.2, 1.6],
    [72, 18, 12, 2.2, 1.6],
    [-18, -72, 1.6, 2.2, 12],
    [18, 72, 1.6, 2.2, 12],
    [-72, 22, 1.6, 2.2, 11],
    [72, -22, 1.6, 2.2, 11],
    [-22, 72, 11, 2.2, 1.6],
    [22, -72, 11, 2.2, 1.6],
  ];
  walls.forEach(([x, z, sx, sy, sz], i) => {
    obs.push(boxObs(`wall_${i}`, x, z, sx, sy, sz, 'wall'));
  });

  const bags: Array<[number, number, number, number]> = [
    [-16, 22, 7.2, 1.7],
    [16, -22, 7.2, 1.7],
    [-22, -56, 1.7, 7.2],
    [22, 56, 1.7, 7.2],
    [-64, -18, 6.8, 1.7],
    [64, 18, 6.8, 1.7],
    [-18, 64, 1.7, 6.8],
    [18, -64, 1.7, 6.8],
  ];
  bags.forEach(([x, z, sx, sz], i) => {
    obs.push(boxObs(`bag_${i}`, x, z, sx, 1.55, sz, 'sandbag'));
  });

  obs.push(boxObs('shed_nw', -66, -72, 16, 4.8, 11, 'shed'));
  obs.push(boxObs('shed_se', 66, 72, 16, 4.8, 11, 'shed'));
  obs.push(boxObs('shed_sw', -68, 76, 14, 4.8, 9, 'shed'));
  obs.push(boxObs('shed_ne_cmd', 68, -76, 13, 4.8, 9, 'shed'));
  obs.push(boxObs('radar_base', 66, -58, 7.6, 2.4, 7.6, 'tower'));

  const wallH = 3.8;
  const edge = MAP_HALF_EXTENT + 1.5;
  obs.push(boxObs('bound_n', 0, -edge, MAP_HALF_EXTENT * 2 + 6, wallH, 3, 'wall'));
  obs.push(boxObs('bound_s', 0, edge, MAP_HALF_EXTENT * 2 + 6, wallH, 3, 'wall'));
  obs.push(boxObs('bound_w', -edge, 0, 3, wallH, MAP_HALF_EXTENT * 2 + 6, 'wall'));
  obs.push(boxObs('bound_e', edge, 0, 3, wallH, MAP_HALF_EXTENT * 2 + 6, 'wall'));

  return obs;
}

function buildAlpineObstacles(): SharedBoxObstacle[] {
  const obs: SharedBoxObstacle[] = [];
  const riverW = 24;
  const iceSpans: Array<[number, number]> = [
    [-120, -69],
    [-43, -22],
    [22, 43],
    [69, 120],
  ];
  iceSpans.forEach(([x0, x1], idx) => {
    const cx = (x0 + x1) * 0.5;
    const len = x1 - x0;
    obs.push({
      id: `alp_riv_${idx}`,
      cx,
      cz: 0,
      hx: len * 0.5,
      hz: riverW * 0.5 - 1.5,
      height: 1.35,
      kind: 'wall',
    });
  });

  const bridgeSpecs: Array<[number, number]> = [
    [-56, 26],
    [0, 44],
    [56, 26],
  ];
  bridgeSpecs.forEach(([bx, bw], idx) => {
    obs.push(boxObs(`alp_bpar_w_${idx}`, bx - bw * 0.5 + 0.9, 0, 1.8, 1.45, riverW + 8, 'wall', 0.22));
    obs.push(boxObs(`alp_bpar_e_${idx}`, bx + bw * 0.5 - 0.9, 0, 1.8, 1.45, riverW + 8, 'wall', 0.22));
  });

  obs.push({ id: 'alp_dome', cx: 36, cz: -34, hx: 9.6, hz: 9.6, height: 10.5, kind: 'shed' });
  obs.push({ id: 'alp_dome_2', cx: -36, cz: 34, hx: 9.6, hz: 9.6, height: 10.5, kind: 'shed' });

  obs.push(boxObs('alp_q_blue_w', -38, -56, 18, 4.2, 9.5, 'shed'));
  obs.push(boxObs('alp_q_blue_e', 38, -76, 18, 4.2, 9.5, 'shed'));
  obs.push(boxObs('alp_q_red_e', 38, 56, 18, 4.2, 9.5, 'shed'));
  obs.push(boxObs('alp_q_red_w', -38, 76, 18, 4.2, 9.5, 'shed'));

  const alpContainers: Array<[number, number, number, number, number, number]> = [
    [0, -28, -28, 12, 3.6, 4.2],
    [1, 28, 28, 12, 3.6, 4.2],
    [2, -76, -26, 4.2, 3.6, 13],
    [3, 76, 26, 4.2, 3.6, 13],
    [4, -76, 28, 4.2, 3.6, 12],
    [5, 76, -28, 4.2, 3.6, 12],
    [8, -16, -42, 11, 3.4, 3.8],
    [9, 16, 42, 11, 3.4, 3.8],
    [10, 18, -56, 3.8, 3.4, 11],
    [11, -18, 56, 3.8, 3.4, 11],
    [12, -88, -46, 10, 3.4, 3.8],
    [13, 88, 46, 10, 3.4, 3.8],
  ];
  for (const [i, x, z, sx, sy, sz] of alpContainers) {
    obs.push(boxObs(`alp_cont_${i}`, x, z, sx, sy, sz, 'container'));
  }

  const walls: Array<[number, number, number, number, number]> = [
    [-14, -22, 9, 2.0, 1.5],
    [14, 22, 9, 2.0, 1.5],
    [-34, -40, 1.5, 2.0, 8],
    [34, 40, 1.5, 2.0, 8],
    [-68, -44, 8, 2.1, 1.5],
    [68, 44, 8, 2.1, 1.5],
    [-68, 48, 8, 2.1, 1.5],
    [68, -48, 8, 2.1, 1.5],
  ];
  walls.forEach(([x, z, sx, sy, sz], i) => {
    obs.push(boxObs(`alp_wall_${i}`, x, z, sx, sy, sz, 'wall'));
  });

  obs.push(boxObs('radar_base', -68, -28, 7.6, 2.4, 7.6, 'tower'));

  const wallH = 4.4;
  const edge = MAP_HALF_EXTENT + 1.5;
  obs.push(boxObs('alp_bound_n', 0, -edge, MAP_HALF_EXTENT * 2 + 6, wallH, 3, 'wall'));
  obs.push(boxObs('alp_bound_s', 0, edge, MAP_HALF_EXTENT * 2 + 6, wallH, 3, 'wall'));
  obs.push(boxObs('alp_bound_w', -edge, 0, 3, wallH, MAP_HALF_EXTENT * 2 + 6, 'wall'));
  obs.push(boxObs('alp_bound_e', edge, 0, 3, wallH, MAP_HALF_EXTENT * 2 + 6, 'wall'));

  return obs;
}

function buildValleyObstacles(): SharedBoxObstacle[] {
  const obs: SharedBoxObstacle[] = [];
  const riverZ = 115;
  const riverW = 38;

  const riverSpans: Array<[number, number]> = [
    [-600, -278],
    [-242, -22],
    [22, 242],
    [278, 600],
  ];
  riverSpans.forEach(([x0, x1], idx) => {
    const cx = (x0 + x1) * 0.5;
    const len = x1 - x0;
    obs.push({
      id: `val_river_${idx}`,
      cx,
      cz: riverZ,
      hx: len * 0.5,
      hz: riverW * 0.5 - 1.5,
      height: 1.35,
      kind: 'wall',
    });
  });

  const bridgeSpecs: Array<[number, number]> = [
    [-260, 34],
    [0, 42],
    [260, 34],
  ];
  bridgeSpecs.forEach(([bx, bw], idx) => {
    obs.push(boxObs(`val_bpar_w_${idx}`, bx - bw * 0.5 + 1.1, riverZ, 2.2, 1.5, riverW + 10, 'wall', 0.25));
    obs.push(boxObs(`val_bpar_e_${idx}`, bx + bw * 0.5 - 1.1, riverZ, 2.2, 1.5, riverW + 10, 'wall', 0.25));
  });

  const citadelWalls: Array<[number, number, number, number, number]> = [
    [-26, -14, 1.8, 2.5, 14],
    [26, 14, 1.8, 2.5, 14],
    [-14, 26, 14, 2.5, 1.8],
    [14, -26, 14, 2.5, 1.8],
    [-38, -36, 12, 2.6, 1.8],
    [38, 36, 12, 2.6, 1.8],
    [38, -36, 1.8, 2.6, 12],
    [-38, 36, 1.8, 2.6, 12],
  ];
  citadelWalls.forEach(([x, z, sx, sy, sz], i) => {
    obs.push(boxObs(`val_cit_w_${i}`, x, z, sx, sy, sz, 'wall'));
  });

  const watchOffsets: Array<[number, number]> = [
    [-46, -46],
    [46, -46],
    [-46, 46],
    [46, 46],
  ];
  watchOffsets.forEach(([wx, wz], i) => {
    obs.push(boxObs(`val_cit_tw_${i}`, wx, wz, 7.5, 11, 7.5, 'tower'));
  });

  obs.push(boxObs('radar_base', 20, -20, 7.6, 2.4, 7.6, 'tower'));
  obs.push(boxObs('val_hangar_1', -358, -110, 34, 11, 24, 'shed'));
  obs.push(boxObs('val_hangar_2', -358, -210, 34, 11, 24, 'shed'));
  obs.push(boxObs('val_atc_base', -348, -32, 12, 18, 12, 'tower'));

  const silos: Array<[number, number, number, number]> = [
    [300, -100, 15, 22],
    [352, -100, 15, 22],
    [300, -155, 17, 25],
    [356, -155, 15, 20],
    [300, -210, 14, 18],
    [352, -210, 18, 26],
  ];
  silos.forEach(([sx, sz, rad, h], i) => {
    obs.push({
      id: `val_silo_${i}`,
      cx: sx,
      cz: sz,
      hx: rad * 0.88,
      hz: rad * 0.88,
      height: h,
      kind: 'tower',
    });
  });

  obs.push(boxObs('val_ref_cont_1', 265, -215, 16, 4.2, 5.2, 'container'));
  obs.push(boxObs('val_ref_wall_1', 274, -84, 2.0, 2.8, 22, 'wall'));
  obs.push(boxObs('val_ref_wall_2', 394, -155, 2.4, 3.2, 160, 'wall'));

  const turbineXs = [-350, -210, -70, 70, 210, 350];
  turbineXs.forEach((tx, idx) => {
    obs.push(boxObs(`val_wt_pad_${idx}`, tx, -385, 9.5, 1.8, 9.5, 'wall'));
  });

  const harborStacks: Array<[number, number, number, number, number, number]> = [
    [0, -150, 330, 18, 4.4, 5.2],
    [2, -188, 330, 18, 4.4, 5.2],
    [3, -228, 330, 18, 4.4, 5.2],
    [5, -150, 375, 18, 4.4, 5.2],
    [6, -190, 375, 18, 4.4, 5.2],
    [7, -232, 375, 18, 4.4, 5.2],
    [8, -112, 352, 5.2, 4.4, 18],
    [9, 155, 330, 18, 4.4, 5.2],
    [11, 195, 330, 18, 4.4, 5.2],
    [12, 235, 330, 18, 4.4, 5.2],
    [13, 155, 375, 18, 4.4, 5.2],
    [14, 195, 375, 18, 4.4, 5.2],
    [16, 235, 375, 18, 4.4, 5.2],
    [17, 118, 352, 5.2, 4.4, 18],
  ];
  for (const [i, x, z, sx, sy, sz] of harborStacks) {
    obs.push(boxObs(`val_harb_${i}`, x, z, sx, sy, sz, 'container'));
  }

  const outposts: Array<[number, number]> = [
    [-415, -360],
    [415, -360],
    [-415, 220],
    [415, 220],
    [-125, -245],
    [125, -245],
    [-125, 215],
    [125, 215],
  ];
  outposts.forEach(([ox, oz], i) => {
    obs.push(boxObs(`val_out_a_${i}`, ox, oz, 16, 4.0, 4.8, 'container'));
    obs.push(boxObs(`val_out_b_${i}`, ox + 12, oz + 12, 4.8, 4.0, 14, 'wall'));
  });

  obs.push({ id: 'val_plane', cx: -295, cz: -210, hx: 14, hz: 14, height: 8, kind: 'shed' });
  obs.push({ id: 'val_cool_tower', cx: 378, cz: -78, hx: 14.5, hz: 14.5, height: 32, kind: 'tower' });

  const wrecks: Array<[number, number]> = [
    [-76, -34],
    [82, 48],
    [-168, 42],
    [164, -46],
    [-124, 178],
    [138, 176],
    [-335, 62],
    [332, 68],
  ];
  wrecks.forEach(([wx, wz], i) => {
    obs.push({ id: `val_wreck_${i}`, cx: wx, cz: wz, hx: 2.5, hz: 2.5, height: 2.2, kind: 'wall' });
  });

  const tents: Array<[number, number]> = [
    [-198, -205],
    [-198, -182],
    [-222, -205],
    [-415, -332],
    [415, -332],
    [-415, 248],
    [415, 248],
  ];
  tents.forEach(([tx, tz], i) => {
    obs.push({ id: `val_tent_${i}`, cx: tx, cz: tz, hx: 5.5, hz: 3.4, height: 3.5, kind: 'shed' });
  });

  const trailers: Array<[number, number]> = [
    [-132, 304],
    [132, 304],
    [-268, 304],
    [268, 304],
  ];
  trailers.forEach(([tx, tz], i) => {
    obs.push(boxObs(`val_trailer_${i}`, tx, tz, 13, 2.2, 4.2, 'container'));
    obs.push(boxObs(`val_booth_${i}`, tx + 11, tz - 1.5, 3.4, 3.2, 3.4, 'shed'));
  });

  const edge = VALLEY_HALF_EXTENT + 1.5;
  obs.push(boxObs('val_bound_n', 0, -edge, VALLEY_HALF_EXTENT * 2 + 8, 6.5, 3, 'wall'));
  obs.push(boxObs('val_bound_s', 0, edge, VALLEY_HALF_EXTENT * 2 + 8, 6.5, 3, 'wall'));
  obs.push(boxObs('val_bound_w', -edge, 0, 3, 6.5, VALLEY_HALF_EXTENT * 2 + 8, 'wall'));
  obs.push(boxObs('val_bound_e', edge, 0, 3, 6.5, VALLEY_HALF_EXTENT * 2 + 8, 'wall'));

  return obs;
}

export const DESERT_OBSTACLES: SharedBoxObstacle[] = buildDesertObstacles();
export const ALPINE_OBSTACLES: SharedBoxObstacle[] = buildAlpineObstacles();
export const VALLEY_OBSTACLES: SharedBoxObstacle[] = buildValleyObstacles();

const MAP_DATA_BY_ID: Record<SharedMapId, SharedMapData> = {
  desert: {
    mapId: 'desert',
    halfExtent: MAP_HALF_EXTENT,
    obstacles: DESERT_OBSTACLES,
    spawnSlots: DESERT_SPAWN_SLOTS,
    teamSpawnBlue: DESERT_SPAWN_BLUE,
    teamSpawnRed: DESERT_SPAWN_RED,
  },
  alpine: {
    mapId: 'alpine',
    halfExtent: MAP_HALF_EXTENT,
    obstacles: ALPINE_OBSTACLES,
    spawnSlots: ALPINE_SPAWN_SLOTS,
    teamSpawnBlue: ALPINE_SPAWN_BLUE,
    teamSpawnRed: ALPINE_SPAWN_RED,
  },
  valley: {
    mapId: 'valley',
    halfExtent: VALLEY_HALF_EXTENT,
    obstacles: VALLEY_OBSTACLES,
    spawnSlots: VALLEY_SPAWN_SLOTS,
    teamSpawnBlue: VALLEY_SPAWN_BLUE,
    teamSpawnRed: VALLEY_SPAWN_RED,
  },
};

export function getMapData(mapId: SharedMapId): SharedMapData {
  return MAP_DATA_BY_ID[mapId] || MAP_DATA_BY_ID.desert;
}

export function spawnSlotsForMap(mapId: SharedMapId): SpawnSlot[] {
  return getMapData(mapId).spawnSlots;
}

export function teamSpawnSlotsForMap(mapId: SharedMapId, team: SharedTeamId): SpawnSlot[] {
  const data = getMapData(mapId);
  return team === 'blue' ? data.teamSpawnBlue : data.teamSpawnRed;
}
