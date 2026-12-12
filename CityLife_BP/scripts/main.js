import { world, system } from "@minecraft/server";
import { MISSIONS, getState, saveState } from "./missions.js";

const PREFIX = "!";

// --- Properties -------------------------------------------------------------
// Each property is a plot the player can buy. Coordinates are the front door.
const PROPERTIES = [];
(function generateProperties() {
  const names = [
    "Vinewood Apartment", "Downtown Loft", "Del Perro Villa", "Sandy Shores House",
    "Rockford Hills Penthouse", "Mirror Park Bungalow", "Little Seoul Flat",
    "Grove Street Home", "Burton Condo", "Hawick Townhouse"
  ];
  for (let i = 0; i < 20; i++) {
    PROPERTIES.push({
      id: i,
      name: names[i % names.length] + " #" + (i + 1),
      x: -800 + (i % 5) * 400,
      z: -800 + Math.floor(i / 5) * 400,
      price: 5000 + i * 2500,
      rent: 250 + i * 50
    });
  }
})();

function findProperty(namePart) {
  const lower = namePart.toLowerCase();
  return PROPERTIES.find(p => p.name.toLowerCase().includes(lower))
    || PROPERTIES.find(p => String(p.id) === namePart);
}

// --- HUD --------------------------------------------------------------------

function compassStrip(player, size) {
  const dirs = ["W", "NW", "N", "NE", "E", "SE", "S", "SW"];
  let yaw = (player.getRotation().yaw + 360) % 360;
  let index = Math.round(yaw / 45) % 8;
  let strip = "";
  for (let i = -(size - 1) / 2; i <= (size - 1) / 2; i++) {
    strip += dirs[(index + i + 8) % 8] + " ";
  }
  return strip.trim();
}

function missionProgress(state, player) {
  const m = state.activeMission;
  if (!m) return "No mission. !missions to list, !accept <id>";
  if (m.type === "goto") {
    const dx = m.targetX - Math.floor(player.location.x);
    const dz = m.targetZ - Math.floor(player.location.z);
    return m.title + " - " + Math.round(Math.sqrt(dx * dx + dz * dz)) + "m to target";
  }
  if (m.type === "kill") return m.title + " - kills " + state.kills + "/" + m.amount;
  if (m.type === "collect") {
    const inv = player.getComponent("minecraft:inventory");
    let count = 0;
    if (inv) {
      for (let i = 0; i < inv.container.size; i++) {
        const item = inv.container.getItem(i);
        if (item && item.typeId === m.item) count += item.amount;
      }
    }
    return m.title + " - " + count + "/" + m.amount + " " + m.item.replace("minecraft:", "");
  }
  return m.title;
}

function tickHud() {
  for (const player of world.getAllPlayers()) {
    const state = getState(player);
    const health = Math.round(player.getComponent("minecraft:health").currentValue);
    // Hunger value is not exposed by the stable Script API; the vanilla
    // hunger bar remains visible alongside this HUD.
    const line =
      "§c❤ " + health + "  §6$ " + state.money +
      "  §b" + compassStrip(player, 5) +
      "  §7XYZ " + Math.floor(player.location.x) + " " + Math.floor(player.location.y) + " " + Math.floor(player.location.z);
    player.onScreenDisplay.setActionBar(line);
    const objective = "§e" + missionProgress(state, player);
    player.onScreenDisplay.setTitle("");
    player.onScreenDisplay.setSubtitle(objective);
  }
}

system.runInterval(tickHud, 10);

// --- Mission logic ----------------------------------------------------------

function completeMission(player, state) {
  const m = state.activeMission;
  state.money += m.reward;
  state.activeMission = null;
  state.kills = 0;
  player.sendMessage("§aMission complete! §6$" + m.reward + "§a earned. Total: §6$" + state.money);
  saveState(player, state);
}

function checkGoto(player, state) {
  const m = state.activeMission;
  if (!m || m.type !== "goto") return;
  const dx = m.targetX - player.location.x;
  const dz = m.targetZ - player.location.z;
  if (Math.sqrt(dx * dx + dz * dz) < 12) completeMission(player, state);
}

world.afterEvents.playerSpawn.subscribe(({ player }) => {
  player.sendMessage("§eWelcome to City Life! §fCommands: §a!money §a!missions §a!accept <id> §a!abandon §a!buy <property> §a!sell <property> §a!home §a!sethome <property>");
});

