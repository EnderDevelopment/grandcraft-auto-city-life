import { world } from "@minecraft/server";

// Generate the 50 missions programmatically from templates so every mission
// has a real objective, target coordinates, and reward.
export const MISSIONS = [];

const templates = [
  { type: "goto", label: "Deliver the package to %x%, %z%", reward: 250 },
  { type: "goto", label: "Meet the contact at %x%, %z%", reward: 400 },
  { type: "goto", label: "Scout the site at %x%, %z%", reward: 300 },
  { type: "kill", label: "Take out %n% hostile mobs", reward: 500 },
  { type: "kill", label: "Clear %n% hostile mobs from the streets", reward: 650 },
  { type: "collect", label: "Collect %n% iron ingots", reward: 350 },
  { type: "collect", label: "Collect %n% gold ingots", reward: 450 },
  { type: "collect", label: "Gather %n% diamonds", reward: 800 },
  { type: "goto", label: "Patrol the block around %x%, %z%", reward: 200 },
  { type: "collect", label: "Recover %n% emeralds for the buyer", reward: 550 }
];

const quadrants = [
  [-1200, -1200], [1200, -1200], [-1200, 1200], [1200, 1200], [0, 0]
];

let id = 1;
for (let i = 0; i < 50; i++) {
  const t = templates[i % templates.length];
  const q = quadrants[Math.floor(i / 10) % quadrants.length];
  const jitter = ((i * 137) % 900) - 450;
  const x = q[0] + jitter;
  const z = q[1] + (((i * 271) % 800) - 400);
  const mission = {
    id: id,
    title: "Mission " + id,
    type: t.type,
    reward: t.reward + i * 25,
    targetX: t.type === "goto" ? x : undefined,
    targetZ: t.type === "goto" ? z : undefined,
    amount: t.type === "kill" ? 3 + (i % 5) : (t.type === "collect" ? 4 + (i % 8) : undefined),
    item: t.type === "collect" ? ["minecraft:iron_ingot", "minecraft:gold_ingot", "minecraft:diamond", "minecraft:emerald"][i % 4] : undefined,
    description: t.label
      .replace("%x%", String(x))
      .replace("%z%", String(z))
      .replace("%n%", String(t.type === "kill" ? 3 + (i % 5) : 4 + (i % 8)))
  };
  MISSIONS.push(mission);
  id++;
}

// --- Player state -----------------------------------------------------------

export function newPlayerState() {
  return {
    money: 500,
    missionIndex: 0,          // next mission to accept
    activeMission: null,      // mission object while in progress
    kills: 0,                 // progress toward a kill mission
    properties: [],           // ids of owned properties
    home: null                // property id used as home
  };
}

export function getState(player) {
  const key = "citylife:" + player.id;
  let raw = world.getDynamicProperty(key);
  let state;
  if (typeof raw === "string") {
    state = JSON.parse(raw);
  } else {
    state = newPlayerState();
    world.setDynamicProperty(key, JSON.stringify(state));
  }
  return state;
}

export function saveState(player, state) {
  world.setDynamicProperty("citylife:" + player.id, JSON.stringify(state));
}
