const { test } = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const elements = new Map();
let timer = 0;
const context = vm.createContext({
  HTMLElement: class { attachShadow() {} },
  window: {},
  customElements: {
    get: (name) => elements.get(name),
    define: (name, value) => elements.set(name, value),
  },
  setTimeout: () => ++timer,
  clearTimeout: () => {},
});
vm.runInContext(fs.readFileSync(path.join(__dirname, "../dsc-lcd-card.js"), "utf8"), context);
const Card = elements.get("dsc-lcd-card");
// Exercise the installed class and its actual configuration/state entry
// points, stubbing only DOM rendering and timers. No live alarm access.
Card.prototype.build = function () {};
Card.prototype.render = function () {};

const AREA1 = "alarm_control_panel.area_1";
const AREA2 = "alarm_control_panel.area_2";
const state = (state, attributes = {}) => ({ state, attributes });
function fixture(zones1 = [1, 3], zones2 = [2, 3]) {
  const registry = [];
  const states = {};
  const add = (entity_id, unique_id, value, name) => {
    registry.push({ entity_id, unique_id, platform: "dsc_neo_itv2", config_entry_id: "panel_a", name });
    states[entity_id] = value;
  };
  add(AREA1, "panel_a_partition_1", state("disarmed", { raw_status1: "0x02", zones: zones1 }), "Område 1");
  add(AREA2, "panel_a_partition_2", state("disarmed", { raw_status1: "0x02", zones: zones2 }), "Område 2");
  add("binary_sensor.connection", "panel_a_connection", state("on"));
  add("binary_sensor.ready1", "panel_a_partition_1_ready", state("on"));
  add("binary_sensor.ready2", "panel_a_partition_2_ready", state("on"));
  add("binary_sensor.trouble", "panel_a_trouble_any", state("off"));
  add("binary_sensor.ac", "panel_a_trouble_group_04", state("off"));
  for (let n = 1; n <= 4; n++) add("binary_sensor.zone_" + n, "panel_a_zone_" + n, state("off", { label: "Zone " + n + " Test" + n }));
  const hass = { connected: true, states, callWS: async () => registry };
  return hass;
}
async function card(hass, config) {
  const c = new Card();
  c.setConfig({ type: "custom:dsc-lcd-card", ...config });
  c.hass = hass;
  await new Promise(setImmediate);
  return c;
}
const zones = (card) => Array.from(card.pages().filter((p) => p.zone).map((p) => p.zone));
const openZone = (hass, num, on) => {
  hass.states["binary_sensor.zone_" + num].state = on ? "on" : "off";
};

test("selected area includes its own and shared zones only", async () => {
  const hass = fixture();
  const a = await card(hass, { entity: AREA1 });
  const b = await card(hass, { entity: AREA2 });
  assert.deepEqual(zones(a), [1, 3]);
  assert.deepEqual(zones(b), [2, 3]);
  assert.equal(a.pages()[0].key, "area-1");
  assert.equal(b.pages()[0].key, "area-2");
  assert(!a.pages().some((p) => p.key === "area-2"));
  assert(!b.pages().some((p) => p.key === "area-1"));
  for (const c of [a, b]) assert(c.pages().some((p) => p.key === "trouble") && c.pages().some((p) => p.key === "ac"));
  // unrelated zone stays out of page list, doesn't reset manual paging or trigger rotation
  a.turnPage(1);
  const initialPage = a.page.key;
  openZone(hass, 2, true);
  a.hass = hass;
  b.hass = hass;
  assert.equal(a.event, null);
  assert.equal(a.page.key, initialPage);
  assert.equal(b.event, 2);
  assert.equal(b.pages()[b.restIndex(b.pages())].zone, 2);

  // shared zone generates an event on each card and rotates on both
  openZone(hass, 3, true);
  a.hass = hass;
  b.hass = hass;
  assert.equal(a.event, 3);
  assert.equal(b.event, 3);
  a.event = b.event = null;
  a.page = b.page = null;
  assert.deepEqual(Array.from(a.rotation(a.pages()).map((p) => p.key)), ["area-1", "zone-1-3"]);
  assert.deepEqual(Array.from(b.rotation(b.pages()).map((p) => p.key)), ["area-2", "zone-2-2", "zone-2-3"]);
  // Unassigned zone must not generate events in either scoped card.
  openZone(hass, 4, true);
  a.hass = b.hass = hass;
  assert.equal(a.event, null);
  assert.equal(b.event, null);
});
test("status and alarm follow the selected area; reassignments clear stale events", async () => {
  const hass = fixture();
  const a = await card(hass, { entity: AREA1 });
  const b = await card(hass, { entity: AREA2 });
  hass.states[AREA2].state = "triggered";
  a.hass = b.hass = hass;
  assert.equal(a.view().alarm, false);
  assert.equal(b.view().alarm, true);
  hass.states[AREA2].state = "disarmed";
  openZone(hass, 3, true);
  a.hass = b.hass = hass;
  assert.equal(a.event, 3);
  hass.states[AREA1].attributes.zones = [1];
  a.hass = hass;
  assert.equal(a.event, null);
  assert.deepEqual(zones(a), [1]);
});
test("unknown and ambiguous memberships fail closed in scoped cards", async () => {
  const hass = fixture([1, 2, 3, 4], []);
  const a = await card(hass, { entity: AREA1 });
  const b = await card(hass, { entity: AREA2 });
  assert.deepEqual(zones(a), []);
  assert.deepEqual(zones(b), []);
  assert(a.pages().some((p) => p.key === "membership-unknown"));
  hass.states[AREA1].attributes.zones = [1, 3];
  hass.states[AREA2].attributes.zones = [2, 3];
  a.hass = b.hass = hass;
  assert.deepEqual(zones(a), [1, 3]);
  assert.deepEqual(zones(b), [2, 3]);
  const absent = fixture();
  delete absent.states[AREA1].attributes.zones;
  const c = await card(absent, { entity: AREA1 });
  assert.deepEqual(zones(c), []);
  assert(c.pages().some((p) => p.key === "membership-unknown"));
});
test("old full-panel view stays available", async () => {
  const hass = fixture();
  for (const cfg of [{}, { entity: AREA2, all_areas: true }]) {
    const c = await card(hass, cfg);
    assert.deepEqual(zones(c), [1, 3, 2, 3, 4]);
    assert(c.pages().some((p) => p.key === "area-1"));
    assert(c.pages().some((p) => p.key === "area-2"));
  }
  assert.equal(Card.getConfigForm().schema[0].name, "entity");
});

