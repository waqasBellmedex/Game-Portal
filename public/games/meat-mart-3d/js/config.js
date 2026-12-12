/**
 * Central configuration for Egg Farm Mart 3D.
 * Story flow:
 *  1) Pick Eggs from Coop -> Sell ONLY Eggs at Sell Counter ($20 each)
 *  2) Hire Egg Seller ($100) right beside Sell Counter to auto-sell counter eggs
 *  3) Unlock Corn Land ($120) in bottom-left corner -> Cut Corn & drop on Feed Hens pad
 *  4) Hire Corn Worker ($150) right next to Corn Land to auto-cut Corn & feed Hens
 *  5) Unlock Auto Egg Belt ($300) to carry Eggs from Coop to Sell Counter automatically
 *  6) Upgrade Carry +2 ($80+) and Golden Eggs ($450, 2x value)
 */
export const GAME_CONFIG = {
  slug: "meat-mart-3d",
  title: "Egg Farm Mart 3D",
  startingCash: 0,
  worldBounds: { minX: -14.0, maxX: 14.0, minZ: -11.5, maxZ: 11.5 },
  camera: {
    fov: 45,
    offset: { x: 0, y: 14.2, z: 12.8 },
    lookOffset: { x: 0, y: 0.4, z: 0.2 },
    followLerp: 7.0,
  },
  player: {
    baseSpeed: 7.2,
    baseCapacity: 4,
    spawn: { x: 0, z: 0.5 },
  },
  egg: {
    basePrice: 20,
    goldenPrice: 40,
    layIntervalSec: 1.7,
    maxCoopStock: 8,
    maxCounterStock: 10,
    starterFeed: 10,
    maxFeed: 30,
    feedPerCorn: 3,
  },
  coop: {
    pos: { x: -7.8, z: -5.0 },
    rotationY: 0.2,
    eggPad: { x: -2.2, z: -3.8 },
    eggStackPos: { x: -4.1, z: -4.2 },
    feedPad: { x: -7.8, z: -0.4 },
    chickenCount: 4,
  },
  cornField: {
    cost: 120,
    pos: { x: -9.8, z: 7.2 },
    unlockPad: { x: -5.4, z: 6.2 },
    regrowSec: 2.0,
    harvestRadius: 1.35,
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
    pos: { x: 7.2, z: -2.2 },
    rotationY: -Math.PI / 2,
    counterPad: { x: 3.4, z: -2.2 },
    sellerPos: { x: 5.7, z: -2.2 },
    queueSlots: [
      { x: 7.2, z: 1.2 },
      { x: 7.2, z: 3.0 },
      { x: 7.2, z: 4.8 },
    ],
  },
  upgrades: {
    seller: {
      id: "seller",
      title: "EGG SELLER",
      cost: 100,
      pad: { x: 4.2, z: 1.8 },
    },
    farmHelper: {
      id: "farmHelper",
      title: "CORN WORKER",
      cost: 150,
      pad: { x: -4.2, z: 8.6 },
    },
    autoBelt: {
      id: "autoBelt",
      title: "AUTO BELT",
      cost: 300,
      pad: { x: 0.6, z: -3.0 },
      transferSec: 1.1,
    },
    carry: {
      id: "carry",
      title: "CARRY +2",
      baseCost: 80,
      costStep: 80,
      maxLevel: 4,
      pad: { x: 0.4, z: 6.2 },
    },
    goldenEggs: {
      id: "goldenEggs",
      title: "GOLD EGGS",
      cost: 450,
      pad: { x: 3.4, z: -7.2 },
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
