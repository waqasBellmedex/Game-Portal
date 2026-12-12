/**
 * Central configuration for Egg Farm Mart 3D.
 * Story progression:
 *  1) Collect Eggs from Coop -> Sell at Counter
 *  2) Hire Seller ($100) to sell stacked eggs automatically
 *  3) Unlock Corn Field ($120) -> Cut Corn & Feed Hens
 *  4) Hire Farm Helper ($200) to cut Corn & feed Hens automatically
 *  5) Unlock Auto Egg Belt ($320) to carry Eggs from Coop to Counter automatically
 *  6) Upgrade Carry Capacity & Golden Eggs ($450)
 */
export const GAME_CONFIG = {
  slug: "meat-mart-3d",
  title: "Egg Farm Mart 3D",
  startingCash: 0,
  worldBounds: { minX: -14.0, maxX: 14.0, minZ: -11.5, maxZ: 11.5 },
  camera: {
    fov: 44,
    offset: { x: 0, y: 13.4, z: 12.2 },
    lookOffset: { x: 0, y: 0.5, z: -0.5 },
    followLerp: 7.0,
  },
  player: {
    baseSpeed: 7.0,
    baseCapacity: 4,
    spawn: { x: -0.2, z: 0.6 },
  },
  egg: {
    basePrice: 20,
    goldenPrice: 40,
    layIntervalSec: 1.8,
    maxCoopStock: 6,
    maxCounterStock: 8,
    starterFeed: 10,
    maxFeed: 12,
    feedPerCorn: 4,
  },
  coop: {
    pos: { x: -7.5, z: -4.2 },
    rotationY: 0.25,
    eggPad: { x: -2.8, z: -2.2 },
    eggStackPos: { x: -4.4, z: -3.2 },
    feedPad: { x: -7.5, z: 0.4 },
    chickenCount: 4,
  },
  cornField: {
    cost: 120,
    pos: { x: -7.5, z: 5.5 },
    unlockPad: { x: -3.8, z: 4.5 },
    regrowSec: 2.2,
    harvestRadius: 1.4,
    plotOffsets: [
      { x: -1.8, z: -1.8 },
      { x: 0, z: -1.8 },
      { x: 1.8, z: -1.8 },
      { x: -1.8, z: 0 },
      { x: 0, z: 0 },
      { x: 1.8, z: 0 },
      { x: -1.8, z: 1.8 },
      { x: 0, z: 1.8 },
      { x: 1.8, z: 1.8 },
    ],
  },
  sellCounter: {
    pos: { x: 6.4, z: -1.4 },
    rotationY: -Math.PI / 2,
    counterPad: { x: 2.7, z: -1.4 },
    sellerPos: { x: 5.0, z: -1.4 },
    queueSlots: [
      { x: 6.4, z: 2.0 },
      { x: 6.4, z: 3.8 },
      { x: 6.4, z: 5.6 },
    ],
  },
  upgrades: {
    seller: {
      id: "seller",
      title: "SELLER",
      cost: 100,
      pad: { x: 2.7, z: 2.3 },
    },
    farmHelper: {
      id: "farmHelper",
      title: "CROP HELPER",
      cost: 200,
      pad: { x: -1.2, z: 2.3 },
    },
    autoBelt: {
      id: "autoBelt",
      title: "EGG BELT",
      cost: 320,
      pad: { x: 0.0, z: -2.2 },
      transferSec: 1.15,
    },
    carry: {
      id: "carry",
      title: "CARRY +2",
      baseCost: 80,
      costStep: 80,
      maxLevel: 4,
      pad: { x: -0.2, z: 5.2 },
    },
    goldenEggs: {
      id: "goldenEggs",
      title: "GOLD EGGS",
      cost: 450,
      pad: { x: 3.4, z: -6.8 },
    },
  },
  models: {
    player: { url: "assets/models/player.glb", height: 1.95 },
    customer: { url: "assets/models/customer.glb", height: 1.9 },
    seller: { url: "assets/models/helper.glb", height: 1.85 },
    helper: { url: "assets/models/customer.glb", height: 1.85 },
    chicken: { url: "assets/models/chicken.glb", height: 0.7 },
    market_stand: { url: "assets/models/market_stand.glb", height: 3.1 },
    coop: { url: "assets/models/coop.glb", height: 3.1 },
    corn: { url: "assets/models/corn.glb", height: 1.45 },
    plot: { url: "assets/models/plot.glb", height: 0.22 },
    pine: { url: "assets/models/pine.glb", height: 4.2 },
    apple_tree: { url: "assets/models/apple_tree.glb", height: 4.0 },
  },
};
