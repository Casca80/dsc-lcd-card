/* DSC LCD-kort för Home Assistant, v1.3.0. Inga externa beroenden.
 *
 * Visar status för alla larmområden och sektioner från integrationen dsc_neo_itv2.
 * Minimal visar status. Full använder Home Assistants larmtjänster med kod och bekräftelse.
 */
(() => {
  "use strict";

  // ---------- LCD-teckensnitt: 5 kolumner per tecken, lägsta biten överst ----------
  const ASCII =
    "0000000000 00005F0000 0007000700 147F147F14 242A7F2A12 2313086462 3649562050 0008070300 " +
    "001C224100 0041221C00 2A1C7F1C2A 08083E0808 0080703000 0808080808 0000606000 2010080402 " +
    "3E5149453E 00427F4000 7249494946 2141494D33 1814127F10 2745454539 3C4A494931 4121110907 " +
    "3649494936 464949291E 0000140000 0040340000 0008142241 1414141414 0041221408 0201590906 " +
    "3E415D594E 7C1211127C 7F49494936 3E41414122 7F4141413E 7F49494941 7F09090901 3E41415173 " +
    "7F0808087F 00417F4100 2040413F01 7F08142241 7F40404040 7F021C027F 7F0408107F 3E4141413E " +
    "7F09090906 3E4151215E 7F09192946 2649494932 03017F0103 3F4040403F 1F2040201F 3F4038403F " +
    "6314081463 0304780403 6159494D43 007F414141 0204081020 004141417F 0402010204 4040404040 " +
    "0003070800 2054547840 7F28444438 3844444428 384444287F 3854545418 00087E0902 18A4A49C78 " +
    "7F08040478 00447D4000 2040403D00 7F10284400 00417F4000 7C04780478 7C08040478 3844444438 " +
    "FC18242418 18242418FC 7C08040408 4854545424 04043F4424 3C4040207C 1C2040201C 3C4030403C " +
    "4428102844 4C9090907C 4464544C44";
  const FONT = {};
  const addGlyph = (ch, hex) => { FONT[ch] = hex.match(/../g).map((h) => parseInt(h, 16)); };
  ASCII.split(" ").forEach((hex, i) => addGlyph(String.fromCharCode(32 + i), hex));
  Object.entries({ "å": "2056557A40", "ä": "2055547940", "ö": "3845444538", "Å": "7814151478",
    "Ä": "7815141578", "Ö": "3C4342433C", "é": "3854565518" }).forEach(([c, h]) => addGlyph(c, h));

  const COLS = 16, ROW_PITCH = 10.4, DOT_H = 1.08;
  const fit = (text, width = COLS) => String(text ?? "").slice(0, width).padEnd(width, " ");
  const lcdPath = (lines) => {
    let d = "";
    lines.forEach((line, row) => [...line].forEach((ch, col) => {
      (FONT[ch] || FONT["?"]).forEach((bits, x) => {
        for (let y = 0; y < 8; y++) {
          if (bits >> y & 1) d += `M${col * 6 + x} ${(row * ROW_PITCH + y * DOT_H).toFixed(2)}h.9v.98h-.9z`;
        }
      });
    }));
    return d;
  };

  const STATUS = {
    disarmed: "Frånkopplat", armed_home: "Skalskydd på", armed_away: "Tillkopplat", armed_night: "Nattläge på",
    arming: "Utpassering", pending: "Inpassering", triggered: "*** LARM ***", disarming: "Frånkopplar",
  };
  const IDLE_TIME = 60000, RETRY_TIME = 30000, EVENT_TIME = 10000, ROTATE_TIME = 3000;
  const PIN_TIME = 25000, REQUEST_TIME = 60000;
  const ACTIONS = {
    home: { service: "alarm_arm_home", label: "Skalskydd", state: "armed_home", feature: 1 },
    away: { service: "alarm_arm_away", label: "Tillkoppla", state: "armed_away", feature: 2 },
    disarm: { service: "alarm_disarm", label: "Frånkoppla", state: "disarmed", feature: 0 },
  };
  const arrow = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;

  // Driftindikationer, uppifrån och ned som på manöverpanelen
  const LAMPS = { ready: "Klar", armed: "Tillkopplat", trouble: "Fel", ac: "Nätspänning" };
  const LAMP_ICONS = {
    ready: '<path fill="currentColor" stroke="none" d="M4.200 10.600c.9-1.300 3.100-1.200 3.800.2l1.200 3.300C11.700 9.800 15.500 5.300 20 2.600c1-.5 1.900.4 1.200 1.300C16.600 9 13.700 14 11.600 20c-.7 1.900-3.500 1.900-4.300 0-1.500-3.300-2.500-5.600-3.200-7.900-.1-.6-.2-1.100.1-1.500z"/>',
    armed: '<path fill="currentColor" stroke="none" fill-rule="evenodd" d="M5 10.500h14V21H5zM12 13.200a1.600 1.600 0 0 0-.8 3V18.600h1.600V16.200a1.600 1.600 0 0 0-.8-3z"/><path d="M8 10.500V7.200a4 4 0 0 1 8 0v3.300" stroke-width="2.300"/>',
    trouble: '<path fill="currentColor" stroke="currentColor" stroke-width="1.500" fill-rule="evenodd" d="M12 3.500 21.500 20h-19zM10 8.300l.5 6.700h3l.5-6.700zM10.200 15.900v2.900h3.600v-2.900z"/>',
    ac: '<circle cx="12" cy="12" r="9.200" stroke-width="2.200"/><path d="M7 12.800c1.500-3.600 3.500-3.600 5-.8s3.500 2.800 5-.8" stroke-width="2.200"/>',
  };

  const CSS = `
    :host{display:block}
    ha-card{display:block;padding:14px 12px}
    .row{display:flex;align-items:center;gap:12px;max-width:680px;margin:0 auto}
    .lcd{flex:1;min-width:0;box-sizing:border-box;padding:5.5% 4%;border:2px solid #2a6d97;border-radius:9px;
      background:radial-gradient(ellipse at 50% 45%,#14a9ec,#079de2 65%,#0291d6);box-shadow:inset 0 3px 8px #00406a88;transition:filter .3s}
    .lcd svg{display:block;width:100%;height:auto;overflow:visible}
    .ink{fill:#0a2342}
    .ghost{fill:#004a94;opacity:.045}
    .offline .lcd{filter:saturate(.35) brightness(.86)}
    .alarm .lcd{border-color:#e0211b;box-shadow:0 0 0 3px #e0211b,inset 0 3px 8px #00406a88}
    .lamps{flex:none;display:grid;gap:4px}
    .lamp{width:20px;height:20px;color:var(--disabled-text-color,#9aa3aa);opacity:.45}
    .lamp svg{display:block;width:100%;height:100%;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
    .lamp.on{opacity:1}
    .lamp.on.ready,.lamp.on.ac{color:#00a84f}
    .lamp.on.armed{color:#ee1c1c}
    .lamp.on.trouble{color:#f39a00}
    button{flex:none;width:48px;height:56px;padding:0;border:2px solid #73838e;border-radius:14px;color:#1b2229;cursor:pointer;
      background:linear-gradient(178deg,#bfd2dc,#aec5d1 40%,#94adbb);box-shadow:0 2px 4px #0005,inset 0 2px 2px #e4eef3;
      display:grid;place-items:center;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
    button svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:2.8;stroke-linecap:round;stroke-linejoin:round}
    button:active{transform:translateY(2px);filter:brightness(.92)}
    button:focus-visible{outline:3px solid #0a5bff;outline-offset:2px}
    .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
    @media (max-width:420px){.row{gap:7px}button{width:44px}.lamps{gap:2px}.lamp{width:17px;height:17px}}`;


  const FULL_CSS = `
    ha-card.full{padding:10px 6px;background:none;border:0;box-shadow:none}
    .full .case{box-sizing:border-box;max-width:570px;margin:auto;padding:5.5% 5% 4%;border:1px solid #bec5c9;border-radius:20% / 25%;
      background:linear-gradient(160deg,#fafbfc,#e8ebee 48%,#dce1e4);box-shadow:0 6px 12px #0005,inset 0 2px 3px #fff,inset 0 -3px 4px #b5bec4;
      color:#27313a;font-family:Arial,sans-serif}
    .full .scope{box-sizing:border-box;max-width:570px;margin:0 auto 10px;text-align:center;padding:6px 12px;border:1px solid #7d858a;border-radius:22px;color:var(--primary-text-color,#333);font-weight:600;overflow-wrap:anywhere}
    .full .row{margin:auto;gap:12px;max-width:85%}
    .full .lcd{padding:3% 3%;border-radius:5px;border:2px solid #7b9da9}
    .full .lamp{width:15px;height:15px}
    .full .light-strip{height:5px;max-width:40%;margin:12px auto 10px;border-radius:3px;background:#1a68fa;box-shadow:0 0 6px #247dff;opacity:.8}
    .full .divider{height:2px;background:#c1cbd0;box-shadow:0 1px 1px white;margin:0 -4% 12px}
    .full .controls{display:grid;grid-template-columns:repeat(2,minmax(0,.72fr)) repeat(3,minmax(0,1.05fr)) minmax(0,1.45fr);gap:clamp(4px,1.4vw,14px);align-items:center}
    .full .controls button{box-sizing:border-box;width:100%;height:auto;min-height:32px;aspect-ratio:1.55;border:1px solid #8195a1;border-radius:999px;
      font-size:clamp(13px,3vw,20px);font-weight:700;box-shadow:0 2px 2px #0004,inset 0 1px 2px #fff}
    .full .controls button svg{width:18px;height:18px;stroke-width:2}
    .full .controls button:disabled{opacity:.42;cursor:default;filter:none;transform:none}
    .full .controls .digit{font-size:clamp(15px,3vw,23px)}
    .full .controls .functions{grid-area:1 / 6 / span 4 / span 1;display:grid;align-self:stretch;gap:4px;grid-template-rows:repeat(5,minmax(0,1fr))}
    .full .controls .functions button{aspect-ratio:auto;min-height:25px;height:100%}
    .full .controls .action{font-size:clamp(9px,1.9vw,13px);line-height:1.05;padding:2px}
    .full .controls .blank{min-height:1px}
    .full .feedback{margin:10px 0 0;text-align:center;font-size:12px;line-height:1.35;overflow-wrap:anywhere}
    .full .masked{font-size:16px;letter-spacing:3px;font-weight:bold;min-height:1.25em}
    .full .confirmation{margin-top:8px;font-size:12px;text-align:center;font-weight:600}
    .full .confirm-row{display:flex;justify-content:center;gap:8px;margin-top:8px}
    .full .confirm-row button{height:36px;width:auto;min-width:80px;padding:0 12px;border-radius:12px;font-size:12px;display:inline-grid}
    .full .confirm-row [hidden]{display:none}
    .full .note{text-align:center;font-size:10px;color:#51616a;margin-top:8px}
    @media(max-width:420px){.full .case{padding:5% 4% 4%;border-radius:12% / 15%}.full .controls{gap:5px}.full .row{max-width:94%;gap:6px}.full .controls button{min-height:29px}}
  `;

  class DscLcdCard extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this.areas = [];
      this.panelAreas = []; // samtliga områden från vald panel
      this.zoneIds = new Map(); // sektionsnummer -> entitet
      this.members = new Map(); // område -> sektionsnummer, sparas så att ordningen består utan kontakt
      this.page = null;         // null = viloläge
      this.event = null;        // sektion som nyss öppnades eller stängdes
      this.turn = 0;            // plats i växlingen mellan öppna sektioner
      this.last = new Map();    // sektionsnummer -> senast kända läge
      this.epoch = 0;
      this.pin = "";
      this.confirmAction = null;
      this.pending = null;
      this.commandMessage = "";
    }

    // ---------- Lovelace-gränssnitt ----------
    setConfig(config) {
      if (!config) throw new Error("Konfiguration saknas");
      if (config.entity && !/^alarm_control_panel\.[a-z0-9_]+$/.test(config.entity)) throw new Error("entity måste vara ett larmområde (alarm_control_panel.…)");
      if (config.all_areas !== undefined && typeof config.all_areas !== "boolean") throw new Error("all_areas måste vara true eller false");
      if (config.layout !== undefined && !["minimal", "full"].includes(config.layout)) throw new Error("layout måste vara minimal eller full");
      this.cfg = { layout: "minimal", ...config };
      this.epoch++;
      this.stopTimers();
      this.clearPIN();
      this.pending = null;
      this.commandMessage = "";
      this.areas = [];
      this.panelAreas = [];
      this.zoneIds.clear();
      this.members.clear();
      this.last.clear();
      this.labels = new Map();
      this.turn = 0;
      this.page = this.event = null;
      this.loading = false;
      this.problem = false;
      this.build();
      this.discover();
      this.render();
    }
    static getStubConfig() { return {}; }
    static getConfigForm() {
      return {
        schema: [
          { name: "entity", selector: { entity: { filter: [{ domain: "alarm_control_panel", integration: "dsc_neo_itv2" }] } } },
          { name: "all_areas", selector: { boolean: {} } },
          { name: "layout", default: "minimal", selector: { select: { options: [{value: "minimal", label: "Minimal – LCD"}, {value: "full", label: "Full – LCD och knappsats"}] } } },
        ],
        computeLabel: (field) => ({entity: "Larmområde", all_areas: "Visa alla områden på vald panel", layout: "Layout"})[field.name],
        computeHelper: (field) => ({
          entity: "Välj ett område för att bara visa dess egna och gemensamma sektioner.",
          all_areas: "Visa hela panelen. I full layout styr knappsatsen då alla visade områden.",
          layout: "Full ger till- och frånkoppling med användarkod och bekräftelse.",
        })[field.name],
      };
    }
    get areaScoped() { return !!this.cfg?.entity && !this.cfg.all_areas; }
    get fullLayout() { return this.cfg?.layout === "full"; }
    getCardSize() { return this.fullLayout ? 6 : 3; }
    getGridOptions() { return { columns: 12, min_columns: 6, rows: "auto" }; }
    connectedCallback() { this.discover(); this.render(); }
    disconnectedCallback() { this.stopTimers(); this.clearPIN(); this.pending = null; this.last.clear(); this.page = this.event = null; this.loading = false; this.epoch++; }
    set hass(hass) { this._hass = hass; this.discover(); this.noticeChanges(); this.checkCommandStatus(); this.render(); }

    // Hittar den lokala integrationens områden och sektioner. Finns flera larm anges ett av dess områden som entity.
    discover() {
      const hass = this._hass;
      if (!this.cfg || !hass || this.loading || this.areas.length) return;
      this.loading = true;
      const epoch = this.epoch;
      Promise.resolve().then(() => hass.callWS({ type: "config/entity_registry/list" })).then((registry) => {
        if (this.epoch !== epoch) return;
        let all = (Array.isArray(registry) ? registry : []).filter((r) => r.platform === "dsc_neo_itv2" && !r.disabled_by);
        if (this.cfg.entity) {
          const chosen = all.find((r) => r.entity_id === this.cfg.entity);
          all = chosen ? all.filter((r) => r.config_entry_id === chosen.config_entry_id) : [];
        }
        const number = (r) => Number(r.unique_id.split("_").pop());
        const pick = (domain, kind) => all.filter((r) => r.entity_id?.startsWith(`${domain}.`) && new RegExp(`_${kind}_\\d+$`).test(r.unique_id || "")).sort((a, b) => number(a) - number(b));
        const alarms = pick("alarm_control_panel", "partition");
        if (new Set(alarms.map((r) => r.config_entry_id)).size !== 1) throw new Error("ingen entydig installation");
        const find = (uid) => all.find((r) => r.unique_id === uid)?.entity_id;
        this.panelAreas = alarms.map((r) => {
          const panel = r.unique_id.replace(/_partition_\d+$/, "");
          return {
            number: number(r), name: r.name || r.original_name || `Område ${number(r)}`, entity: r.entity_id,
            connection: find(`${panel}_connection`), ready: find(`${r.unique_id}_ready`), memory: find(`${r.unique_id}_alarm_in_memory`),
            trouble: find(`${panel}_trouble_any`), ac: find(`${panel}_trouble_group_04`),
          };
        });
        const selected = this.areaScoped ? this.panelAreas.filter((area) => area.entity === this.cfg.entity) : this.panelAreas;
        if (!selected.length) throw new Error("hittar inte valt larmområde");
        this.areas = selected;
        this.zoneIds = new Map(pick("binary_sensor", "zone").map((r) => [number(r), r.entity_id]));
        this.loading = this.problem = false;
        this.noticeChanges();
        this.render();
      }).catch(() => {
        if (this.epoch !== epoch) return;
        this.problem = true;
        this.render();
        this.retryTimer = setTimeout(() => { this.loading = false; this.discover(); }, RETRY_TIME);
      });
    }

    // I områdesläget är endast den rapporterade områdestilldelningen tillåten.
    // En gemensam sektion finns i båda områdenas listor. Tilldela aldrig
    // övriga sektioner till ett område bara för att information saknas.
    scopedZones() {
      if (!this.areaScoped) return null;
      const area = this.areas[0];
      if (!area || !this.members.has(area.number)) return undefined;
      const allowed = new Set(this.members.get(area.number));
      // Äldre ITv2-versioner använder alla zoner i område 1 och inga i övriga
      // områden som reservvärde innan tilldelningstabellen lästs. Behandla
      // det tvetydiga mönstret som okänt i stället för att visa fel sektioner.
      if (area.number === 1 && this.panelAreas.length > 1 && this.zoneIds.size > 0
          && [...this.zoneIds.keys()].every((n) => allowed.has(n))
          && this.panelAreas.filter((a) => a.number !== 1).every((a) => !this.members.get(a.number)?.length)) {
        return undefined;
      }
      return allowed;
    }

    // ---------- Status ----------
    read(id) { const s = id && this._hass?.states?.[id]?.state; return s === "on" ? true : s === "off" ? false : undefined; }

    areaState(area) {
      const entity = this._hass?.states?.[area.entity];
      const online = !!entity && this._hass.connected !== false && this.read(area.connection) === true && entity.state !== "unavailable";
      // raw_status1 saknas tills panelen har skickat riktig status. Integrationen visar då "disarmed" som antagande.
      const ok = online && Object.hasOwn(STATUS, entity.state) && entity.attributes?.raw_status1 !== undefined;
      if (ok && Array.isArray(entity.attributes.zones)) this.members.set(area.number, entity.attributes.zones);
      let text = "Ingen kontakt";
      if (online) text = "Okänd status";
      if (ok) text = STATUS[entity.state];
      if (ok && entity.state === "disarmed" && this.read(area.ready) !== undefined) text = this.read(area.ready) ? "Klar att larma" : "Ej klar";
      return {
        online, ok, text, alarm: ok && entity.state === "triggered",
        ready: ok ? this.read(area.ready) : undefined,
        armed: ok ? !["disarmed", "disarming"].includes(entity.state) : undefined,
      };
    }

    static zoneLabel(text) { return String(text ?? "").replace(/^.*?Zone\s+\d+\s+/i, "").trim(); }

    zonePage(number, online) {
      const s = this._hass?.states?.[this.zoneIds.get(number)], a = s?.attributes || {};
      const open = s?.state === "on";
      let text;
      if (!online || !(open || s?.state === "off")) text = "Okänt";
      else if (a.is_alarm) text = "Larm!";
      else if (a.is_tamper) text = "Sabotage";
      else if (a.is_bypassed) text = open ? "Förb. öppen" : "Förbikopplad";
      else if (a.is_trouble) text = open ? "Fel, öppen" : "Fel";
      else if (open) text = "Öppen";
      else text = a.is_low_battery ? "Lågt batteri" : "Stängd";
      // Utan kontakt saknar entiteten attribut, då används det senast kända namnet.
      const label = DscLcdCard.zoneLabel(a.label);
      this.labels = this.labels || new Map();
      if (label) this.labels.set(number, label);
      const long = `Sekt ${number} `;
      return [this.labels.get(number) || `Sektion ${number}`, (long.length + text.length <= COLS ? long.padEnd(8) : `${number} `) + text];
    }

    // Sidor: { key, lines, area }. Varje område följs av sina sektioner, sist kommer systemet.
    pages() {
      if (!this.areas.length) return [{ key: "none", lines: ["DSC Neo", this.problem ? "Hittar ej larmet" : "Ansluter..."] }];
      const list = [], placed = new Set();
      // Läs även övriga områdens tilldelningslistor för att upptäcka
      // reservvärdet, men visa aldrig deras status eller sektioner här.
      if (this.areaScoped) this.panelAreas.forEach((area) => this.areaState(area));
      const states = this.areas.map((area) => this.areaState(area));
      const online = states.some((s) => s.online);
      const allowed = this.scopedZones();
      this.areas.forEach((area, i) => {
        const home = `area-${area.number}`, state = states[i];
        list.push({ key: home, area: home, lines: [area.name, state.text], alarm: state.alarm });
        if (state.ok && this.read(area.memory)) list.push({ key: `memory-${area.number}`, area: home, lines: [area.name, "Larm i minnet"] });
        for (const n of this.members.get(area.number) || []) {
          if (!this.zoneIds.has(n) || (this.areaScoped && !allowed?.has(n))) continue;
          placed.add(n);
          list.push({ key: `zone-${area.number}-${n}`, area: home, zone: n, open: online && this.read(this.zoneIds.get(n)) === true, lines: this.zonePage(n, online) });
        }
      });
      // Hela panelens läge behåller den gamla systemöversikten. I valt
      // område får okända eller ej tilldelade sektioner inte läcka in.
      if (!this.areaScoped) {
        for (const n of this.zoneIds.keys()) if (!placed.has(n)) list.push({ key: `zone-x-${n}`, zone: n, open: online && this.read(this.zoneIds.get(n)) === true, lines: this.zonePage(n, online) });
      } else if (allowed === undefined && online) {
        list.push({ key: "membership-unknown", area: `area-${this.areas[0].number}`, lines: ["Sektioner", "Okänd tilldeln."] });
      }
      const word = (id, bad, good) => { const v = online ? this.read(id) : undefined; return v === undefined ? "Okänt" : v ? bad : good; };
      list.push({ key: "trouble", lines: ["Systemfel", word(this.areas[0].trouble, "Fel finns", "Inga fel")] });
      list.push({ key: "ac", lines: ["Nätspänning", word(this.areas[0].ac, "Avbrott", "OK")] });
      return list.map((p) => ({ ...p, offline: !online }));
    }

    // En sektion som öppnas visas direkt, även om någon bläddrar. När den stängs visas det bara i viloläge.
    // Efter kontaktbortfall är det tidigare läget okänt, då räknas inget som en ny händelse.
    noticeChanges() {
      if (this.areaScoped) this.panelAreas.forEach((area) => this.areaState(area));
      const states = this.areas.map((a) => this.areaState(a));
      const online = states.some((s) => s.online), alarm = states.some((s) => s.alarm);
      const allowed = this.scopedZones();
      if (this.areaScoped) {
        // En händelse från en sektion som har flyttats bort får inte
        // ligga kvar i vilovyn eller blockera rotationen.
        for (const n of this.last.keys()) if (!allowed?.has(n)) this.last.delete(n);
        if (this.event !== null && !allowed?.has(this.event)) {
          clearTimeout(this.eventTimer);
          this.event = null;
          this.turn = 0;
        }
      }
      for (const [n, id] of this.zoneIds) {
        if (this.areaScoped && !allowed?.has(n)) continue;
        const now = online ? this.read(id) : undefined, before = this.last.get(n);
        this.last.set(n, now);
        if (now === undefined || before === undefined || now === before || alarm) continue;
        if (now) this.page = null;
        else if (this.page) continue;
        this.event = n;
        clearTimeout(this.eventTimer);
        this.eventTimer = setTimeout(() => { this.event = null; this.turn = 0; this.render(); }, EVENT_TIME);
      }
    }

    // Sidorna som växlar i viloläge när något är öppet: först området, sedan varje öppen sektion.
    rotation(pages) {
      if (this.page || this.event !== null || pages.some((p) => p.alarm)) return [];
      const seen = new Set();
      const open = pages.filter((p) => p.open && !seen.has(p.zone) && seen.add(p.zone));
      return open.length ? [pages[0], ...open] : [];
    }

    // Viloläge: larmande område, annars nyss ändrad sektion, annars öppna sektioner, annars första området.
    restIndex(pages) {
      const alarm = pages.findIndex((p) => p.alarm);
      if (alarm >= 0) return alarm;
      if (this.event !== null) return Math.max(0, pages.findIndex((p) => p.zone === this.event));
      const list = this.rotation(pages);
      return list.length ? pages.indexOf(list[this.turn % list.length]) : 0;
    }

    pageIndex(pages) {
      const rest = this.restIndex(pages);
      if (!this.page) return rest;
      const same = pages.findIndex((p) => p.key === this.page.key);
      if (same >= 0) return same;
      const area = pages.findIndex((p) => p.key === this.page.area);
      return area >= 0 ? area : rest;
    }

    // Klar och Tillkopplat gäller området som visas. På systemsidorna: alla klara respektive något tillkopplat.
    lamps(page) {
      const shown = this.areas.filter((a) => !page.area || page.area === `area-${a.number}`).map((a) => this.areaState(a));
      const online = shown.some((s) => s.online), known = (k) => shown.length > 0 && shown.every((s) => s[k] !== undefined);
      const trouble = online ? this.read(this.areas[0].trouble) : undefined, ac = online ? this.read(this.areas[0].ac) : undefined;
      return {
        ready: known("ready") ? shown.every((s) => s.ready) : undefined,
        armed: shown.some((s) => s.armed) ? true : known("armed") ? false : undefined,
        trouble, ac: ac === undefined ? undefined : !ac,
      };
    }

    turnPage(step) {
      const pages = this.pages();
      const { key, area } = pages[(this.pageIndex(pages) + step + pages.length) % pages.length];
      this.page = { key, area };
      this.event = null;
      clearTimeout(this.eventTimer);
      clearTimeout(this.idleTimer);
      this.idleTimer = setTimeout(() => { this.page = null; this.turn = 0; this.render(); }, IDLE_TIME);
      this.render();
    }
    stopTimers() {
      [this.idleTimer, this.retryTimer, this.eventTimer, this.rotateTimer, this.pinTimer, this.requestTimer].forEach(clearTimeout);
      this.rotateTimer = null;
    }

    // Håller växlingen igång så länge något är öppet i viloläge.
    scheduleRotation() {
      const active = this.rotation(this.pages()).length > 0;
      if (active && !this.rotateTimer) this.rotateTimer = setTimeout(() => { this.rotateTimer = null; this.turn++; this.render(); }, ROTATE_TIME);
      if (!active) { clearTimeout(this.rotateTimer); this.rotateTimer = null; this.turn = 0; }
      return active;
    }

    // ---------- Full knappsats ----------
    // Never use a saved PIN. Only the card's already-discovered DSC area's
    // entities are targets; arrow navigation does not change control scope.
    clearPIN() { this.pin = ""; this.confirmAction = null; clearTimeout(this.pinTimer); }
    requestTargets(action) {
      if (!this.fullLayout || this.preview || !ACTIONS[action] || !this.areas.length || this._hass?.connected === false
          || typeof this._hass?.callService !== "function") return null;
      const spec = ACTIONS[action], rows = this.areas.map((a) => ({a, status: this.areaState(a), entity: this._hass?.states?.[a.entity]}));
      // Require a genuine, online status for every included area. Never
      // start a global action while an area is unavailable.
      if (rows.some((r) => !r.status.ok || !r.entity)) return null;
      const targets = rows.filter((r) => r.entity.state !== spec.state);
      if (action !== "disarm" && targets.some((r) => r.entity.state !== "disarmed" || r.status.ready !== true
          || !(Number(r.entity.attributes?.supported_features) & spec.feature))) return null;
      return targets.map((r) => r.a.entity);
    }
    inputKey(key) {
      if (!this.fullLayout || this.preview || this.pending || !this.areas.length) return;
      if (key === "*") { this.clearPIN(); this.commandMessage = ""; this.render(); return; }
      if (key === "#") { this.selectAction("disarm"); return; }
      if (!/^\d$/.test(key) || this.confirmAction || !this.areas.every((a) => this.areaState(a).ok)) return;
      if (this.pin.length < 6) this.pin += key;
      this.commandMessage = "";
      clearTimeout(this.pinTimer);
      this.pinTimer = setTimeout(() => { this.clearPIN(); this.commandMessage = "Koden raderad"; this.render(); }, PIN_TIME);
      this.render();
    }
    selectAction(action) {
      if (this.pending || this.confirmAction) return;
      const targets = this.requestTargets(action);
      if (!targets) { this.clearPIN(); this.commandMessage = "Kontrollera status och att valt område är klart"; this.render(); return; }
      if (!targets.length) { this.clearPIN(); this.commandMessage = "Alla valda områden har redan begärt läge"; this.render(); return; }
      if (!/^\d{4}$|^\d{6}$/.test(this.pin)) { this.commandMessage = "Ange 4 eller 6 siffror"; this.render(); return; }
      this.confirmAction = { action, targets };
      this.commandMessage = "";
      clearTimeout(this.pinTimer);
      this.pinTimer = setTimeout(() => { this.clearPIN(); this.commandMessage = "Koden raderad"; this.render(); }, PIN_TIME);
      this.render();
    }
    cancelAction() { this.clearPIN(); this.commandMessage = "Avbrutet"; this.render(); }
    async commitAction() {
      const confirmed = this.confirmAction;
      if (this.pending || !confirmed) return;
      const targets = this.requestTargets(confirmed.action);
      if (!targets || targets.join(",") !== confirmed.targets.join(",") || !/^\d{4}$|^\d{6}$/.test(this.pin)) {
        this.clearPIN(); this.commandMessage = "Status har ändrats. Börja om."; this.render(); return;
      }
      const code = this.pin, spec = ACTIONS[confirmed.action], scope = this.areas.map((a) => a.entity);
      this.clearPIN();
      const request = { expected: spec.state, targets: scope };
      this.pending = request;
      this.commandMessage = "Skickar begäran…";
      this.render();
      this.requestTimer = setTimeout(() => {
        if (this.pending !== request) return;
        this.pending = null; this.commandMessage = "Ingen full statusbekräftelse. Kontrollera alla valda områden."; this.render();
      }, REQUEST_TIME);
      try {
        await this._hass.callService("alarm_control_panel", spec.service, { code }, { entity_id: targets });
        if (this.pending === request) { this.commandMessage = "Begäran skickad – inväntar panelstatus"; this.checkCommandStatus(); this.render(); }
      } catch {
        if (this.pending === request) {
          this.pending = null; clearTimeout(this.requestTimer);
          this.commandMessage = "Begäran misslyckades. Kontrollera alla valda områden."; this.render();
        }
      }
    }
    checkCommandStatus() {
      if (!this.fullLayout || !this.areas.length) return;
      if (this.areas.some((a) => !this.areaState(a).ok)) {
        if (this.pin || this.confirmAction) { this.clearPIN(); this.commandMessage = "Kontakten bröts. Koden raderad."; }
        if (this.pending) {
          this.pending = null; clearTimeout(this.requestTimer);
          this.commandMessage = "Kontakt bruten. Kontrollera panelen.";
        }
        return;
      }
      if (this.pending && this.pending.targets.every((id) => this._hass?.states?.[id]?.state === this.pending.expected)) {
        this.pending = null; clearTimeout(this.requestTimer);
        this.commandMessage = "HA visar begärd status för alla valda områden";
      }
    }
    renderKeypad() {
      if (!this.fullLayout || !this._el?.scope) return;
      const $ = (selector) => this.shadowRoot.querySelector(selector);
      const names = this.areas.map((a) => a.name);
      this._el.scope.textContent = names.length > 1 ? "Global · " + names.join(" + ") : names[0] || "Inget område";
      $(".masked").textContent = this.pin ? "•".repeat(this.pin.length) : "";
      $(".message").textContent = this.commandMessage;
      const c = this.confirmAction;
      $(".confirmation").textContent = c ? "Bekräfta " + ACTIONS[c.action].label + " · " + this.areas.filter((a) => c.targets.includes(a.entity)).map((a) => a.name).join(" + ") : "";
      $("[data-confirm]").hidden = !c;
      $("[data-cancel]").hidden = !c;
      const ready = this.areas.length > 0 && this.areas.every((a) => this.areaState(a).ok);
      this.shadowRoot.querySelectorAll("[data-digit]").forEach((el) => { el.disabled = !ready || this.preview || !!this.pending || !!c; });
      this.shadowRoot.querySelectorAll("[data-action]").forEach((el) => { el.disabled = this.preview || !!this.pending || !!c || !this.requestTargets(el.dataset.action)?.length; });
    }

    // ---------- Visning ----------
    view() {
      const pages = this.pages(), page = pages[this.pageIndex(pages)];
      return { lines: page.lines.map((l) => fit(l)), spoken: page.lines.join(". "), offline: !!page.offline, alarm: pages.some((p) => p.alarm), lamps: this.lamps(page) };
    }

    build() {
      const lcd = `<div class="lcd" aria-hidden="true"><svg viewBox="0 0 95 ${(ROW_PITCH + 8 * DOT_H).toFixed(2)}"><path class="ghost"/><path class="ink"/></svg></div>
        <div class="lamps">${Object.keys(LAMPS).map((n) => `<div class="lamp ${n}" data-lamp="${n}" role="img"><svg viewBox="0 0 24 24" aria-hidden="true">${LAMP_ICONS[n]}</svg></div>`).join("")}</div>`;
      const prev = `<button type="button" data-step="-1" aria-label="Föregående">${arrow("M16 4 7 12l9 8")}</button>`;
      const next = `<button type="button" data-step="1" aria-label="Nästa">${arrow("m8 4 9 8-9 8")}</button>`;
      const sr = `<div class="sr" role="status" aria-live="polite"></div>`;
      if (!this.fullLayout) {
        this.shadowRoot.innerHTML = `<style>${CSS}</style><ha-card><div class="row">${prev}${lcd}${next}${sr}</div></ha-card>`;
      } else {
        const digits = (keys) => keys.map((k) => `<button type="button" class="digit" data-digit="${k}" aria-label="${k === "*" ? "Radera kod" : k === "#" ? "Frånkoppla" : k}">${k}</button>`).join("");
        const off = (symbol, text) => `<button type="button" disabled aria-label="${text} – ej tillgänglig" title="${text} – ej tillgänglig">${symbol}</button>`;
        const controls = `
          ${prev}${next}${digits(["1","2","3"])}
          ${off("♨","Brand")}${off("♨","Brand")}${digits(["4","5","6"])}
          ${off("+","Hjälp")}${off("+","Hjälp")}${digits(["7","8","9"])}
          ${off("◇","Överfall")}${off("◇","Överfall")}${digits(["*","0","#"])}
          <div class="functions"><button type="button" class="action" data-action="home">Skalskydd</button><button type="button" class="action" data-action="away">Tillkoppla</button><button type="button" class="action" data-action="disarm">Frånkoppla</button>${off("↻","Övrig funktion")}${off("⇥","Snabbutgång")}</div>`;
        this.shadowRoot.innerHTML = `<style>${CSS}${FULL_CSS}</style><ha-card class="full"><div class="scope"></div><div class="case">
          <div class="row">${lcd}${sr}</div><div class="light-strip"></div><div class="divider"></div>
          <div class="controls">${controls}</div>
          <div class="feedback"><div class="masked" aria-label="Inmatad kod, maskerad"></div><div class="message" aria-live="polite"></div></div>
          <div class="confirmation"></div><div class="confirm-row"><button type="button" data-confirm hidden>Bekräfta</button><button type="button" data-cancel hidden>Avbryt</button></div>
          <div class="note">Ange kod · välj funktion · bekräfta • * raderar • # frånkopplar</div>
        </div></ha-card>`;
      }
      const $ = (s) => this.shadowRoot.querySelector(s);
      this._el = { row: $(".row"), ink: $(".ink"), live: $(".sr"), lamps: [...this.shadowRoot.querySelectorAll("[data-lamp]")], scope: $(".scope") };
      this._lcd = null;
      $(".ghost").setAttribute("d", Array.from({ length: 32 }, (_, i) => `M${(i % 16) * 6} ${(i >> 4) * ROW_PITCH}h4.9v${8 * DOT_H}h-4.9z`).join(""));
      this.shadowRoot.querySelectorAll("[data-step]").forEach((b) => b.addEventListener("click", () => this.turnPage(Number(b.dataset.step))));
      if (this.fullLayout) {
        this.shadowRoot.querySelectorAll("[data-digit]").forEach((b) => b.addEventListener("click", () => this.inputKey(b.dataset.digit)));
        this.shadowRoot.querySelectorAll("[data-action]").forEach((b) => b.addEventListener("click", () => this.selectAction(b.dataset.action)));
        $("[data-confirm]").addEventListener("click", () => this.commitAction());
        $("[data-cancel]").addEventListener("click", () => this.cancelAction());
      }
    }

    render() {
      const rotating = this.scheduleRotation();
      if (!this._el) return;
      const v = this.view(), text = v.lines.join("\n");
      if (text !== this._lcd) { this._lcd = text; this._el.ink.setAttribute("d", lcdPath(v.lines)); if (!rotating) this._el.live.textContent = v.spoken; }
      this._el.lamps.forEach((el) => {
        const name = el.dataset.lamp, on = v.lamps[name];
        el.classList.toggle("on", on === true);
        el.setAttribute("aria-label", `${LAMPS[name]}: ${on === undefined ? "okänt" : on ? "ja" : "nej"}`);
      });
      this._el.row.classList.toggle("offline", v.offline);
      this._el.row.classList.toggle("alarm", v.alarm);
      this.renderKeypad();
    }
  }

  if (!customElements.get("dsc-lcd-card")) customElements.define("dsc-lcd-card", DscLcdCard);
  window.customCards = window.customCards || [];
  if (!window.customCards.some((c) => c.type === "dsc-lcd-card")) {
    window.customCards.push({ type: "dsc-lcd-card", name: "DSC LCD", description: "Visar valt larmområde med egna och gemensamma sektioner", documentationURL: "https://github.com/Casca80/dsc-lcd-card" });
  }
})();