system.runInterval(() => {
  for (const player of world.getAllPlayers()) {
    const state = getState(player);
    checkGoto(player, state);
    // Passive rent income from owned properties
    if (state.properties.length > 0) {
      state.money += state.properties.length * 10;
    }
  }
}, 20 * 60);

world.afterEvents.entityDie.subscribe(({ deadEntity, damageSource }) => {
  const killer = damageSource.damagingEntity;
  if (!killer || killer.typeId !== "minecraft:player") return;
  const state = getState(killer);
  const m = state.activeMission;
  if (!m || m.type !== "kill") return;
  if (deadEntity.matches({ families: ["monster"] })) {
    state.kills++;
    if (state.kills >= m.amount) completeMission(killer, state);
    else saveState(killer, state);
  }
});

// --- Commands ---------------------------------------------------------------

world.beforeEvents.chatSend.subscribe((event) => {
  const message = event.message;
  if (!message.startsWith(PREFIX)) return;
  event.cancel = true;
  const player = event.sender;
  const args = message.slice(PREFIX.length).trim().split(/\s+/);
  const cmd = args[0].toLowerCase();
  const state = getState(player);

  system.run(() => {
    switch (cmd) {
      case "money":
        player.sendMessage("§6Balance: $" + state.money);
        break;
      case "missions": {
        const start = state.missionIndex;
        player.sendMessage("§eMissions (you are on " + (start + 1) + "/50):");
        for (let i = start; i < Math.min(start + 5, MISSIONS.length); i++) {
          player.sendMessage(" §f" + MISSIONS[i].id + ". §7" + MISSIONS[i].description + " §6$" + MISSIONS[i].reward);
        }
        break;
      }
      case "accept": {
        const id = parseInt(args[1]);
        const m = MISSIONS.find(x => x.id === id);
        if (!m) { player.sendMessage("§cUse !missions to see mission ids."); break; }
        if (state.activeMission) { player.sendMessage("§cFinish or abandon your current mission first."); break; }
        state.activeMission = m;
        state.kills = 0;
        saveState(player, state);
        player.sendMessage("§aAccepted: §f" + m.description + " §6($" + m.reward + ")");
        break;
      }
      case "abandon":
        if (!state.activeMission) { player.sendMessage("§cNo active mission."); break; }
        state.activeMission = null;
        state.kills = 0;
        saveState(player, state);
        player.sendMessage("§7Mission abandoned.");
        break;
      case "buy": {
        const prop = findProperty(args.slice(1).join(" "));
        if (!prop) { player.sendMessage("§cProperty not found. Example: !buy 3 or !buy loft"); break; }
        if (state.properties.includes(prop.id)) { player.sendMessage("§cYou already own it."); break; }
        if (state.money < prop.price) { player.sendMessage("§cNot enough money ($" + prop.price + ")."); break; }
        state.money -= prop.price;
        state.properties.push(prop.id);
        saveState(player, state);
        player.sendMessage("§aBought §f" + prop.name + "§a for §6$" + prop.price);
        break;
      }
      case "sell": {
        const prop = findProperty(args.slice(1).join(" "));
        if (!prop || !state.properties.includes(prop.id)) { player.sendMessage("§cYou do not own that property."); break; }
        state.money += Math.floor(prop.price / 2);
        state.properties = state.properties.filter(p => p !== prop.id);
        if (state.home === prop.id) state.home = null;
        saveState(player, state);
        player.sendMessage("§aSold for §6$" + Math.floor(prop.price / 2));
        break;
      }
      case "properties": {
        if (state.properties.length === 0) { player.sendMessage("§7You own no properties."); break; }
        for (const pid of state.properties) {
          const p = PROPERTIES[pid];
          player.sendMessage(" §f" + p.id + ". " + p.name + " §7at " + p.x + ", " + p.z);
        }
        break;
      }
      case "sethome": {
        const prop = findProperty(args.slice(1).join(" "));
        if (!prop || !state.properties.includes(prop.id)) { player.sendMessage("§cSet home to a property you own."); break; }
        state.home = prop.id;
        saveState(player, state);
        player.sendMessage("§aHome set to §f" + prop.name);
        break;
      }
      case "home": {
        if (state.home === null) { player.sendMessage("§cUse !sethome <property> first."); break; }
        const p = PROPERTIES[state.home];
        player.teleport({ x: p.x, y: 100, z: p.z }, { dimension: player.dimension });
        player.sendMessage("§aTeleported home.");
        break;
      }
      default:
        player.sendMessage("§cUnknown command. Try !money, !missions, !accept <id>, !buy, !sell, !properties, !home");
    }
  });
});