test("full keypad confirms before sending only the selected alarm targets", async () => {
  const hass = fixture();
  for (const id of [AREA1, AREA2]) hass.states[id].attributes.supported_features = 7;
  const calls = [];
  hass.callService = async (...args) => { calls.push(args); };
  const single = await card(hass, { entity: AREA2, layout: "full" });
  single.inputKey("1"); single.inputKey("2"); single.inputKey("3"); single.inputKey("4");
  single.selectAction("away");
  assert.equal(calls.length, 0);
  assert.deepEqual(Array.from(single.confirmAction.targets), [AREA2]);
  await single.commitAction();
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], "alarm_control_panel");
  assert.equal(calls[0][1], "alarm_arm_away");
  assert.equal(calls[0][2].code, "1234"); // synthetic test code only
  assert.deepEqual(Array.from(calls[0][3].entity_id), [AREA2]);
  assert.equal(single.pin, "");
  hass.states[AREA2].state = "armed_away";
  single.hass = hass;
  assert.equal(single.pending, null);

  const global = await card(hass, { entity: AREA1, all_areas: true, layout: "full" });
  hass.states[AREA1].state = "armed_away";
  global.hass = hass;
  for (const k of "567890") global.inputKey(k);
  global.inputKey("#");
  assert.deepEqual(Array.from(global.confirmAction.targets), [AREA1, AREA2]);
  await global.commitAction();
  assert.equal(calls[1][1], "alarm_disarm");
  assert.deepEqual(Array.from(calls[1][3].entity_id), [AREA1, AREA2]);
  hass.states[AREA1].state = "disarmed";
  global.hass = hass;
  assert(global.pending, "partial status must not indicate success");
  hass.states[AREA2].state = "disarmed";
  global.hass = hass;
  assert.equal(global.pending, null);
});
test("minimal, preview, offline, cancelled and changed status never send commands", async () => {
  const hass = fixture();
  for (const id of [AREA1, AREA2]) hass.states[id].attributes.supported_features = 7;
  let calls = 0; hass.callService = async () => { calls++; };
  const min = await card(hass, {});
  for (const k of "1234") min.inputKey(k);
  min.selectAction("away"); await min.commitAction();
  assert.equal(calls, 0);
  const c = await card(hass, { layout: "full" });
  c.preview = true;
  for (const k of "1234") c.inputKey(k);
  c.selectAction("away"); await c.commitAction();
  assert.equal(calls, 0);
  c.preview = false;
  for (const k of "1234") c.inputKey(k);
  c.selectAction("away"); assert(c.confirmAction);
  c.cancelAction(); await c.commitAction(); assert.equal(calls, 0);
  for (const k of "1234") c.inputKey(k);
  c.selectAction("away"); assert(c.confirmAction);
  hass.states["binary_sensor.ready2"].state = "off";
  c.hass = hass;
  await c.commitAction(); assert.equal(calls, 0);
  hass.states["binary_sensor.ready2"].state = "on";
  for (const k of "1234") c.inputKey(k);
  c.selectAction("away");
  hass.states["binary_sensor.connection"].state = "off";
  c.hass = hass;
  assert.equal(c.pin, ""); assert.equal(c.confirmAction, null);
  await c.commitAction(); assert.equal(calls, 0);
});
