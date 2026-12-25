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
