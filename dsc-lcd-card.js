/* DSC LCD-kort för Home Assistant, v1.4.0. Inga externa beroenden.
 *
 * Visar status för alla larmområden och sektioner från integrationen dsc_neo_itv2.
 * Minimal visar status. Full är en grafisk HS2LCD med knappsats.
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
    "6314081463 0304780403 6151494543 007F414141 0204081020 004141417F 0402010204 4040404040 " +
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
  const NOTICE_TIME = 4000, ASK_TIME = 6000;
  const ON_STATES = ["armed_home", "armed_away", "armed_night", "arming", "pending", "triggered"];
  const KINDS = {
    arm: { service: "alarm_arm_away", label: "Tillkoppla", feature: 2 }, disarm: { service: "alarm_disarm", label: "Frånkoppla" },
    home: { service: "alarm_arm_home", label: "Hemmalarm", feature: 1 }, away: { service: "alarm_arm_away", label: "Bortalarm", feature: 2 },
    quick: { label: "Larma utan kod" }, exit: { label: "Snabbutgång" }, chime: { label: "Dörrsignal" },
  };
  // Panelens felgrupper enligt [*][2]
  const FAULTS = { 1: "Service krävs", 2: "Batterifel", 3: "Busspänning", 4: "Nätavbrott", 5: "Enhetsfel", 6: "Enhet batteri", 7: "Enhet sabotage",
    8: "Radiokontakt", 9: "Modulkontakt", 10: "Modulsabotage", 11: "Kommunikation", 12: "Ej nätansluten" };
  // Knapparna till höger, uppifrån och ned
  const FUNCTIONS = { home: "Hemmatillkoppling", away: "Bortatillkoppling", chime: "Dörrsignal på/av", reset: "Återställning", exit: "Snabbutgång: larma på utan kod" };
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


  const LCD_SVG = `<svg viewBox="0 0 95 ${(ROW_PITCH + 8 * DOT_H).toFixed(2)}"><path class="ghost"/><path class="ink"/></svg>`;

  // ---------- Panelens utseende ----------
  const icon = (body, extra = "") =>
    `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" ${extra}>${body}</svg>`;
  const ICON = {
    home: icon('<path d="M5.500 9.200 12 3l6.500 6.200V21h-13z" stroke-width="1.700"/><circle cx="12" cy="9.300" r="1.500" fill="currentColor" stroke="none"/><path fill="currentColor" stroke="none" d="M10.300 11.300h3.400l1.500 4.200-1 .400-.900-2.200V20h-1V16h-.600v4h-1v-6.300l-.900 2.200-1-.400z"/>'),
    away: icon('<path d="M5.500 9.200 12 3l6.500 6.200V21h-13z" stroke-width="1.700"/>'),
    chime: icon('<path d="M12 2.800c-3.400 0-5 2.600-5 5.800 0 4.600-1.200 6.500-2.900 8.600-.5.700-.2 1.500.7 1.500h14.400c.9 0 1.200-.8.700-1.500-1.700-2.100-2.900-4-2.900-8.600 0-3.200-1.600-5.800-5-5.800z" stroke-width="1.700"/><path d="M10.400 14.300V8.800l4-1.100v5.300" stroke-width="1.300"/><circle cx="9.500" cy="14.400" r="1.200" fill="currentColor" stroke="none"/><circle cx="13.500" cy="13.200" r="1.200" fill="currentColor" stroke="none"/><path fill="currentColor" stroke="none" d="M9.800 19.600h4.400L12 21.700z"/>'),
    reset: icon('<path d="M5.200 8.200A7.800 7.800 0 0 1 16.800 5.900M19.700 10.600a7.800 7.800 0 0 1-4.600 8.600M10.200 19.600A7.800 7.800 0 0 1 4.300 12.800" stroke-width="2"/><path fill="currentColor" stroke="none" d="m18.400 3.600.8 5-4.800-1.500zM11.700 21.900l1.800-4.700 2.900 4zM2 14l2-4.600 3 3.900z"/>'),
    exit: icon('<path fill="currentColor" stroke="none" d="M7.500 4.200 14 2.600v18.600l-6.500-1.300z"/><path d="M14 4.200h3.200v15.400M3 19.800h4.500M14 19.800h7" stroke-width="1.700"/><circle cx="12.200" cy="12" r=".9" fill="#a9c1cd" stroke="none"/>'),
    prev: icon('<path d="M18 5 6 12l12 7"/>', 'style="stroke-width:2.6"'),
    next: icon('<path d="m6 5 12 7-12 7"/>', 'style="stroke-width:2.6"'),
    fire: icon('<path fill="currentColor" stroke="none" d="M13.6 1.8c.5 4.300-6.800 7.200-6.800 13.200 0 3 1.500 5.200 3.600 6.800-.5-2.900.8-4.700 2.500-6.600.2 1.600.8 2.400 1.600 3.300.8-1 1-2 .9-3.300 1.100 2 .9 4.400-.4 6.700 3-1.500 4.600-4.300 4.200-7.700-.3-2.500-1.700-4.100-2.600-6.100-.6.900-.8 1.700-.8 2.700-1.700-2.500-2.900-5.200-2.200-9z"/>'),
    police: icon('<path d="M4.500 4.500h4.200c1.400 0 2 .900 3.300.900s1.900-.900 3.300-.900h4.200c-.9 2.400.4 4.200.4 7.500 0 4.600-4 7.200-7.900 8.800C8.100 19.200 4.100 16.600 4.100 12c0-3.300 1.300-5.100.4-7.500z"/>'),
    medical: icon('<path fill="currentColor" stroke="none" d="M9.300 4h5.400v5.300H20v5.400h-5.300V20H9.300v-5.300H4V9.300h5.300z"/>'),
    ready: icon('<path fill="currentColor" stroke="none" d="M4.200 10.600c.9-1.300 3.100-1.200 3.800.2l1.200 3.300C11.700 9.800 15.500 5.300 20 2.600c1-.5 1.900.4 1.200 1.300C16.600 9 13.700 14 11.600 20c-.7 1.900-3.500 1.900-4.300 0-1.500-3.300-2.500-5.600-3.200-7.900-.1-.6-.2-1.100.1-1.500z"/>'),
    armed: icon('<path fill="currentColor" stroke="none" fill-rule="evenodd" d="M5 10.500h14V21H5zM12 13.200a1.600 1.600 0 0 0-.8 3V18.600h1.600V16.200a1.600 1.600 0 0 0-.8-3z"/><path d="M8 10.500V7.200a4 4 0 0 1 8 0v3.300" stroke-width="2.300"/>'),
    trouble: icon('<path fill="currentColor" stroke="currentColor" stroke-width="1.500" fill-rule="evenodd" d="M12 3.500 21.500 20h-19zM10 8.300l.5 6.700h3l.5-6.700zM10.200 15.900v2.900h3.600v-2.900z"/>'),
    ac: icon('<circle cx="12" cy="12" r="9.200" stroke-width="2.200"/><path d="M7 12.800c1.500-3.600 3.500-3.600 5-.8s3.500 2.800 5-.8" stroke-width="2.200"/>'),
  };

  // x/y är mittpunkt, uppmätt i DSC:s produktbild (cirka 8 enheter per mm).
  const LAYOUT = {
    w: 1364, h: 992,
    lcd: [683, 196, 790, 198], bar: [684, 337, 396, 11],
    lamps: [[1130, 127], [1130, 178], [1130, 224], [1130, 269]], lamp: 34,
    key: [120, 66], keyX: [562, 703, 844], keyY: [454, 559, 667, 775],
    func: [[1060, 454], [1060, 533], [1060, 613], [1060, 694], [1060, 775]], funcSize: [153, 63],
    nav: [[268, 454], [379, 454]], navSize: [88, 66],
    deco: [[268, 559], [379, 559], [268, 667], [379, 667], [268, 775], [379, 775]], decoSize: [86, 66],
  };

  const SHELL_DEFS = `<defs>
    <linearGradient id="rim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fcfdfd"/><stop offset=".5" stop-color="#eef0f1"/><stop offset="1" stop-color="#e2e5e7"/></linearGradient>
    <linearGradient id="top" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f7f8f9"/><stop offset="1" stop-color="#eceef0"/></linearGradient>
    <linearGradient id="low" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#dfe2e5"/><stop offset=".14" stop-color="#e9ebed"/><stop offset="1" stop-color="#e3e5e8"/></linearGradient>
    <filter id="drop" x="-10%" y="-10%" width="120%" height="125%"><feDropShadow dx="0" dy="9" stdDeviation="9" flood-color="#1d2b3a" flood-opacity=".38"/></filter>
    <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 .3  0 0 0 0 .33  0 0 0 0 .36  0 0 0 .16 0"/></filter>
  </defs>`;
  const SHELL = (() => {
      // Övre högra fjärdedelen som kurvsegment. Resten speglas kring x = 682 och y = 489.
      const symmetric = (start, segments) => {
        const mx = ([x, y]) => [1364 - x, y], my = ([x, y]) => [x, 978 - y];
        const ends = [start, ...segments.map((s) => s[2])];
        const back = segments.map((s, i) => [s[1], s[0], ends[i]]).reverse();
        const curves = (list, f) => list.map((s) => "C" + s.map(f).flat().join(" ")).join("");
        const same = (p) => p, both = (p) => mx(my(p));
        return `M${mx(start).join(" ")}H${start[0]}${curves(segments, same)}${curves(back, my)}H${mx(start)[0]}${curves(segments, both)}${curves(back, mx)}Z`;
      };
      const outer = symmetric([1100, 12], [[[1180, 12], [1240, 42], [1275, 88]], [[1296, 116], [1310, 155], [1320, 199]], [[1338, 278], [1352, 370], [1352, 489]]]);
      const inner = symmetric([1096, 40], [[[1170, 40], [1224, 66], [1256, 108]], [[1276, 134], [1289, 170], [1298, 210]], [[1316, 290], [1328, 376], [1328, 489]]]);
      return `<svg class="shell" viewBox="0 0 1364 992" aria-hidden="true">${SHELL_DEFS}
        <clipPath id="ci"><path d="${inner}"/></clipPath><clipPath id="co"><path d="${outer}"/></clipPath>
        <path d="${outer}" fill="url(#rim)" filter="url(#drop)"/>
        <path d="${outer}" fill="none" stroke="#a9afb5" stroke-width="2"/>
        <path d="M252 17H1112" stroke="#fff" stroke-width="5" stroke-linecap="round"/>
        <path d="${inner}" fill="url(#low)" stroke="#bcc2c7" stroke-width="2.500"/>
        <g clip-path="url(#ci)"><rect width="1364" height="368" fill="url(#top)"/>
          <path d="M0 368H1364" stroke="#8f969c" stroke-width="3"/><path d="M0 372H1364" stroke="#fff" stroke-width="4"/>
          <rect y="375" width="1364" height="20" fill="#9aa3aa" opacity=".16"/></g>
        <path d="M15 418H34M1349 418H1330M15 560H34M1349 560H1330" stroke="#a4abb1" stroke-width="2.500"/>
        <rect x="318" y="508" width="10" height="322" rx="5" fill="#f8f9fa" stroke="#c0c6cb" stroke-width="1.500"/>
        <path d="M329.500 514V826" stroke="#a7aeb4" stroke-width="2" opacity=".7"/>
        <path d="M404 948H960" stroke="#9ba2a8" stroke-width="3"/><path d="M404 953H960" stroke="#fff" stroke-width="4"/>
        <path d="M246 948h36M1082 948h36" stroke="#6f777e" stroke-width="7" stroke-linecap="round"/>
        <g fill="#f0f2f3" stroke="#aab0b6" stroke-width="2"><rect x="352" y="936" width="50" height="29" rx="4"/><rect x="962" y="936" width="50" height="29" rx="4"/></g>
        <rect width="1364" height="992" filter="url(#grain)" clip-path="url(#co)" opacity=".3"/></svg>`;
    })();

  const PANEL_CSS = `
    :host{display:block}
    ha-card{display:block;background:none;border:none;box-shadow:none;overflow:visible}
    .wrap{max-width:860px;margin:0 auto;padding:4px;font-family:"Segoe UI",Roboto,Arial,sans-serif;-webkit-user-select:none;user-select:none}
    .panel{position:relative;container-type:inline-size;aspect-ratio:var(--w)/var(--h)}
    .panel>*{--u:calc(100cqw/var(--w))}
    .shell{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
    .at{position:absolute;box-sizing:border-box;left:calc((var(--x) - var(--bw)/2)*var(--u));top:calc((var(--y) - var(--bh)/2)*var(--u));width:calc(var(--bw)*var(--u));height:calc(var(--bh)*var(--u))}
    .lcd{border-radius:calc(11*var(--u));background:radial-gradient(ellipse at 50% 45%,#14a9ec,#079de2 65%,#0291d6);border:calc(3*var(--u)) solid #2a6d97;
      box-shadow:0 0 0 calc(4*var(--u)) #f6f7f8,0 0 0 calc(5.500*var(--u)) #c3c9ce,inset 0 calc(5*var(--u)) calc(11*var(--u)) #00406a88;
      display:flex;align-items:center;justify-content:center;transition:filter .3s}
    .lcd svg{width:84.500%;height:auto;display:block;overflow:visible}
    .lcd path{fill:#0a2342}
    .lcd .ghost{fill:#004a94;opacity:.045}
    .offline .lcd{filter:saturate(.35) brightness(.86)}
    .bar{border-radius:99px;background:linear-gradient(90deg,#0a55f0,#1d7dff 30%,#1668ff 70%,#0a55f0);box-shadow:0 0 0 calc(3*var(--u)) #d3e2fb,0 0 calc(16*var(--u)) #2d7dff99;transition:background .3s,box-shadow .3s}
    .offline .bar{background:#9aa6b3;box-shadow:0 0 0 calc(3*var(--u)) #dde1e5}
    .alarm .bar{background:#f0231c;box-shadow:0 0 0 calc(3*var(--u)) #fbd6d3,0 0 calc(22*var(--u)) #f0231c;animation:blink 1s steps(2,jump-none) infinite}
    @keyframes blink{to{opacity:.35}}
    .lamp svg{width:100%;height:100%;display:block}
    .lamp{color:#c4cace;opacity:.6}
    .lamp.on{opacity:1}
    .lamp.on.ready,.lamp.on.ac{color:#00a84f;filter:drop-shadow(0 0 calc(4*var(--u)) #35e07a99)}
    .lamp.on.armed{color:#ee1c1c;filter:drop-shadow(0 0 calc(6*var(--u)) #ff4a4a)}
    .lamp.on.trouble{color:#ffc400;filter:drop-shadow(0 0 calc(1.500*var(--u)) #9a7400) drop-shadow(0 0 calc(7*var(--u)) #ffd83d)}
    .btn{appearance:none;margin:0;padding:0;border:calc(2.500*var(--u)) solid #73838e;border-radius:calc(var(--bh)*.5*var(--u));color:#1b2229;
      font:500 calc(var(--fs)*var(--u))/1 "Segoe UI",Roboto,Arial,sans-serif;display:flex;align-items:center;justify-content:center;
      background:linear-gradient(178deg,#bfd2dc 0%,#aec5d1 40%,#a0b9c7 80%,#94adbb 100%);
      box-shadow:0 0 0 calc(3*var(--u)) #f7f8f9,0 calc(4*var(--u)) calc(5*var(--u)) calc(2*var(--u)) #38434e60,inset 0 calc(3*var(--u)) calc(3*var(--u)) #e4eef3,inset 0 calc(-3*var(--u)) calc(5*var(--u)) #6f8795aa}
    /* Större träffyta än den synliga knappen, eftersom de riktiga knapparna är låga. */
    button.btn::after{content:"";position:absolute;inset:calc(-18*var(--u)) calc(-10*var(--u))}
    button.func::after{inset:calc(-8*var(--u)) calc(-34*var(--u))}
    .btn.nav{border-radius:62% 38% 38% 62%/50%}
    .btn.nav[data-nav="1"]{border-radius:38% 62% 62% 38%/50%}
    button.btn{cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;transition:transform .07s,box-shadow .07s,filter .07s}
    .btn svg{height:72%;width:auto;display:block}
    .btn.func svg{height:68%}
    .btn.nav svg{height:48%}
    .btn.star{font-size:calc(var(--fs)*1.420*var(--u));padding-top:calc(var(--fs)*.460*var(--u))}
    button.btn:active,button.btn.down{transform:translateY(calc(3.500*var(--u))) scale(.985);filter:brightness(.92);
      box-shadow:0 0 0 calc(3.500*var(--u)) #f0f1f2,0 calc(1*var(--u)) calc(2*var(--u)) #38434e99,inset 0 calc(5*var(--u)) calc(8*var(--u)) #45566499}
    button:focus-visible{outline:3px solid #0a5bff;outline-offset:3px}
    .selected{filter:brightness(1.140);outline:calc(4*var(--u)) solid #1d7dff}
    .deco{color:#4f5d68;opacity:.7;pointer-events:none}
    .scope{text-align:center;font-weight:600;color:var(--primary-text-color,#333);margin-bottom:8px}
    .scope:empty{display:none}
    .hint{min-height:20px;margin-top:8px;text-align:center;font-size:13px;line-height:20px;color:var(--secondary-text-color,#4d5964)}
    .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
    @media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}`;

  class DscLcdCard extends HTMLElement {
    #pin = "";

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
      this.wanted = null;       // vald funktion som väntar på kod
      this.intent = null;       // vad koden kommer att göra
      this.ask = null;          // larma utan kod, väntar på ett andra tryck
      this.notice = null;       // meddelande på displayen
      this.pending = null;      // skickat kommando som väntar på status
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
      this.notice = null;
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
          layout: "Full är en grafisk HS2LCD-panel med knappsats.",
        })[field.name],
      };
    }
    get areaScoped() { return !!this.cfg?.entity && !this.cfg.all_areas; }
    get fullLayout() { return this.cfg?.layout === "full"; }
    get trialKeypad() { return this.fullLayout && this.cfg?.trial_keypad === true; }
    getCardSize() { return this.fullLayout ? 8 : 3; }
    getGridOptions() { return { columns: 12, min_columns: 6, rows: "auto" }; }
    connectedCallback() { this.discover(); this.render(); }
    disconnectedCallback() { this.stopTimers(); this.clearPIN(); this.pending = this.notice = null; this.last.clear(); this.page = this.event = null; this.loading = false; this.epoch++; }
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
            number: number(r), name: r.name || r.original_name || `Område ${number(r)}`, entity: r.entity_id, entryId: r.config_entry_id,
            connection: find(`${panel}_connection`), ready: find(`${r.unique_id}_ready`), memory: find(`${r.unique_id}_alarm_in_memory`),
            trouble: find(`${panel}_trouble_any`), ac: find(`${panel}_trouble_group_04`),
            areaTrouble: find(`${r.unique_id}_trouble`), chime: find(`${r.unique_id}_chime_enabled`),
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

    unused(number) { return this._hass?.states?.[this.zoneIds.get(number)]?.attributes?.zone_definition === 0; }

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
          if (!this.zoneIds.has(n) || this.unused(n) || (this.areaScoped && !allowed?.has(n))) continue;
          placed.add(n);
          list.push({ key: `zone-${area.number}-${n}`, area: home, zone: n, open: online && this.read(this.zoneIds.get(n)) === true, lines: this.zonePage(n, online) });
        }
      });
      // Hela panelens läge behåller den gamla systemöversikten. I valt
      // område får okända eller ej tilldelade sektioner inte läcka in.
      if (!this.areaScoped) {
        for (const n of this.zoneIds.keys()) if (!placed.has(n) && !this.unused(n)) list.push({ key: `zone-x-${n}`, zone: n, open: online && this.read(this.zoneIds.get(n)) === true, lines: this.zonePage(n, online) });
      } else if (allowed === undefined && online) {
        list.push({ key: "membership-unknown", area: `area-${this.areas[0].number}`, lines: ["Sektioner", "Okänd tilldeln."] });
      }
      const word = (id, bad, good) => { const v = online ? this.read(id) : undefined; return v === undefined ? "Okänt" : v ? bad : good; };
      list.push({ key: "trouble", lines: ["Systemfel", this.fullLayout && online && this.areas.some((a) => this.read(a.areaTrouble)) ? "Fel finns" : word(this.areas[0].trouble, "Fel finns", "Inga fel")] });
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
        if ((this.areaScoped && !allowed?.has(n)) || this.unused(n)) continue;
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
      const trouble = online ? this.anyTrouble(shown.length ? page : {}) : undefined, ac = online ? this.read(this.areas[0].ac) : undefined;
      return {
        ready: known("ready") ? shown.every((s) => s.ready) : undefined,
        armed: shown.some((s) => s.armed) ? true : known("armed") ? false : undefined,
        trouble, ac: ac === undefined ? undefined : !ac,
      };
    }

    anyTrouble(page) {
      const panel = this.read(this.areas[0].trouble);
      if (!this.fullLayout || panel) return panel;
      if (this.faults().some((f) => f.name && !f.unknown)) return true;
      return this.areas.some((a) => (!page.area || page.area === `area-${a.number}`) && this.read(a.areaTrouble)) || panel;
    }

    turnPage(step) {
      if (this.pending) return;
      if (this.fault) { this.turnFault(step); this.render(); return; }
      this.clearPIN();
      this.notice = null;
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
      [this.idleTimer, this.retryTimer, this.eventTimer, this.rotateTimer, this.pinTimer, this.requestTimer, this.noticeTimer].forEach(clearTimeout);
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
    // Koden finns bara i #pin, skickas en gång och raderas före anropet. Kommandon gäller kortets
    // områden, bläddring ändrar aldrig vad som styrs. trial_keypad: fyra siffror skickar direkt,
    // annars krävs * som separat bekräftelse.
    clearPIN() { this.#pin = ""; this.wanted = this.intent = this.ask = this.star = this.fault = null; clearTimeout(this.pinTimer); }
    say(line1, line2, hint = "", sticky = false) {
      this.notice = { lines: [line1, line2], hint };
      clearTimeout(this.noticeTimer);
      if (!sticky) this.noticeTimer = setTimeout(() => { this.notice = null; this.render(); }, NOTICE_TIME);
    }
    startPinTimer(ms = PIN_TIME) { clearTimeout(this.pinTimer); this.pinTimer = setTimeout(() => { this.clearPIN(); this.render(); }, ms); }
    get scopeName() { return this.areas.length > 1 ? "Alla områden" : this.areas[0]?.name || "DSC Neo"; }
    hasService(name) { return !!this._hass?.services?.dsc_neo_itv2?.[name]; }

    // Områdenas lägen, eller null om något är okänt eller styrning inte är möjlig just nu.
    modes() {
      if (!this.fullLayout || this.preview || this.pending || !this.areas.length || this._hass?.connected === false
          || typeof this._hass?.callService !== "function" || !this.areas.every((a) => this.areaState(a).ok)) return null;
      return this.areas.map((a) => this._hass.states[a.entity].state);
    }
    // Enbart kod: tillkopplar när allt är frånkopplat, frånkopplar när allt är tillkopplat.
    toggleKind() {
      const modes = this.modes();
      if (!modes) return null;
      if (modes.every((m) => m === "disarmed")) return "arm";
      return modes.every((m) => ON_STATES.includes(m)) ? "disarm" : null;
    }
    // Varför en funktion är spärrad, eller null om den är tillåten.
    blockedBy(kind) {
      const modes = this.modes();
      if (!modes) return "Okänd status";
      if (kind === "disarm") return modes.every((m) => ON_STATES.includes(m)) ? null : "Redan av";
      if (kind === "exit") {
        return modes.every((m) => /^armed_/.test(m)) && this.areas.every((a) => this._hass.states[a.entity].attributes.is_quick_exit === false) ? null : "Ej tillgänglig";
      }
      if (!modes.every((m) => m === "disarmed")) return "Frånkoppla först";
      if (!this.areas.every((a) => this.areaState(a).ready === true)) return "Ej klar";
      const feature = KINDS[kind].feature;
      return this.areas.every((a) => !feature || Number(this._hass.states[a.entity].attributes.supported_features) & feature) ? null : "Stöds ej";
    }

    inputKey(key) {
      if (!this.fullLayout || this.preview || this.pending || !this.areas.length) return;
      this.notice = null;
      if (key === "*" && !this.trialKeypad && /^(\d{4}|\d{6})$/.test(this.#pin)) { this.submitCode(); return; }
      if (key === "*" || key === "#") {
        this.clearPIN();
        this.page = null;
        if (key === "*") { this.star = true; this.startPinTimer(ASK_TIME); }
        this.render();
        return;
      }
      if (!/^\d$/.test(key) || this.fault) return; // i fellistan gäller bara pilarna, * och #
      if (this.star) {
        this.clearPIN();
        if (key === "2") { this.openFaults(); this.render(); return; }
      }
      if (this.ask) this.clearPIN();
      const kind = this.wanted || this.toggleKind();
      const blocked = kind ? this.blockedBy(kind) : this.modes() ? "Blandat läge" : "Okänd status";
      if (blocked) { this.clearPIN(); this.say(this.scopeName, blocked); this.render(); return; }
      this.intent = kind;
      if (this.#pin.length < (this.trialKeypad ? 4 : 6)) this.#pin += key;
      if (this.trialKeypad && this.#pin.length === 4) { this.submitCode(); return; }
      this.startPinTimer();
      this.render();
    }

    // * 2 som på panelen: aktuella fel, ett i taget. Varje fel: { key, lines }.
    faults() {
      const list = [], system = this._hass?.states?.[this.areas[0].trouble];
      for (const { group } of system?.attributes?.active_groups || []) list.push({ key: `g${group}`, group, text: FAULTS[group] || `Felgrupp ${group}` });
      const seen = new Set();
      for (const { zone, lines } of this.pages()) {
        if (!zone || seen.has(zone)) continue;
        seen.add(zone);
        const a = this._hass.states[this.zoneIds.get(zone)]?.attributes || {};
        for (const [flag, group, text] of [["is_trouble", 5, "Fel"], ["is_low_battery", 6, "Lågt batteri"], ["is_tamper", 7, "Sabotage"]]) {
          if (a[flag]) list.push({ key: `z${zone}-${group}`, group, name: lines[0], text: `Sekt ${zone} ${text}`.length <= COLS - 2 ? `Sekt ${zone} ${text}` : `${zone} ${text}` });
        }
      }
      // Panelen kan rapportera att det finns fel utan att tala om vilket.
      if (!list.length) {
        for (const a of this.areas) if (this.read(a.areaTrouble)) list.push({ key: `a${a.number}`, group: 0, name: `Fel: ${a.name}`, text: "Orsak okänd", unknown: true });
        if (!list.length && this.read(this.areas[0].trouble)) list.push({ key: "s", group: 0, name: "Systemfel", text: "Orsak okänd", unknown: true });
      }
      // Pekar panelen bara ut "enhet" men sektionen är känd räcker sektionen.
      return list.filter((f) => f.name || !list.some((o) => o.name && o.group === f.group)).sort((a, b) => a.group - b.group);
    }
    openFaults() {
      if (!this.areas.some((a) => this.areaState(a).ok)) { this.say("Fel", "Okänd status"); return; }
      const first = this.faults()[0];
      if (!first) { this.say("Inga fel", "rapporterade"); return; }
      this.fault = { key: first.key, index: 0 };
      this.startPinTimer(IDLE_TIME);
    }
    // Felet som visas. Försvinner det under tiden visas nästa på samma plats.
    currentFault() {
      const list = this.faults(), same = list.findIndex((f) => f.key === this.fault.key);
      const index = same >= 0 ? same : Math.min(this.fault.index, list.length - 1);
      return { list, index, fault: list[index] };
    }
    turnFault(step) {
      const { list, index } = this.currentFault();
      if (!list.length) { this.clearPIN(); return; }
      const next = (index + step + list.length) % list.length;
      this.fault = { key: list[next].key, index: next };
      this.startPinTimer(IDLE_TIME);
    }

    functionKey(name) {
      if (!this.fullLayout || this.preview || this.pending || !this.areas.length) return;
      this.notice = null;
      if (name === "home" || name === "away") {
        const blocked = this.blockedBy(name);
        if (blocked) { this.clearPIN(); this.say(this.scopeName, blocked); }
        else { this.ask = null; this.wanted = this.intent = name; this.startPinTimer(); }
      } else if (name === "exit") this.quickKey();
      else if (name === "chime") this.chimeKey();
      else { this.clearPIN(); this.say("Återställning", "Använd panelen"); }
      this.render();
    }

    // Som [*][0] på panelen: frånkopplat = larma utan kod, tillkopplat = snabbutgång.
    quickKey() {
      const again = this.ask === "quick";
      this.clearPIN();
      const kind = this.toggleKind() === "disarm" ? "exit" : "quick", blocked = this.blockedBy(kind);
      if (blocked) this.say(this.scopeName, blocked);
      else if (!this.trialKeypad || !this.hasService("keypad_trial")) this.say("Snabbutgång", "Ej tillgänglig");
      else if (kind === "exit" || again) this.send(kind);
      else { this.ask = "quick"; this.startPinTimer(ASK_TIME); }
    }
    // Slår om dörrsignalen i panelen. Vilka sektioner som låter bestäms av panelens programmering.
    chimeKey() {
      this.clearPIN();
      const now = this.areas.map((a) => (this.areaState(a).ok ? this.read(a.chime) : undefined));
      if (now.includes(undefined)) this.say("Dörrsignal", "Okänd status");
      else if (!this.hasService("door_chime")) this.say("Dörrsignal", now.every(Boolean) ? "På" : "Av", "Dörrsignalen kan ännu bara ändras på den fysiska panelen.");
      else this.send("chime", "", !now.every(Boolean));
    }

    submitCode() {
      const kind = this.intent, code = this.#pin, blocked = kind ? this.blockedBy(kind) : "Avbrutet";
      this.clearPIN();
      if (blocked) { this.say(this.scopeName, blocked); this.render(); return; }
      this.send(kind, code);
    }

    async send(kind, code = "", enabled) {
      const entryId = this.areas[0].entryId, partitions = this.areas.map((a) => a.number), targets = this.areas.map((a) => a.entity);
      if (this.pending || this.areas.some((a) => a.entryId !== entryId)) return;
      const request = this.pending = { kind, enabled, ack: false };
      const fail = (text, hint = "Kontrollera den fysiska panelen.") => {
        if (this.pending !== request) return;
        clearTimeout(this.requestTimer);
        this.pending = null;
        this.say(this.scopeName, text, hint, true);
        this.render();
      };
      this.requestTimer = setTimeout(() => fail("Ej bekräftat!"), REQUEST_TIME);
      this.render();
      const own = { entry_id: entryId, partitions };
      const direct = this.trialKeypad && this.hasService("keypad_trial");
      const call = kind === "quick" ? ["dsc_neo_itv2", "keypad_trial", { ...own, mode: "quick" }]
        : kind === "chime" ? ["dsc_neo_itv2", "door_chime", { ...own, enabled }]
        : kind === "exit" ? ["dsc_neo_itv2", "keypad_trial", { ...own, mode: "exit" }]
        : direct && (kind === "arm" || kind === "disarm") ? ["dsc_neo_itv2", "keypad_trial", { ...own, mode: kind, code }]
        : ["alarm_control_panel", KINDS[kind].service, { code }, { entity_id: targets }];
      try {
        await this._hass.callService(call[0], call[1], call[2], call[3], false);
        request.ack = true;
        this.checkCommandStatus();
        this.render();
      } catch (error) {
        // Bara panelens eget svar får visas som fel kod.
        if (/(?:^|:\s*)Wrong code\.?$/i.test(String(error?.message || "").trim())) fail("Fel kod", "");
        else fail("Ej bekräftat!");
      }
    }

    // Ett kommando visas aldrig som lyckat förrän panelens status har ändrats.
    checkCommandStatus() {
      if (!this.fullLayout || !this.areas.length) return;
      if (this.fault && this.areas.some((a) => this.areaState(a).alarm)) this.clearPIN(); // larm går alltid före
      if (this.areas.some((a) => !this.areaState(a).ok)) {
        if (this.#pin || this.wanted || this.ask || this.star || this.fault) this.clearPIN();
        if (this.pending) {
          this.pending = null;
          clearTimeout(this.requestTimer);
          this.say(this.scopeName, "Kontakt bruten!", "Kontrollera den fysiska panelen.", true);
        }
        return;
      }
      const p = this.pending;
      if (p) {
        const done = p.ack && this.areas.every((a) => {
          const e = this._hass.states[a.entity];
          if (p.kind === "disarm") return e.state === "disarmed";
          if (p.kind === "exit") return e.attributes.is_quick_exit === true;
          if (p.kind === "chime") return this.read(a.chime) === p.enabled;
          return e.state === "arming" || /^armed_/.test(e.state); // sektionstyperna avgör hemma eller borta
        });
        if (done) {
          this.pending = null;
          clearTimeout(this.requestTimer);
          if (p.kind === "chime") this.say("Dörrsignal", p.enabled ? "På" : "Av");
        }
        return;
      }
      // Ändras läget medan koden slås in får samma siffror inte betyda något annat.
      const kind = this.ask || this.intent;
      if (kind && this.blockedBy(kind)) { this.clearPIN(); this.say(this.scopeName, "Läget ändrades"); }
    }

    // Texter som tillfälligt ersätter bläddringen: [rad 1, rad 2, förklaring under panelen].
    keypadText() {
      if (!this.fullLayout) return null;
      if (this.pending) return [this.scopeName, "Skickat, väntar", "Väntar på att larmet ska bekräfta."];
      if (this.star) return ["Tryck 2", "för att visa fel", "# avbryter."];
      if (this.fault) {
        const { list, index, fault } = this.currentFault(), place = `Fel ${index + 1} av ${list.length}`;
        if (!fault) return ["Inga fel", "rapporterade", "# avslutar."];
        const text = list.length > 1 && fault.text.length <= COLS - 2 ? `${fit(fault.text, COLS - 2)}<>` : fault.text;
        return [fault.name || place, text, `${place}. ${fault.unknown ? "Larmet har inte lämnat orsaken, se den fysiska panelen. " : ""}${list.length > 1 ? "Pilarna bläddrar, " : ""}# avslutar.`];
      }
      if (this.ask) return ["Larma utan kod?", "Tryck igen = Ja", `${this.scopeName}: tryck på samma knapp igen för att larma på, # avbryter.`];
      if (this.#pin || this.wanted) {
        const complete = !this.trialKeypad && /^(\d{4}|\d{6})$/.test(this.#pin);
        const text = this.#pin ? `Kod: ${"*".repeat(this.#pin.length)}` : "Ange kod";
        return [KINDS[this.intent].label, complete ? `${text.padEnd(11)} *=Ja` : text, `${this.scopeName}. # avbryter.`];
      }
      return this.notice ? [...this.notice.lines, this.notice.hint] : null;
    }

    renderPanel() {
      const names = this.areas.map((a) => a.name), $ = (s) => this.shadowRoot.querySelector(s);
      // Styrs flera områden på en gång ska det alltid synas.
      $(".scope").textContent = names.length > 1 ? `Styr alla: ${names.join(" + ")}` : "";
      $(".hint").textContent = this.keypadText()?.[2] || "";
      this.shadowRoot.querySelectorAll("[data-action]").forEach((b) => b.classList.toggle("selected", b.dataset.action === (this.ask ? "exit" : this.wanted)));
    }

    buildPanel() {
      const at = (cls, tag, [x, y], [w, h], attrs, body = "") => `<${tag} class="at ${cls}" style="--x:${x};--y:${y};--bw:${w};--bh:${h}" ${attrs}>${body}</${tag}>`;
      const L = LAYOUT, keyName = { "*": this.trialKeypad ? "Stjärna: radera" : "Stjärna: bekräfta", "#": "Fyrkant: avbryt" };
      const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"];
      this.shadowRoot.innerHTML = `<style>${PANEL_CSS}</style><ha-card><div class="wrap"><div class="scope"></div>
        <div class="panel" style="--w:${L.w};--h:${L.h};--fs:44">${SHELL}
          ${at("lcd", "div", L.lcd, L.lcd.slice(2), 'aria-hidden="true"', LCD_SVG)}
          ${at("bar", "div", L.bar, L.bar.slice(2), 'aria-hidden="true"')}
          ${Object.keys(LAMPS).map((n, i) => at(`lamp ${n}`, "div", L.lamps[i], [L.lamp, L.lamp], `data-lamp="${n}" role="img"`, ICON[n])).join("")}
          ${[[-1, "Föregående", "prev"], [1, "Nästa", "next"]].map(([s, label, i], n) => at("btn nav", "button", L.nav[n], L.navSize, `type="button" data-step="${s}" aria-label="${label}"`, ICON[i])).join("")}
          ${["fire", "fire", "medical", "medical", "police", "police"].map((n, i) => at("btn deco", "span", L.deco[i], L.decoSize, 'aria-hidden="true"', ICON[n])).join("")}
          ${keys.map((k, i) => at(`btn key${k === "*" ? " star" : ""}`, "button", [L.keyX[i % 3], L.keyY[Math.floor(i / 3)]], L.key, `type="button" data-key="${k}" aria-label="${keyName[k] || k}"`, k)).join("")}
          ${Object.entries(FUNCTIONS).map(([n, label], i) => at("btn func", "button", L.func[i], L.funcSize, `type="button" data-action="${n}" aria-label="${label}" title="${label}"`, ICON[n])).join("")}
          <div class="sr" role="status" aria-live="polite"></div>
        </div><div class="hint"></div></div></ha-card>`;
      const all = (s) => [...this.shadowRoot.querySelectorAll(s)];
      all("[data-key]").forEach((b) => b.addEventListener("click", () => this.inputKey(b.dataset.key)));
      all("[data-action]").forEach((b) => b.addEventListener("click", () => this.functionKey(b.dataset.action)));
      this.shadowRoot.querySelector(".wrap").addEventListener("keydown", (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || !/^[\d*#]$/.test(e.key)) return;
        e.preventDefault();
        e.stopPropagation();
        this.inputKey(e.key);
      });
    }

    // ---------- Visning ----------
    view() {
      const pages = this.pages(), page = pages[this.pageIndex(pages)];
      const own = this.keypadText(), shown = own || page.lines, lines = shown.slice(0, 2).map((l) => fit(l));
      if (this.fullLayout && !own && this.areas.length && page.lines[1].length <= COLS - 2) lines[1] = fit(page.lines[1], COLS - 2) + "<>";
      return { lines, spoken: shown.slice(0, 2).join(". "), offline: !!page.offline, alarm: pages.some((p) => p.alarm), lamps: this.lamps(page) };
    }

    build() {
      const lcd = `<div class="lcd" aria-hidden="true"><svg viewBox="0 0 95 ${(ROW_PITCH + 8 * DOT_H).toFixed(2)}"><path class="ghost"/><path class="ink"/></svg></div>
        <div class="lamps">${Object.keys(LAMPS).map((n) => `<div class="lamp ${n}" data-lamp="${n}" role="img"><svg viewBox="0 0 24 24" aria-hidden="true">${LAMP_ICONS[n]}</svg></div>`).join("")}</div>`;
      const prev = `<button type="button" data-step="-1" aria-label="Föregående">${arrow("M16 4 7 12l9 8")}</button>`;
      const next = `<button type="button" data-step="1" aria-label="Nästa">${arrow("m8 4 9 8-9 8")}</button>`;
      const sr = `<div class="sr" role="status" aria-live="polite"></div>`;
      if (!this.fullLayout) {
        this.shadowRoot.innerHTML = `<style>${CSS}</style><ha-card><div class="row">${prev}${lcd}${next}${sr}</div></ha-card>`;
      } else this.buildPanel();
      const $ = (s) => this.shadowRoot.querySelector(s);
      this._el = { row: $(".row") || $(".wrap"), ink: $(".ink"), live: $(".sr"), lamps: [...this.shadowRoot.querySelectorAll("[data-lamp]")] };
      this._lcd = null;
      $(".ghost").setAttribute("d", Array.from({ length: 32 }, (_, i) => `M${(i % 16) * 6} ${(i >> 4) * ROW_PITCH}h4.9v${8 * DOT_H}h-4.9z`).join(""));
      this.shadowRoot.querySelectorAll("[data-step]").forEach((b) => b.addEventListener("click", () => this.turnPage(Number(b.dataset.step))));
    }

    render() {
      const rotating = this.scheduleRotation();
      if (!this._el) return;
      const v = this.view(), text = v.lines.join("\n");
      if (text !== this._lcd) { this._lcd = text; this._el.ink.setAttribute("d", lcdPath(v.lines)); if (!rotating || this.keypadText()) this._el.live.textContent = v.spoken; }
      this._el.lamps.forEach((el) => {
        const name = el.dataset.lamp, on = v.lamps[name];
        el.classList.toggle("on", on === true);
        el.setAttribute("aria-label", `${LAMPS[name]}: ${on === undefined ? "okänt" : on ? "ja" : "nej"}`);
      });
      this._el.row.classList.toggle("offline", v.offline);
      this._el.row.classList.toggle("alarm", v.alarm);
      if (this.fullLayout) this.renderPanel();
    }
  }

  if (!customElements.get("dsc-lcd-card")) customElements.define("dsc-lcd-card", DscLcdCard);
  window.customCards = window.customCards || [];
  if (!window.customCards.some((c) => c.type === "dsc-lcd-card")) {
    window.customCards.push({ type: "dsc-lcd-card", name: "DSC LCD", description: "Visar valt larmområde med egna och gemensamma sektioner", documentationURL: "https://github.com/Casca80/dsc-lcd-card" });
  }
})();
