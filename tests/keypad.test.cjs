// Simulerade tester av det stora kortet, inget skickas till något larm: node tests/keypad.test.cjs
const vm = require("node:vm"), fs = require("node:fs"), path = require("node:path"), assert = require("node:assert/strict");
let Card, timers = new Map(), id = 1;
const ctx = { HTMLElement: class { attachShadow() { return (this.shadowRoot = {}); } }, customElements: { get: () => null, define: (_, c) => { Card = c; } }, window: {},
  setTimeout: (fn, ms) => { timers.set(id, { fn, ms }); return id++; }, clearTimeout: (i) => timers.delete(i) };
const source = fs.readFileSync(path.join(__dirname, "..", "dsc-lcd-card.js"), "utf8");
vm.runInNewContext(source, ctx);
const tick = () => new Promise((r) => setImmediate(r));
const fire = (ms) => { for (const [i, t] of [...timers]) if (t.ms === ms) { timers.delete(i); t.fn(); } };
const plain = (x) => JSON.parse(JSON.stringify(x));
async function setup({ config = {}, services = ["keypad_trial"], reply } = {}) {
  timers.clear();
  const on = (b) => ({ state: b ? "on" : "off", attributes: {} });
  const states = { "binary_sensor.conn": on(true), "binary_sensor.fel": on(false), "binary_sensor.ac": on(false) }, calls = [];
  const e = (entity_id, uid, extra = {}) => ({ platform: "dsc_neo_itv2", config_entry_id: "x", entity_id, unique_id: uid, ...extra });
  const reg = [e("binary_sensor.conn", "x_connection"), e("binary_sensor.fel", "x_trouble_any"), e("binary_sensor.ac", "x_trouble_group_04")];
  for (const [n, name, zones] of [[1, "Huset", [2, 3, 7]], [2, "Garaget", [4, 13]]]) {
    const u = `x_partition_${n}`;
    reg.push(e(`alarm_control_panel.p${n}`, u, { name }));
    for (const [k, uid] of [["r", "ready"], ["m", "alarm_in_memory"], ["t", "trouble"], ["c", "chime_enabled"]]) { reg.push(e(`binary_sensor.${k}${n}`, `${u}_${uid}`)); states[`binary_sensor.${k}${n}`] = on(k === "r"); }
    states[`alarm_control_panel.p${n}`] = { state: "disarmed", attributes: { raw_status1: "0x02", supported_features: 7, is_quick_exit: false, zones } };
  }
  for (const n of [2, 3, 4, 7, 13]) { reg.push(e(`binary_sensor.z${n}`, `x_zone_${n}`)); states[`binary_sensor.z${n}`] = { state: "off", attributes: { label: `Zone ${n}  Z${n}`, zone_definition: [3, 4].includes(n) ? 0 : 1 } }; }
  const card = new Card(); card.build = () => {}; card.render = () => {};
  const hass = { connected: true, states, services: { dsc_neo_itv2: Object.fromEntries(services.map((s) => [s, {}])) }, callWS: async () => reg,
    callService: async (...a) => { calls.push(plain(a.slice(0, 4).filter((x) => x !== undefined))); if (reply) throw Error(reply); } };
  card.setConfig({ layout: "full", entity: "alarm_control_panel.p1", all_areas: false, trial_keypad: true, ...config });
  card.hass = hass; await tick(); await tick();
  return { card, states, calls, refresh: () => { card.hass = hass; }, code: (s) => { for (const c of s) card.inputKey(c); }, lines: () => [...card.view().lines].map((l) => l.trimEnd()),
    set: (n, s) => { states[`alarm_control_panel.p${n}`].state = s; card.hass = hass; }, keys: () => card.pages().map((p) => p.key) };
}
const own = { entry_id: "x", partitions: [1] };
const tests = {
  "Z saknar tvärstreck": async () => { assert.ok(source.includes("6151494543")); assert.ok(!source.includes("6159494D43")); },
  "Bortprogrammerade sektioner hoppas över i varje område": async () => {
    let t = await setup(); assert.deepEqual(plain(t.keys()), ["area-1", "zone-1-2", "zone-1-7", "trouble", "ac"]);
    t = await setup({ config: { entity: "alarm_control_panel.p2" } }); assert.deepEqual(plain(t.keys()), ["area-2", "zone-2-13", "trouble", "ac"]);
    t = await setup({ config: { entity: undefined, all_areas: true } }); assert.ok(!t.keys().some((k) => /-(3|4)$/.test(k)));
  },
  "Bortprogrammerad sektion ger ingen händelse": async () => { const t = await setup(); t.states["binary_sensor.z3"].state = "on"; t.refresh(); assert.match(t.lines()[0], /^Huset/); },
  "Triangeln lyser vid systemfel och områdesfel": async () => {
    const t = await setup(); assert.equal(t.card.view().lamps.trouble, false);
    t.states["binary_sensor.t1"].state = "on"; assert.equal(t.card.view().lamps.trouble, true);
    t.states["binary_sensor.t1"].state = "off"; t.states["binary_sensor.fel"].state = "on"; assert.equal(t.card.view().lamps.trouble, true);
  },
  "* 2 visar första felet och pilarna bläddrar runt": async () => {
    const t = await setup(), z = t.states["binary_sensor.z7"].attributes, sys = t.states["binary_sensor.fel"];
    z.is_low_battery = z.is_tamper = true; sys.state = "on"; sys.attributes = { active_groups: [{ group: 4 }, { group: 7 }, { group: 11 }] };
    t.code("*"); assert.equal(t.lines()[0], "Tryck 2"); t.code("2");
    const seen = []; for (let i = 0; i < 5; i++) { seen.push(t.lines().join("|")); t.card.turnPage(1); }
    assert.deepEqual(seen, ["Fel 1 av 4|Nätavbrott    <>", "Z7|7 Lågt batteri<>", "Z7|7 Sabotage    <>", "Fel 4 av 4|Kommunikation <>", "Fel 1 av 4|Nätavbrott    <>"]);
    t.card.turnPage(-1); t.card.turnPage(-1); assert.match(t.lines()[0], /Fel 4 av 4/);
    t.code("#"); assert.match(t.lines()[0], /^Huset/); assert.equal(t.calls.length, 0);
  },
  "* 2 utan fel, med okänd orsak och utan kontakt": async () => {
    const t = await setup(); t.code("*2"); assert.deepEqual(t.lines(), ["Inga fel", "rapporterade"]);
    t.states["binary_sensor.t1"].state = "on"; t.code("*2"); assert.deepEqual(t.lines(), ["Fel: Huset", "Orsak okänd"]); assert.match(t.card.keypadText()[2], /fysiska panelen/);
    t.states["binary_sensor.conn"].state = "off"; t.refresh(); assert.equal(t.card.fault, null); t.code("*2"); assert.equal(t.lines()[1], "Okänd status");
  },
  "Fellistan skickar aldrig något, släpper för larm och tar slut": async () => {
    const t = await setup(); t.states["binary_sensor.t1"].state = "on";
    t.code("*21234567"); await tick(); assert.equal(t.calls.length, 0); assert.ok(t.card.fault);
    t.states["binary_sensor.t1"].state = "off"; t.refresh(); assert.equal(t.lines()[0], "Inga fel"); t.card.turnPage(1); assert.equal(t.card.fault, null);
    t.states["binary_sensor.t1"].state = "on"; t.code("*2"); fire(60000); assert.equal(t.card.fault, null);
    t.code("*2"); t.set(1, "triggered"); assert.match(t.lines()[1], /LARM/);
  },
  "Fel på sektion i annat område visas inte": async () => { const t = await setup(); t.states["binary_sensor.z13"].attributes.is_tamper = true; t.code("*2"); assert.equal(t.lines()[0], "Inga fel"); },
  "* rensar fortfarande en påbörjad kod": async () => { const t = await setup(); t.code("99*1234"); await tick(); assert.equal(t.calls[0][2].code, "1234"); },
  "Felsidan stämmer med triangeln": async () => { const t = await setup(); t.states["binary_sensor.t1"].state = "on"; assert.equal(t.card.pages().find((p) => p.key === "trouble").lines[1], "Fel finns"); },
  "Kod utan lägesval tillkopplar": async () => {
    const t = await setup(); t.code("123"); assert.equal(t.calls.length, 0); assert.deepEqual(t.lines(), ["Tillkoppla", "Kod: ***"]);
    t.code("4"); await tick(); assert.deepEqual(t.calls, [["dsc_neo_itv2", "keypad_trial", { ...own, mode: "arm", code: "1234" }]]);
    assert.equal(t.lines()[1], "Skickat, väntar"); t.set(1, "arming"); assert.equal(t.card.pending, null);
  },
  "Panelen får själv avgöra hemma eller borta": async () => { for (const s of ["armed_home", "armed_away"]) { const t = await setup(); t.code("1234"); await tick(); t.set(1, s); assert.equal(t.card.pending, null); } },
  "Kod frånkopplar ett tillkopplat område": async () => {
    const t = await setup(); t.set(1, "armed_home"); t.code("1234"); await tick(); assert.equal(t.calls[0][2].mode, "disarm");
    t.set(1, "armed_home"); assert.ok(t.card.pending); t.set(1, "disarmed"); assert.equal(t.card.pending, null);
  },
  "Hemma och borta kräver kod": async () => {
    for (const k of ["home", "away"]) { const t = await setup(); t.card.functionKey(k); assert.equal(t.calls.length, 0); t.code("1234"); await tick();
      assert.deepEqual(t.calls, [["alarm_control_panel", `alarm_arm_${k}`, { code: "1234" }, { entity_id: ["alarm_control_panel.p1"] }]]); }
  },
  "Snabbutgång larmar utan kod först efter andra trycket": async () => {
    const t = await setup(); t.card.functionKey("exit"); assert.equal(t.calls.length, 0); assert.equal(t.lines()[0], "Larma utan kod?");
    t.card.functionKey("exit"); await tick(); assert.deepEqual(t.calls, [["dsc_neo_itv2", "keypad_trial", { ...own, mode: "quick" }]]);
  },
  "Frågan om larm utan kod förfaller och avbryts med #": async () => {
    for (const stop of [() => fire(6000), (t) => t.card.inputKey("#")]) { const t = await setup(); t.card.functionKey("exit"); stop(t); t.card.functionKey("exit"); await tick(); assert.equal(t.calls.length, 0); }
  },
  "Tillkopplat: snabbutgång, aldrig frånkoppling": async () => { const t = await setup(); t.set(1, "armed_away"); t.card.functionKey("exit"); await tick(); assert.deepEqual(t.calls, [["dsc_neo_itv2", "keypad_trial", { ...own, mode: "exit" }]]); },
  "Utan servertjänsten skickas inget utan kod": async () => { const t = await setup({ services: [] }); t.card.functionKey("exit"); t.card.functionKey("exit"); await tick(); assert.equal(t.calls.length, 0); assert.equal(t.lines()[1], "Ej tillgänglig"); },
  "Dörrsignal visar status men skickar inget": async () => { const t = await setup(); t.card.functionKey("chime"); await tick(); assert.equal(t.calls.length, 0); assert.deepEqual(t.lines(), ["Dörrsignal", "Av"]); },
  "Spärr vid okänd status, ej klar och bruten kontakt": async () => {
    for (const [ent, s] of [["alarm_control_panel.p1", "unknown"], ["binary_sensor.r1", "off"], ["binary_sensor.conn", "off"]]) {
      const t = await setup(); t.states[ent].state = s; t.refresh(); t.code("1234"); t.card.functionKey("exit"); t.card.functionKey("exit"); t.card.functionKey("home"); await tick(); assert.equal(t.calls.length, 0, ent);
    }
  },
  "Ändrat läge under kodinmatning avbryter": async () => { const t = await setup(); t.code("12"); t.set(1, "armed_away"); assert.equal(t.lines()[1], "Läget ändrades"); t.code("34"); await tick(); assert.equal(t.calls.length, 0); },
  "Fel kod, inget svar och dubbla kommandon": async () => {
    let t = await setup({ reply: "Wrong code" }); t.code("1234"); await tick(); assert.equal(t.lines()[1], "Fel kod");
    t = await setup(); t.code("1234"); await tick(); t.code("1234"); await tick(); assert.equal(t.calls.length, 1);
    fire(Math.max(...[...timers.values()].map((x) => x.ms))); assert.equal(t.card.pending, null); assert.equal(t.lines()[1], "Ej bekräftat!");
  },
  "Koden syns varken på kortet eller i dess egenskaper": async () => { const t = await setup(); t.code("987"); assert.ok(!JSON.stringify(Object.entries(t.card).filter(([k]) => k !== "_hass")).includes("987")); assert.ok(!t.lines().join().includes("987")); fire(Math.max(...[...timers.values()].map((x) => x.ms))); },
  "Utan trial_keypad krävs * som bekräftelse": async () => { const t = await setup({ config: { trial_keypad: false } }); t.code("1234"); await tick(); assert.equal(t.calls.length, 0); t.card.inputKey("*"); await tick(); assert.equal(t.calls[0][1], "alarm_arm_away"); },
  "Lilla kortet kan inte styra": async () => { const t = await setup({ config: { layout: "minimal" } }); t.code("1234"); t.card.functionKey("exit"); t.card.functionKey("exit"); await tick(); assert.equal(t.calls.length, 0); },
};
(async () => { let bad = 0; for (const [n, f] of Object.entries(tests)) { try { await f(); console.log("ok   " + n); } catch (e) { bad++; console.log("FEL  " + n + "\n     " + String(e.message).slice(0, 500)); } } console.log(`${Object.keys(tests).length - bad}/${Object.keys(tests).length} godkända`); process.exitCode = bad ? 1 : 0; })();
