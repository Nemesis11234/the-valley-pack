// priority: 10
// The Valley 방송 시스템 (1단계: 템플릿 채팅)
// priority 10: chatColors.js가 채팅을 취소하기 전에 반응하려고 먼저 불러옴
// 구독자 × 화제성 = 시청자. 모든 변동은 이유와 함께 표시된다.
// 상태는 player.persistentData(tv*)에 저장, 화면 채팅·대기열은 메모리에만.

console.info("[TheValley] stream.js loaded");

const TV = global.TV_CONFIG;
const TV_ACTIVE = {}; // uuid -> 메모리 상태
const TV_TICKS_PER_SEC = 20;

// ───────────── 기본 유틸 ─────────────

// 이 서버의 Rhino는 일부 마인크래프트 함수 이름(getYRot, getTag 등)을 못 찾고 같은 이름의 필드만 보여줌.
// 함수가 있으면 함수를, 없으면 필드를 읽는다. (2026-11-10 실서버 진단으로 확인)
function tvG(obj, field, method) {
  if (obj == null) return undefined;
  if (method && typeof obj[method] === "function") return obj[method]();
  return obj[field];
}

// ───────────── 한국어 이름 ─────────────
// 서버는 영어 이름만 알아서, 서버를 켤 때 만든 표(thevalley_ai/ko_names.json, 모드들의 ko_kr.json을 모은 것)로 바꿈
const TV_KO = { map: null, tried: false };

function tvKo(key) {
  if (!key) return null;
  if (!TV_KO.tried) {
    TV_KO.tried = true;
    try {
      TV_KO.map = JsonIO.read("thevalley_ai/ko_names.json");
    } catch (err) {
      TV_KO.map = null;
    }
    console.info("[TheValley] 한국어 이름표 " + (TV_KO.map ? "불러옴" : "없음 (영어 이름 사용)"));
  }
  if (!TV_KO.map) return null;
  try {
    let v = typeof TV_KO.map.get === "function" ? TV_KO.map.get(String(key)) : TV_KO.map[String(key)];
    return v == null ? null : String(v);
  } catch (err) {
    return null;
  }
}

// 아이템 이름 (이름표로 바꾼 아이템은 그 이름 그대로)
function tvStackName(st) {
  try {
    let custom = typeof st.hasCustomHoverName === "function" && st.hasCustomHoverName();
    if (!custom) {
      let key = tvG(st, "descriptionId", "getDescriptionId");
      let ko = tvKo(key);
      if (ko) return ko;
    }
    return String(st.hoverName.string).replace(/[\[\]]/g, "");
  } catch (err) {
    return String(st.id || "?");
  }
}

// 몹 이름 (이름표 붙인 몹은 그 이름)
function tvEntityName(e) {
  try {
    if (typeof e.hasCustomName === "function" && e.hasCustomName()) return String(e.displayName.string);
    let t = e.type;
    let s = String(t);
    let key = s.indexOf("entity.") == 0 ? s : s.indexOf(":") > 0 ? "entity." + s.replace(":", ".") : tvG(t, "descriptionId", "getDescriptionId");
    let ko = tvKo(key);
    if (ko) return ko;
  } catch (err) {
    // 아래 영어 이름
  }
  return String(e.displayName.string);
}

function tvBlockName(id) {
  let s = String(id);
  return tvKo("block." + s.replace(":", ".")) || s.split(":")[1] || s;
}

function tvNow() {
  return Date.now();
}
function tvRand(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}
function tvFmt(n) {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}
function tvJson(obj) {
  return JSON.stringify(obj);
}
function tvName(player) {
  return String(player.username);
}
function tvDay(server) {
  return Math.floor(Number(server.overworld().getDayTime()) / 24000);
}
function tvFill(text, vars) {
  let out = String(text);
  Object.keys(vars || {}).forEach((k) => {
    out = out.split("{" + k + "}").join(String(vars[k]));
  });
  return out;
}

function tvMem(player) {
  let id = String(player.uuid);
  if (!TV_ACTIVE[id]) {
    TV_ACTIVE[id] = {
      lastActive: tvNow(),
      lastYaw: 0,
      lastPitch: 0,
      chat: [], // {t, name, color, msg}
      queue: [], // {at, line}
      changes: [], // 최근 변동 기록
      lastBalance: null,
      organicAcc: 0,
      mission: null,
      lastMissionEnd: 0,
      lastIdleChat: tvNow(),
      idleGap: 15000,
      afkAnnounced: false,
      lastViewers: -1,
    };
  }
  return TV_ACTIVE[id];
}

// ───────────── 저장 상태 ─────────────

// 전원 초기화 번호: 서버에 저장된 번호와 플레이어 번호가 다르면 다음 접속 때 방송 데이터를 새로 시작
function tvServerEpoch(server) {
  let ep = server.persistentData.tvResetEpoch;
  return ep ? String(ep) : "0";
}

function tvData(player) {
  let pd = player.persistentData;
  let epoch = tvServerEpoch(player.server);
  if (pd.tvInit == 1 && String(pd.tvEpoch || "0") != epoch) pd.tvInit = 0;
  if (pd.tvInit != 1) {
    pd.tvEpoch = epoch;
    pd.tvInit = 1;
    pd.tvOn = TV.defaultOn ? 1 : 0;
    pd.tvChatOn = 1;
    pd.tvSubs = TV.startSubs;
    pd.tvPaidSubs = 0;
    pd.tvPaidPlaySec = 0;
    pd.tvTrain = "{}";
    pd.tvHype = 0;
    pd.tvPending = 0;
    pd.tvDonatedTotal = 0;
    pd.tvSkullBest = 0;
    pd.tvFirsts = "{}";
    pd.tvDaily = "{}";
    pd.tvDailyDay = -1;
    pd.tvRegulars = "";
    pd.tvDonorTot = "";
    pd.tvMemories = "[]";
  }
  // 숫자가 깨졌으면(NaN) 복구
  ["tvPending", "tvDonatedTotal", "tvHype", "tvSkullBest"].forEach((k) => {
    if (!isFinite(Number(pd[k]))) pd[k] = 0;
  });
  if (!isFinite(Number(pd.tvSubs))) pd.tvSubs = TV.startSubs;
  return pd;
}
function tvIsOn(player) {
  return Number(tvData(player).tvOn) == 1;
}
function tvSubs(player) {
  return Number(tvData(player).tvSubs) || 0;
}
function tvHype(player) {
  return Number(tvData(player).tvHype) || 0;
}
// 채팅 분주함 0~1: 시청자 10명 0.33, 100명 0.67, 1,000명 이상 1
function tvBusy(player) {
  let v = Math.max(1, tvViewers(player));
  return Math.max(0, Math.min(1, Math.log(v) / Math.log(10) / 3));
}

function tvViewers(player) {
  return Math.round(tvSubs(player) * (1 + tvHype(player) / 100));
}
function tvTier(player) {
  let subs = tvSubs(player);
  let tier = TV.tiers[0];
  TV.tiers.forEach((t) => {
    if (subs >= t.minSubs) tier = t;
  });
  return tier;
}
function tvGetObj(player, key) {
  try {
    return JSON.parse(String(tvData(player)[key] || "{}"));
  } catch (e) {
    return {};
  }
}
function tvSetObj(player, key, obj) {
  tvData(player)[key] = tvJson(obj);
}

// 처음이면 true를 돌려주고 기록
function tvFirst(player, key) {
  let firsts = tvGetObj(player, "tvFirsts");
  if (firsts[key]) return false;
  firsts[key] = 1;
  tvSetObj(player, "tvFirsts", firsts);
  return true;
}

// 같은 행동 반복 시 효과 감소 (아침마다 초기화): 1, 1/2, 1/3 ...
function tvDaily(player, key) {
  let pd = tvData(player);
  let day = tvDay(player.server);
  let daily = tvGetObj(player, "tvDaily");
  if (Number(pd.tvDailyDay) != day) {
    daily = {};
    pd.tvDailyDay = day;
  }
  daily[key] = (daily[key] || 0) + 1;
  tvSetObj(player, "tvDaily", daily);
  return 1 / daily[key];
}

// ───────────── 화면 표시 ─────────────

// 화면 글자는 § 색 코드만 쓸 수 있어서 가장 가까운 색으로 바꿈
const TV_MC_COLORS = [
  ["0", 0, 0, 0], ["1", 0, 0, 170], ["2", 0, 170, 0], ["3", 0, 170, 170],
  ["4", 170, 0, 0], ["5", 170, 0, 170], ["6", 255, 170, 0], ["7", 170, 170, 170],
  ["8", 85, 85, 85], ["9", 85, 85, 255], ["a", 85, 255, 85], ["b", 85, 255, 255],
  ["c", 255, 85, 85], ["d", 255, 85, 255], ["e", 255, 255, 85], ["f", 255, 255, 255],
];
function tvMcCode(hex) {
  let h = String(hex || "#FFFFFF").replace("#", "");
  let r = parseInt(h.substr(0, 2), 16), g = parseInt(h.substr(2, 2), 16), b = parseInt(h.substr(4, 2), 16);
  let best = "f", bestD = 1e9;
  TV_MC_COLORS.forEach((c) => {
    if (c[0] == "0" || c[0] == "1" || c[0] == "8") return; // 너무 어두운 색 제외
    let d = (c[1] - r) * (c[1] - r) + (c[2] - g) * (c[2] - g) + (c[3] - b) * (c[3] - b);
    if (d < bestD) { bestD = d; best = c[0]; }
  });
  return "§" + best;
}

function tvActionbar(player, text, color) {
  player.server.runCommandSilent(
    `title ${tvName(player)} actionbar ${tvJson({ text: text, color: color || "#F2C14E" })}`
  );
}

// 채팅창 설정 (각자): 위치 · 줄 수 · 글자 크기
const TV_OVERLAY_POS = [
  { key: "left", name: "왼쪽 가운데" },
  { key: "left_top", name: "왼쪽 위" },
  { key: "right_bottom", name: "오른쪽 아래" },
];
const TV_OVERLAY_LINES = [4, 6, 8, 10];
const TV_OVERLAY_SCALES = [0.75, 1, 1.25];
const TV_OVERLAY_MAX_LINES = 10;

function tvOverlay(player) {
  let pd = tvData(player);
  let pos = String(pd.tvOvPos || "left");
  if (!TV_OVERLAY_POS.some((p) => p.key == pos)) pos = "left";
  let lines = Number(pd.tvOvLines) || TV.chatLines;
  if (TV_OVERLAY_LINES.indexOf(lines) < 0) lines = TV.chatLines;
  let scale = Number(pd.tvOvScale) || 1;
  if (TV_OVERLAY_SCALES.indexOf(scale) < 0) scale = 1;
  return { pos: pos, lines: lines, scale: scale };
}

function tvRenderChat(player) {
  let mem = tvMem(player);
  let now = tvNow();
  let ov = tvOverlay(player);
  mem.chat = mem.chat.filter((l) => now - l.t < TV.chatLineLifeSec * 1000).slice(-TV_OVERLAY_MAX_LINES);
  let show = Number(tvData(player).tvChatOn) == 1 && tvIsOn(player);
  let step = Math.round(11 * ov.scale);
  let right = ov.pos == "right_bottom";
  let alignX = right ? "right" : "left";
  let alignY = ov.pos == "left" ? "center" : ov.pos == "left_top" ? "top" : "bottom";
  let x = right ? -5 : 5;
  // 제목 줄의 y와 첫 줄의 y
  let titleY = ov.pos == "left" ? -14 - ov.lines * step / 2 : ov.pos == "left_top" ? 48 : -70 - ov.lines * step;
  let paint = {};
  for (let i = 0; i < TV_OVERLAY_MAX_LINES; i++) {
    let line = show && i < ov.lines ? mem.chat[mem.chat.length - ov.lines + i] : null;
    let y = titleY + step + 3 + i * step;
    let id = `tvChat${i}`;
    if (line) {
      let body = `${tvDonorCode(player, line.name)}${line.name}§r§f: ${line.gold ? "§e" : ""}${line.msg}`;
      paint[id + "Shadow"] = { type: "text", x: x + 1, z: -1, y: y + 1, text: line.name + ": " + line.msg, color: "#000000", alignX: alignX, alignY: alignY, scale: ov.scale };
      paint[id] = { type: "text", x: x, y: y, text: body, color: "#FFFFFF", alignX: alignX, alignY: alignY, scale: ov.scale };
    } else {
      paint[id + "Shadow"] = { type: "text", x: x + 1, z: -1, y: y + 1, text: "", alignX: alignX, alignY: alignY, scale: ov.scale };
      paint[id] = { type: "text", x: x, y: y, text: "", alignX: alignX, alignY: alignY, scale: ov.scale };
    }
  }
  let title = show ? `● LIVE  시청자 ${tvFmt(tvViewers(player))}` : "";
  paint.tvChatTitleShadow = { type: "text", x: x + 1, z: -1, y: titleY + 1, text: title, color: "#000000", alignX: alignX, alignY: alignY, scale: ov.scale };
  paint.tvChatTitle = { type: "text", x: x, y: titleY, text: title, color: "#FF5555", alignX: alignX, alignY: alignY, scale: ov.scale };
  player.paint(paint);
}

// 같은 말이 30분 안에 또 나오면 사람마다 치는 버릇처럼 살짝 바꿈 (ㅋ 개수, 앞뒤 추임새)
function tvVary(msg) {
  let m = String(msg);
  let r = Math.random();
  if (/ㅋㅋ/.test(m) && r < 0.4) {
    let n = 2 + Math.floor(Math.random() * 5);
    let k = "";
    for (let i = 0; i < n; i++) k += "ㅋ"; // 이 Rhino엔 String.repeat가 없을 수 있음
    return m.replace(/ㅋ{2,}/, k);
  }
  if (r < 0.55 && !/^(아|와|ㄹㅇ|진짜) /.test(m) && m.length > 2) return tvRand(["아 ", "와 ", "ㄹㅇ ", "진짜 "]) + m;
  if (r < 0.75 && !/[ㅋ?!.]$/.test(m)) return m + tvRand([" ㅋㅋ", " ㅋㅋㅋ", "..", "ㅋㅋ"]);
  if (r < 0.9 && m.indexOf(" ") > 0) return m.replace(/ /g, "");
  return m;
}

function tvPushChat(player, name, color, msg, gold) {
  let mem = tvMem(player);
  // 시청자 채팅만 (후원·매니저·@답장·시스템 줄은 그대로)
  if (!gold && msg && !/^[\[@●]/.test(String(msg)) && String(name).indexOf("[") < 0) {
    // 스트리머 조련(애칭·인사·규칙·혼낸 말) 반영 (streamTrain.js). null이면 안 나옴
    if (typeof tvTrainFilter == "function") {
      msg = tvTrainFilter(player, name, msg);
      if (msg == null) return;
    }
    let seen = mem.msgSeen || (mem.msgSeen = {});
    let key = String(msg);
    let nowT = tvNow();
    if (seen[key] && nowT - seen[key] < 1800000 && key.length > 1) msg = tvVary(key);
    seen[key] = nowT;
    if (Object.keys(seen).length > 400) Object.keys(seen).forEach((k) => { if (nowT - seen[k] > 1800000) delete seen[k]; });
  }
  mem.chat.push({ t: tvNow(), name: name, color: color, msg: msg, gold: !!gold });
  tvRenderChat(player);
  // 실제 방송 채팅 기록 (나중에 어색한 채팅 찾아 고치는 용도, logs/kubejs/server.log)
  if (TV.chatLog) console.info(`[TVCHAT] ${tvName(player)} ${tvViewers(player)} | ${name}: ${msg}`);
}

// 시청자 채팅 n줄을 0~spread초에 걸쳐 흘려보냄
function tvViewerChat(player, category, vars, count, spreadSec) {
  if (!tvIsOn(player)) return;
  let lines = global.TV_TEMPLATES[category];
  if (!lines) return;
  let mem = tvMem(player);
  let n = count || 3 + Math.floor(Math.random() * 3) + Math.round(tvBusy(player) * 4);
  let used = {};
  // 15분 안에 이 방송에서 나온 문장은 피함 (진짜 채팅처럼 같은 말 반복 X)
  mem.usedLines = mem.usedLines || {};
  let nowT = tvNow();
  Object.keys(mem.usedLines).forEach((k) => {
    if (nowT - mem.usedLines[k] > TV.lineRepeatMs) delete mem.usedLines[k];
    else used[k] = 1;
  });
  for (let i = 0; i < n; i++) {
    let line = tvRand(lines);
    let tries = 0;
    while (used[line] && tries++ < 8) line = tvRand(lines);
    if (used[line] && lines.length > 3) continue; // 할 말이 다 떨어지면 그냥 덜 침
    used[line] = 1;
    mem.usedLines[line] = nowT;
    let viewer = tvPickViewer(player);
    let delay = Math.random() * (spreadSec || 6) * 1000;
    let fv = { p: tvName(player) };
    Object.keys(vars || {}).forEach((k) => (fv[k] = vars[k]));
    mem.queue.push({ at: tvNow() + delay, name: viewer.name, color: viewer.color, msg: tvFill(line, fv) });
    // 큰 장면은 아무 말에나 물결, 작은 일은 웃기거나 놀란 말에만
    if (i == 0 && category != "idle" && category != "donation_small") tvEcho(player, tvNow() + delay, viewer.name, 0.3, tvNow() - (mem.bigEventAt || 0) < 3000 ? null : line);
  }
}

function tvUpdateSidebar(server) {
  server.runCommandSilent(
    `scoreboard objectives add tv_viewers dummy ${tvJson({ text: "시청자 순위", color: "#FF5555" })}`
  );
  // 오른쪽 순위는 바닐라 사이드바 대신 각자 켜고 끌 수 있는 화면 표시로 (tvRenderRank, 2026-12-01)
  server.runCommandSilent("scoreboard objectives setdisplay sidebar");
  server.runCommandSilent(`team add tv_afk ${tvJson({ text: "잠수" })}`);
  server.runCommandSilent(`team modify tv_afk prefix ${tvJson({ text: "[잠수] ", color: "gray" })}`);
}

function tvSetSidebarScore(player) {
  let server = player.server;
  if (tvIsOn(player)) {
    server.runCommandSilent(`scoreboard players set ${tvName(player)} tv_viewers ${tvViewers(player)}`);
  } else {
    server.runCommandSilent(`scoreboard players reset ${tvName(player)} tv_viewers`);
  }
}

// 화면 오른쪽 "시청자 순위" (각자 /방송 메뉴나 /방송 순위 켜기·끄기로)
const TV_RANK_MAX = 8;
function tvRankOn(player) {
  let v = tvData(player).tvRankOn;
  return v === undefined || v === null || Number(v) != 0;
}
function tvRenderRank(player) {
  let paint = {};
  let rows = [];
  if (tvRankOn(player)) {
    player.server.players.forEach((p) => {
      if (p.isFake() || !tvIsOn(p)) return;
      rows.push({ name: tvName(p), v: tvViewers(p), afk: tvAfkSec(p) > TV.afkHardSec });
    });
    rows.sort((a, b) => b.v - a.v);
  }
  let title = rows.length ? "시청자 순위" : "";
  paint.tvRankTitle = { type: "text", x: -5, y: -60, text: title, color: "#FF5555", alignX: "right", alignY: "center", scale: 0.9 };
  for (let i = 0; i < TV_RANK_MAX; i++) {
    let r = rows[i];
    let me = r && r.name == tvName(player);
    let text = r ? `${r.afk ? "§7[잠수] " : ""}${me ? "§e" : "§f"}${r.name} §c${tvFmt(r.v)}` : "";
    paint["tvRank" + i] = { type: "text", x: -5, y: -48 + i * 10, text: text, color: "#FFFFFF", alignX: "right", alignY: "center", scale: 0.9 };
  }
  player.paint(paint);
}
function tvToggleRank(player, on) {
  tvData(player).tvRankOn = on ? 1 : 0;
  tvRenderRank(player);
  player.tell(Text.of(`[방송] 화면 오른쪽 시청자 순위 ${on ? "켬" : "끔"}`).gray());
  return 1;
}

// ───────────── 최근 행동 기록 (AI 상황 설명용, 최근 90초) ─────────────

// 최근 90초 동안 한 일 (몇 개 캤는지 등). 90초 지난 기록은 빠짐
const TV_RECENT_MS = 60000;

function tvRecentPrune(acts, now) {
  Object.keys(acts).forEach((k) => {
    let a = acts[k];
    a.hits = (a.hits || []).filter((h) => now - h[0] <= TV_RECENT_MS);
    a.n = a.hits.reduce((sum, h) => sum + h[1], 0);
    if (!a.hits.length) delete acts[k];
  });
}

function tvNote(player, what, count) {
  let mem = tvMem(player);
  let now = tvNow();
  let acts = mem.recentActs || (mem.recentActs = {});
  let a = acts[what] || (acts[what] = { n: 0, t: now, hits: [] });
  a.hits.push([now, count || 1]);
  a.t = now;
  tvRecentPrune(acts, now);
}

function tvRecentSummary(player) {
  let acts = tvMem(player).recentActs || {};
  tvRecentPrune(acts, tvNow());
  return Object.keys(acts)
    .slice(0, 8)
    .map((k) => `${k} ${acts[k].n}`)
    .join(", ");
}

// ───────────── 시청자 변동 ─────────────

// hypeDelta: 화제성 점수, subsDelta: 구독자, reason: 화면에 보일 이유
function tvChange(player, hypeDelta, subsDelta, reason) {
  if (!tvIsOn(player)) return;
  let pd = tvData(player);
  let before = tvViewers(player);
  pd.tvHype = Math.max(0, Math.min(TV.hypeMax, tvHype(player) + hypeDelta));
  if (subsDelta) pd.tvSubs = Math.max(TV.startSubs, tvSubs(player) + subsDelta);
  let after = tvViewers(player);
  let diff = after - before;
  let mem = tvMem(player);
  mem.changes.push({ t: tvNow(), diff: diff, subs: subsDelta || 0, reason: reason });
  if (mem.changes.length > 12) mem.changes.shift();
  if (diff != 0 || subsDelta) {
    let sign = diff >= 0 ? "+" : "";
    let subsText = subsDelta ? `  (팔로워 ${subsDelta > 0 ? "+" : ""}${subsDelta})` : "";
    tvActionbar(player, `${sign}${tvFmt(diff)} 시청자 · ${reason}${subsText}`, diff >= 0 ? "#7EE0A1" : "#F28B82");
  }
  tvSessionNote(player, diff, reason);
  tvCheckTrophies(player);
  tvSetSidebarScore(player);
  tvRenderChat(player);
}

function tvMarkActive(player) {
  let mem = tvMem(player);
  let wasAfk = tvNow() - mem.lastActive > TV.afkHardSec * 1000;
  mem.lastActive = tvNow();
  if (wasAfk) {
    player.server.runCommandSilent(`team leave ${tvName(player)}`);
    mem.afkAnnounced = false;
    tvViewerChat(player, "stream_back", {}, 2, 4);
  }
}

function tvAfkSec(player) {
  return (tvNow() - tvMem(player).lastActive) / 1000;
}

// 이벤트 반응 공통: 점수 + 채팅 + (큰 장면이면) 후원 확률
function tvEvent(player, hype, subs, reason, category, vars) {
  if (!tvIsOn(player)) return;
  tvMarkActive(player);
  tvChange(player, hype, subs, reason);
  if (hype > 0 && typeof tvPaidOnEvent == "function") tvPaidOnEvent(player, hype); // 큰 장면에 가끔 유료 구독
  if (typeof tvTrainOnEvent == "function") tvTrainOnEvent(player, category); // 약속한 반응 ("다이아 캐면 ㅊㅋ")
  if (Math.abs(hype) >= 15) tvMem(player).bigEventAt = tvNow(); // 큰 장면 직후엔 딴소리(평화롭다 등) 안 함
  // 큰 장면은 AI가 이어서 반응 (템플릿은 1줄만 먼저)
  let aiUsed = Math.abs(hype) >= TV.aiEventMinHype && global.tvAiRequest && global.tvAiRequest(player, "event", reason);
  if (category) tvViewerChat(player, category, vars || {}, aiUsed ? 1 : null, hype >= 50 ? 10 : 6);
  if (hype >= TV.eventDonationMinHype && Math.random() < Math.min(TV.eventDonationMaxChance, hype / 200)) {
    player.server.scheduleInTicks(40 + Math.floor(Math.random() * 120), () => {
      if (player.isRemoved()) return;
      tvDonate(player, { reason: reason, boost: hype >= 100 ? 2 : 1 });
    });
  }
}

// ───────────── 후원 ─────────────

// 금액은 100원 단위 (십의 자리 없음)
function tvRoundCoins(n) {
  return Math.max(100, Math.round(n / 100) * 100);
}

// 후원 금액 뽑기: 100원 ~ 최대치 사이 랜덤 (파레토 분포: 작은 금액이 대부분, 큰 금액은 드묾)
// boost: 큰 장면 보너스 배수
// 서버 경제에 맞춘 후원 최대 금액 (2026-12-01): 접속 중인 플레이어 계좌 잔액의 중간값으로 정함
//  - 초반(잔액이 적을 때)엔 후원도 작게, 다들 돈이 쌓이면 점점 크게. 5분마다 다시 계산
//  - 최대 = clamp(econBase + 중간값 × econRatio, econMin, donationMax)
let tvEconCache = { at: 0, cap: 0, median: 0 };
function tvDonationCap(player) {
  let now = tvNow();
  if (now - tvEconCache.at < 300000 && tvEconCache.cap > 0) return tvEconCache.cap;
  let bals = [];
  try {
    player.server.players.forEach((p) => {
      if (p.isFake()) return;
      try {
        let acc = global.getPersonalOrCurioAccount(p.level, p);
        if (acc) bals.push(Number(acc.getBalance()) || 0);
      } catch (err) {
        // 계좌 없음
      }
    });
  } catch (err) {
    bals = [];
  }
  bals.sort((a, b) => a - b);
  let median = bals.length ? bals[Math.floor(bals.length / 2)] : 0;
  let cap = Math.round(Math.max(TV.econMin, Math.min(TV.donationMax, TV.econBase + median * TV.econRatio)) / 100) * 100;
  tvEconCache = { at: now, cap: cap, median: median };
  return cap;
}

function tvPickDonation(player, boost) {
  let alpha = TV.donationAlphaLow - (TV.donationAlphaLow - TV.donationAlphaHigh) * tvBusy(player);
  let u = Math.max(1e-9, Math.random());
  let amount = TV.donationMin / Math.pow(u, 1 / alpha);
  amount *= boost ? 1 + boost : 1;
  // 경제 초반엔 금액 전체를 줄임 (최소 0.6배 ~ 최대가 1만 원이면 1배). 2026-12-01 0.4배는 너무 짜서 0.6으로
  let cap = tvDonationCap(player);
  amount *= Math.max(0.6, cap / TV.donationMax);
  return Math.max(TV.donationMin, Math.min(cap, tvRoundCoins(amount)));
}

function tvDonate(player, opt) {
  if (!tvIsOn(player)) return;
  if (tvAfkSec(player) > TV.afkHardSec) return;
  let pd = tvData(player);
  let mem = tvMem(player);
  let amount = tvPickDonation(player, (opt && opt.boost) || 0);
  // 가끔 다른 플레이어 방송 단골이 와서 후원 ("OO님 방에서 왔어요")
  let visit = typeof tvVisitDonor == "function" ? tvVisitDonor(player, amount) : null;
  let viewer = visit ? visit.viewer : tvPickDonor(player, amount);
  let regular = tvRegDonated(player, viewer.name, amount);
  tvDonorAdd(player, viewer.name, amount);

  let troll = !(opt && (opt.reason || opt.begged)) && Math.random() < TV.trollChance;
  pd.tvPending = Number(pd.tvPending) + amount;
  pd.tvDonatedTotal = Number(pd.tvDonatedTotal) + amount;
  tvSessionDonation(player, amount, viewer.name);

  let message;
  let dm = global.TV_DONATION_MESSAGES;
  if (troll) {
    let done = tvTroll(player, viewer);
    let why = { home: "집이라서 봐줌", boss: "보스전이라 봐줌", hp: "피 없어서 봐줌", sleep: "자는 중이라 봐줌" }[mem.trollSkip];
    message = done ? done : why && Math.random() < 0.7 ? why : tvRand(global.TV_TEMPLATES.troll_skip);
  } else if (visit) {
    message = tvFill(tvRand(TV_VISIT.messages), { o: visit.from });
  } else if (opt && opt.begged) {
    message = tvRand(global.TV_ASK_LINES.beg_donate); // 스트리머가 졸라서 받은 후원
  } else if (opt && opt.reason) {
    message = tvFill(tvRand(dm.event), { item: opt.reason, p: tvName(player) });
  } else {
    let pool = amount >= 5000 ? dm.huge : amount >= 2000 ? dm.big : amount >= 500 ? dm.mid : dm.small;
    if (regular && Math.random() < 0.3) pool = global.TV_REG_TEMPLATES.donate_regular;
    message = tvFill(tvRand(pool), { p: tvName(player) });
  }

  // 큰 후원은 AI가 지금 상황에 맞춰 후원 메시지를 씀 (6초 안에 답이 없으면 템플릿 메시지)
  if (!troll && amount >= TV.aiDonationMin && global.tvAiRequest) {
    let shown = false;
    let show = (msg, extraLines) => {
      if (shown || player.isRemoved()) return;
      shown = true;
      tvShowDonation(player, viewer, amount, msg, false, extraLines);
    };
    let seq = global.tvAiRequest(player, "donation", opt && opt.reason ? opt.reason : "평소처럼 플레이 중", { donor: viewer.name, amount: amount, names: [viewer.name] }, (p, lines) => {
      if (!lines.length) return show(message, []);
      show(lines[0].m.slice(0, 50) || message, lines.slice(1));
    });
    if (seq) {
      player.server.scheduleInTicks(120, () => show(message, []));
      return;
    }
  }
  tvShowDonation(player, viewer, amount, message, troll, []);
}

function tvShowDonation(player, viewer, amount, message, troll, extraLines) {
  if (amount >= 30000) tvRemember(player, `${viewer.name}님이 ${tvFmt(amount)}원 후원한 거`);
  tvPushChat(player, "[후원] " + viewer.name, viewer.color, `${tvFmt(amount)} 후원 · ${message}`, true);
  let mem = tvMem(player);
  let delay = 0;
  (extraLines || []).forEach((l) => {
    if (!l.m) return;
    delay += 800 + Math.random() * 2000;
    let v = tvRand(global.TV_VIEWERS);
    mem.queue.push({ at: tvNow() + delay, name: l.n || v.name, color: v.color, msg: l.m.slice(0, 40) });
  });
  player.server.runCommandSilent(
    `execute as ${tvName(player)} at @s run playsound minecraft:block.note_block.bell player @s ~ ~ ~ 0.6 ${troll ? 0.6 : 1.4}`
  );
  if (amount >= 5000) {
    player.server.runCommandSilent(
      global.getEmbersTextAPICommand(
        tvName(player),
        `{anchor:"TOP_CENTER",background:1,align:"TOP_CENTER",color:"#FFD54F",offsetY:40}`,
        80,
        Text.of(`${viewer.name}님 ${tvFmt(amount)} 후원!`).toJson()
      )
    );
  }
  // 후원 금액에 맞는 반응 (100원에 "큰손 등장"은 어색)
  let thanks = amount < 1000 ? "donation_small" : amount >= 5000 ? "donation_big" : "donation_thanks";
  if (Math.random() < (amount < 1000 ? 0.25 : 0.5)) tvViewerChat(player, troll ? "troll" : thanks, {}, 1, 4);
}

function tvSettleHint(player, full) {
  let pd = tvData(player);
  player.server.runCommandSilent(
    `tellraw ${tvName(player)} ${tvJson([
      { text: "[방송] ", color: "#FF5555" },
      { text: `미정산 후원금 ${tvFmt(pd.tvPending)} `, color: "#FFFFFF" },
      {
        text: "[정산하기]",
        color: "#FFD54F",
        bold: true,
        clickEvent: { action: "run_command", value: "/stream settle" },
        hoverEvent: { action: "show_text", contents: `수수료 ${Math.round(tvTier(player).fee * 100)}% 떼고 계좌로 입금` },
      },
    ])}`
  );
}

function tvSettle(player) {
  let pd = tvData(player);
  let pending = Number(pd.tvPending) || 0;
  if (pending <= 0) {
    player.tell(Text.of("[방송] 정산할 후원금이 없어요.").gray());
    return 0;
  }
  let tier = tvTier(player);
  let fee = Math.min(pending, Math.ceil((pending * tier.fee) / 100) * 100); // 수수료도 100원 단위
  let net = pending - fee;
  if (!isFinite(fee) || !isFinite(net) || net < 0) {
    player.tell(Text.of("[방송] 정산 계산에 문제가 있어서 멈췄어요. 운영자에게 알려 주세요.").red());
    console.error(`[TheValley] 정산 중단: pending=${pending} fee=${fee} tier=${JSON.stringify(tier)}`);
    return 0;
  }
  let account;
  try {
    account = global.getPersonalOrCurioAccount(player.level, player);
  } catch (e) {
    account = null;
  }
  if (!account) {
    player.tell(Text.of("[방송] 은행 계좌를 찾지 못했어요. 은행원 주민에게 계좌를 만든 뒤 다시 시도해 주세요.").red());
    return 0;
  }
  account.setBalance(Number(account.getBalance()) + net);
  pd.tvPending = 0;
  let mem = tvMem(player);
  if (mem.lastBalance != null) mem.lastBalance += net; // 수입 감지에서 제외
  player.server.runCommandSilent(
    `tellraw ${tvName(player)} ${tvJson([
      { text: "[방송] 정산 완료 ", color: "#FF5555" },
      { text: `후원 ${tvFmt(pending)} − 수수료 ${tvFmt(fee)}(${tier.name} ${Math.round(tier.fee * 100)}%) = `, color: "#FFFFFF" },
      { text: `${tvFmt(net)} 입금`, color: "#7EE0A1", bold: true },
    ])}`
  );
  player.server.runCommandSilent(`execute as ${tvName(player)} at @s run playsound minecraft:entity.player.levelup player @s ~ ~ ~ 0.5 1.2`);
  return 1;
}

// ───────────── 억까 ─────────────

function tvBossNearby(player) {
  let found = false;
  try {
    player.level.getEntitiesWithin(player.boundingBox.inflate(48)).forEach((e) => {
      if (!found && e.isLiving() && !e.isPlayer() && Number(e.maxHealth) >= 100) found = true;
    });
  } catch (err) {
    // 확인 실패하면 안전하게 보스 있음으로 처리
    found = true;
  }
  return found;
}

function tvTrollSafe(player) {
  let mem = tvMem(player);
  mem.trollSkip = "";
  if (player.isCreative() || player.isSpectator()) return false;
  let dim = String(player.level.dimension);
  if (dim != "minecraft:overworld") return false; // 해골 광산·네더 등은 제외
  if (player.health < player.maxHealth * 0.6) {
    mem.trollSkip = "hp";
    return false;
  }
  if (player.isSleeping()) {
    mem.trollSkip = "sleep";
    return false;
  }
  let home = tvG(player, "respawnPosition", "getRespawnPosition");
  if (home) {
    let dx = player.x - Number(tvG(home, "x", "getX")), dz = player.z - Number(tvG(home, "z", "getZ"));
    if (Math.sqrt(dx * dx + dz * dz) < TV.homeSafeRadius) {
      mem.trollSkip = "home";
      return false;
    }
  }
  if (tvBossNearby(player)) {
    mem.trollSkip = "boss";
    return false;
  }
  return true;
}

// 실행했으면 메시지, 못 했으면 null
function tvTroll(player, viewer) {
  if (!tvTrollSafe(player)) return null;
  let subs = tvSubs(player);
  let name = tvName(player);
  let s = player.server;
  let around = (mob, n) => {
    for (let i = 0; i < n; i++) {
      let a = Math.random() * 6.283185307179586;
      let r = 4 + Math.random() * 3;
      s.runCommandSilent(`execute at ${name} run summon ${mob} ~${(Math.cos(a) * r).toFixed(1)} ~ ~${(Math.sin(a) * r).toFixed(1)}`);
    }
  };
  let light = [
    () => { around("minecraft:chicken", 8); return "닭 선물입니다 ㅋㅋ"; },
    () => { s.runCommandSilent(`effect give ${name} minecraft:levitation 3 0`); return "날아라~"; },
    () => { s.runCommandSilent(`effect give ${name} minecraft:slowness 10 1`); return "천천히 가세요"; },
    () => { around("minecraft:zombie", 2); return "좀비 친구 보내드림"; },
    () => { s.runCommandSilent(`execute at ${name} run summon minecraft:firework_rocket ~ ~1 ~`); return "축하 폭죽!"; },
  ];
  let mid = [
    () => { around("minecraft:zombie", 3); around("minecraft:skeleton", 1); return "좀비 파티 ㅋㅋ"; },
    () => { around("minecraft:creeper", 1); return "크리퍼 선물입니다 ㅋㅋ"; },
    () => { around("minecraft:spider", 2); return "거미 2마리 배달"; },
    () => { s.runCommandSilent(`execute at ${name} run spreadplayers ~ ~ 0 30 false ${name}`); return "어디로 갈까~"; },
  ];
  let hard = [
    () => { around("minecraft:vindicator", 2); return "일리저 형님들 출동"; },
    () => { around("minecraft:witch", 1); around("minecraft:zombie", 3); return "마녀와 친구들"; },
    () => { around("minecraft:creeper", 2); return "크리퍼 2마리 ㅋㅋㅋ"; },
  ];
  let pool = light;
  if (subs >= 300) pool = light.concat(mid);
  if (subs >= 2000) pool = mid.concat(hard);
  return tvRand(pool)();
}

// ───────────── 미션 ─────────────

function tvBossbarId(player) {
  return "tv:m_" + tvName(player).toLowerCase();
}

function tvMissionStart(player) {
  let mem = tvMem(player);
  if (mem.mission || !tvIsOn(player)) return;
  if (String(player.level.dimension) != "minecraft:overworld" && Math.random() < 0.7) return;
  let viewer = tvPickViewer(player);
  let types = ["mine", "fish"];
  if (String(player.level.dimension) != "minecraft:overworld" || Number(player.y) < 50) types.push("kill"); // 지상엔 적대 몹 없음
  if (String(player.level.dimension) == "minecraft:overworld") types.push("goto");
  let type = tvRand(types);
  let m = tvPhotoMission(player);
  if (!m && typeof tvMissionPick == "function") m = tvMissionPick(player); // 상황에 맞는 미션 (streamMissions.js)
  if (m) {
    // 사진 미션(카메라가 있을 때) 또는 상황 미션
  } else if (type == "goto") {
    let a = Math.random() * 6.283185307179586;
    let r = 80 + Math.random() * 100;
    let tx = Math.round(player.x + Math.cos(a) * r), tz = Math.round(player.z + Math.sin(a) * r);
    m = { type: type, tx: tx, tz: tz, goal: 1, sec: 180, text: `3분 안에 좌표 (${tx}, ${tz})까지 와라` };
  } else if (type == "kill") {
    let n = 5 + Math.floor(Math.random() * 6);
    m = { type: type, goal: n, sec: 300, text: `5분 안에 적대 몹 ${n}마리 잡기` };
  } else if (type == "mine") {
    let n = 16 + Math.floor(Math.random() * 17);
    m = { type: type, goal: n, sec: 180, text: `3분 안에 원목이나 광석 ${n}개 캐기` };
  } else {
    let n = 1 + Math.floor(Math.random() * 3);
    m = { type: type, goal: n, sec: 300, text: `5분 안에 물고기 ${n}마리 낚기` };
  }
  m.progress = 0;
  m.from = viewer.name;
  m.ends = tvNow() + m.sec * 1000;
  m.reward = tvRoundCoins(Math.min(TV.missionRewardMax, Math.max(TV.missionRewardMin, tvViewers(player) * 2)) * (m.rewardMult || 1));
  mem.mission = m;
  mem.lastMissionType = m.type;

  let id = tvBossbarId(player);
  let s = player.server;
  s.runCommandSilent(`bossbar remove ${id}`);
  s.runCommandSilent(`bossbar add ${id} ${tvJson({ text: `[미션] ${m.text}  보상 ${tvFmt(m.reward)}`, color: "#FFD54F" })}`);
  s.runCommandSilent(`bossbar set ${id} color yellow`);
  s.runCommandSilent(`bossbar set ${id} max ${m.sec}`);
  s.runCommandSilent(`bossbar set ${id} value ${m.sec}`);
  s.runCommandSilent(`bossbar set ${id} players ${tvName(player)}`);
  let say = typeof tvMissionSay == "function" ? tvMissionSay(m) : `미션: ${m.text}! 성공하면 ${tvFmt(m.reward)}`;
  tvPushChat(player, "[미션] " + viewer.name, viewer.color, say, true);
  tvViewerChat(player, "mission_start", {}, 2, 5);
}

function tvMissionProgress(player, type, amount) {
  let m = tvMem(player).mission;
  if (!m || m.type != type) return;
  m.progress += amount || 1;
  if (m.progress >= m.goal) tvMissionEnd(player, true);
}

function tvMissionEnd(player, success) {
  let mem = tvMem(player);
  let m = mem.mission;
  if (!m) return;
  mem.mission = null;
  mem.lastMissionEnd = tvNow();
  player.server.runCommandSilent(`bossbar remove ${tvBossbarId(player)}`);
  if (success) {
    let pd = tvData(player);
    pd.tvPending = Number(pd.tvPending) + m.reward;
    pd.tvDonatedTotal = Number(pd.tvDonatedTotal) + m.reward;
    tvSessionDonation(player, m.reward, m.from);
    if (mem.session) mem.session.missions++;
    tvChange(player, 40, 2, "미션 성공");
    tvPushChat(player, "[후원] " + m.from, "#FFD54F", `미션 성공! ${tvFmt(m.reward)} 후원`, true);
    tvViewerChat(player, "mission_success", {}, 3, 5);
    player.server.runCommandSilent(`execute as ${tvName(player)} at @s run playsound minecraft:ui.toast.challenge_complete player @s ~ ~ ~ 0.6 1`);
  } else {
    tvChange(player, -20, 0, "미션 실패");
    tvViewerChat(player, "mission_fail", {}, 2, 5);
  }
}

// ───────────── 미션·사연 저장 (2026-12-02) ─────────────
// 서버 재시작·스크립트 다시 불러오기 때 진행 중이던 미션·사연이 사라지던 것을 막음.
// 1초마다 남은 시간과 함께 persistentData.tvMissionSave에 적어 두고, 다음에 접속(또는 다시 불러온 뒤 첫 초)할 때 이어서 진행.
// 서버가 꺼져 있던 시간은 안 셈 (남은 시간 그대로 이어짐)
function tvMissionSave(player, mem) {
  let pd = tvData(player);
  let m = mem.mission;
  if (!m) {
    if (pd.tvMissionSave) pd.tvMissionSave = "";
    return;
  }
  let left = Math.max(0, m.ends - tvNow());
  pd.tvMissionSave = JSON.stringify({ m: m, left: left });
}

function tvMissionRestore(player, mem) {
  let pd = tvData(player);
  let raw = String(pd.tvMissionSave || "");
  if (!raw || mem.mission) return;
  pd.tvMissionSave = "";
  if (!tvIsOn(player)) return;
  let saved = null;
  try {
    saved = JSON.parse(raw);
  } catch (err) {
    return;
  }
  if (!saved || !saved.m || !(saved.left > 5000)) return;
  let m = saved.m;
  m.ends = tvNow() + saved.left;
  delete m.lx; // 이동 거리 기준점은 새로
  delete m.lz;
  mem.mission = m;
  let req = m.type == "request";
  let id = tvBossbarId(player);
  let s = player.server;
  let left = Math.ceil(saved.left / 1000);
  s.runCommandSilent(`bossbar remove ${id}`);
  s.runCommandSilent(`bossbar add ${id} ${tvJson({ text: `${req ? "[사연]" : "[미션]"} ${m.text}  보상 ${tvFmt(m.reward)}`, color: req ? "#FFB3E6" : "#FFD54F" })}`);
  s.runCommandSilent(`bossbar set ${id} color ${req ? "pink" : "yellow"}`);
  s.runCommandSilent(`bossbar set ${id} max ${m.sec}`);
  s.runCommandSilent(`bossbar set ${id} value ${Math.min(m.sec, left)}`);
  s.runCommandSilent(`bossbar set ${id} players ${tvName(player)}`);
  player.tell(Text.of(`[방송] 하던 ${req ? "사연" : "미션"} 이어서 해요: ${m.text} (남은 시간 ${Math.ceil(left / 60)}분)`).gray());
}

// ───────────── 시청자 사연 (택배 요청) ─────────────
// 시청자가 선릿 밸리 아이템을 보내 달라고 함. 모아서 [보내기]를 누르면 출하 가격보다 비싸게(×requestPriceMult) 사 감.
// 절반 이상은 지금 가방에 있는 팔 수 있는 아이템 중에서 골라서, 할 수 있는 요청이 나오게 함.

function tvCountItem(player, id) {
  let inv = player.inventory;
  let n = 0;
  for (let i = 0; i < inv.getContainerSize(); i++) {
    let st = inv.getItem(i);
    if (!st.isEmpty() && String(st.id) == id) n += st.count;
  }
  return n;
}

function tvTakeItem(player, id, count) {
  let inv = player.inventory;
  let left = count;
  for (let i = 0; i < inv.getContainerSize() && left > 0; i++) {
    let st = inv.getItem(i);
    if (st.isEmpty() || String(st.id) != id) continue;
    let take = Math.min(left, st.count);
    st.shrink(take);
    left -= take;
  }
  return count - left;
}

function tvItemLabel(id) {
  try {
    return tvStackName(Item.of(id));
  } catch (err) {
    return id;
  }
}

function tvTradeValue(id) {
  let t = global.trades ? global.trades.get(String(id)) : null;
  return t ? Number(t.value) || 0 : 0;
}

// 이 팩에 실제로 있는 아이템인지 (팩 가격표에는 있지만 모드가 빠져서 없는 아이템이면 "Air"로 나옴, 2026-12-01 "Air 16개" 사연)
function tvItemExists(id) {
  try {
    let st = Item.of(id);
    return !!st && !st.isEmpty() && String(st.id) != "minecraft:air";
  } catch (err) {
    return false;
  }
}

function tvRequestPick(player) {
  let cand = [];
  let inv = player.inventory;
  for (let i = 0; i < inv.getContainerSize(); i++) {
    let st = inv.getItem(i);
    if (st.isEmpty()) continue;
    let id = String(st.id);
    let v = tvTradeValue(id);
    if (v >= TV.requestValueMin && v <= TV.requestValueMax && cand.indexOf(id) < 0) cand.push(id);
  }
  if (cand.length && Math.random() < 0.6) return tvRand(cand);
  let pool = [];
  [global.crops, global.animalProducts, global.cooking].forEach((list) => {
    (list || []).forEach((e) => {
      let v = tvTradeValue(e.item);
      if (v >= TV.requestValueMin && v <= TV.requestValueMax && tvItemExists(e.item)) pool.push(String(e.item));
    });
  });
  if (!pool.length) return cand.length ? tvRand(cand) : null;
  return tvRand(pool);
}

function tvRequestStart(player) {
  let mem = tvMem(player);
  if (mem.mission || !tvIsOn(player)) return;
  let id = tvRequestPick(player);
  if (!id || !tvItemExists(id)) return;
  let value = tvTradeValue(id);
  let target = Math.min(TV.requestTargetMax, TV.requestTargetBase + tvViewers(player) * 3);
  let goal = Math.max(1, Math.min(64, Math.round(target / value)));
  let viewer = tvPickViewer(player);
  let label = tvItemLabel(id);
  let m = {
    type: "request",
    item: id,
    label: label,
    goal: goal,
    progress: 0,
    sec: TV.requestSec,
    from: viewer.name,
    text: `${label} ${goal}개 보내 주세요`,
  };
  m.ends = tvNow() + m.sec * 1000;
  m.reward = tvRoundCoins(Math.min(TV.requestRewardMax, value * goal * TV.requestPriceMult));
  mem.mission = m;
  let bid = tvBossbarId(player);
  let s = player.server;
  s.runCommandSilent(`bossbar remove ${bid}`);
  s.runCommandSilent(`bossbar add ${bid} ${tvJson({ text: `[사연] ${m.text}  보상 ${tvFmt(m.reward)}`, color: "#FFB3E6" })}`);
  s.runCommandSilent(`bossbar set ${bid} color pink`);
  s.runCommandSilent(`bossbar set ${bid} max ${m.sec}`);
  s.runCommandSilent(`bossbar set ${bid} value ${m.sec}`);
  s.runCommandSilent(`bossbar set ${bid} players ${tvName(player)}`);
  let edible = false;
  try {
    let st = Item.of(id);
    edible = typeof st.isEdible === "function" ? !!st.isEdible() : false;
  } catch (err) {
    edible = false;
  }
  let stories = global.TV_REQUEST_STORIES.filter((x) => !x.food || edible);
  let picked = tvRand(stories);
  m.thanks = picked.thanks || null;
  let story = tvFill(picked.t, { item: label, n: goal, p: tvName(player) });
  tvPushChat(player, "[사연] " + viewer.name, viewer.color, `${story} (보상 ${tvFmt(m.reward)})`, true);
  s.runCommandSilent(
    `tellraw ${tvName(player)} ${tvJson([
      { text: "[사연] ", color: "#FFB3E6" },
      { text: `${viewer.name}: ${label} ${goal}개를 보내 주면 ${tvFmt(m.reward)} 후원 (출하가의 ${TV.requestPriceMult}배, ${Math.round(m.sec / 60)}분 안에) `, color: "#FFFFFF" },
      { text: "[보내기]", color: "#FFB3E6", bold: true, clickEvent: { action: "run_command", value: "/stream send" }, hoverEvent: { action: "show_text", contents: "가방에서 꺼내서 보내요" } },
    ])}`
  );
}

function tvRequestHint(player) {
  let m = tvMem(player).mission;
  if (!m || m.type != "request") return;
  player.server.runCommandSilent(
    `tellraw ${tvName(player)} ${tvJson([
      { text: "[사연] ", color: "#FFB3E6" },
      { text: `${m.label} ${m.goal}개가 모였어요! `, color: "#FFFFFF" },
      { text: "[보내기]", color: "#FFB3E6", bold: true, clickEvent: { action: "run_command", value: "/stream send" }, hoverEvent: { action: "show_text", contents: `${m.from}님에게 보내고 ${tvFmt(m.reward)} 받기` } },
    ])}`
  );
}

function tvRequestSend(player) {
  let mem = tvMem(player);
  let m = mem.mission;
  if (!m || m.type != "request") {
    player.tell(Text.of("[사연] 지금 받은 사연이 없어요.").gray());
    return 0;
  }
  let have = tvCountItem(player, m.item);
  if (have < m.goal) {
    player.tell(Text.of(`[사연] ${m.label}이(가) 모자라요 (${have}/${m.goal})`).red());
    return 0;
  }
  tvTakeItem(player, m.item, m.goal);
  tvPushChat(player, m.from, "#FFB3E6", tvFill(m.thanks && Math.random() < 0.7 ? m.thanks : tvRand(global.TV_REQUEST_THANKS), { item: m.label, p: tvName(player) }));
  tvMissionEnd(player, true);
  return 1;
}

function tvMissionTick(player) {
  let m = tvMem(player).mission;
  if (!m) return;
  let left = Math.max(0, Math.ceil((m.ends - tvNow()) / 1000));
  player.server.runCommandSilent(`bossbar set ${tvBossbarId(player)} value ${left}`);
  if (m.type == "request") {
    let have = tvCountItem(player, m.item);
    player.server.runCommandSilent(
      `bossbar set ${tvBossbarId(player)} name ${tvJson({ text: `[사연] ${m.label} ${m.goal}개 보내 주세요 (보유 ${Math.min(have, m.goal)}/${m.goal})  보상 ${tvFmt(m.reward)}`, color: "#FFB3E6" })}`
    );
    if (have >= m.goal && !m.readyNotified) {
      m.readyNotified = true;
      tvRequestHint(player);
    }
  } else if (m.type == "goto") {
    let dx = player.x - m.tx, dz = player.z - m.tz;
    if (Math.sqrt(dx * dx + dz * dz) < 8) return tvMissionEnd(player, true);
  } else if (typeof tvMissionTickExtra == "function" && /^(high|deep|sleep|nohit)$/.test(m.type)) {
    if (tvMissionTickExtra(player, m) == "ok") return tvMissionEnd(player, true);
  } else {
    if (m.type == "travel" && typeof tvMissionTickExtra == "function" && tvMissionTickExtra(player, m) == "ok") return tvMissionEnd(player, true);
    player.server.runCommandSilent(
      `bossbar set ${tvBossbarId(player)} name ${tvJson({ text: `[미션] ${m.text} (${m.progress}/${m.goal})  보상 ${tvFmt(m.reward)}`, color: "#FFD54F" })}`
    );
  }
  if (left <= 0) tvMissionEnd(player, false);
}

// ───────────── 주기 처리 (플레이어마다 1초) ─────────────

function tvSecond(player) {
  let pd = tvData(player);
  let mem = tvMem(player);
  let on = tvIsOn(player);

  // 잠수 판정: 시점 회전만 이동으로 인정 (물줄기 잠수 방지)
  let yaw = Number(tvG(player, "yRot", "getYRot")) || 0, pitch = Number(tvG(player, "xRot", "getXRot")) || 0;
  if (Math.abs(yaw - mem.lastYaw) > 0.5 || Math.abs(pitch - mem.lastPitch) > 0.5) tvMarkActive(player);
  mem.lastYaw = yaw;
  mem.lastPitch = pitch;
  if (player.isSleeping()) mem.lastActive = tvNow();
  let afk = tvAfkSec(player);

  // 화제성 식기
  let mult = 1;
  if (!on) mult = TV.offDecayMult;
  else if (afk > TV.afkSoftSec) mult = TV.afkDecayMult;
  let factor = Math.pow(0.5, mult / TV.hypeHalfLifeSec);
  pd.tvHype = tvHype(player) * factor;
  if (pd.tvHype < 0.05) pd.tvHype = 0;

  // 화면 오른쪽 시청자 순위 (방송을 안 켜도 보임, 각자 끄기 가능) 5초마다
  if (player.age % (TV_TICKS_PER_SEC * 5) < TV_TICKS_PER_SEC) tvRenderRank(player);
  if (!on) return;

  // 잠수 단계
  if (afk > TV.afkHardSec && !mem.afkAnnounced) {
    mem.afkAnnounced = true;
    player.server.runCommandSilent(`team join tv_afk ${tvName(player)}`);
    tvViewerChat(player, "afk", {}, 3, 20);
  }

  // 활동 중이면 단골이 조금씩 늘어남
  if (afk < TV.afkSoftSec) {
    mem.organicAcc++;
    if (mem.organicAcc >= TV.organicSubsEverySec) {
      mem.organicAcc = 0;
      tvChange(player, 0, 1, "꾸준한 방송");
    }
  }

  // 채팅 대기열 흘려보내기
  let now = tvNow();
  if (mem.queue.length) {
    let ready = mem.queue.filter((q) => q.at <= now);
    mem.queue = mem.queue.filter((q) => q.at > now);
    let spoke = mem.spokeAt || (mem.spokeAt = {});
    ready.forEach((q) => {
      // 한 사람이 몇 초 안에 연달아 치지 않게 (진짜 채팅은 사람마다 텀이 있음). keep이면 그 사람 그대로 (질문 답한 사람 기억용)
      if (!q.keep && String(q.name).indexOf("[") != 0 && spoke[q.name] && now - spoke[q.name] < 7000) {
        for (let k = 0; k < 3; k++) {
          let v = tvPickViewer(player);
          if (!spoke[v.name] || now - spoke[v.name] >= 7000) {
            q.name = v.name;
            q.color = v.color;
            break;
          }
        }
      }
      if (typeof tvIsBanned == "function" && String(q.name).indexOf("[") != 0 && tvIsBanned(player, q.name)) return; // 밴 당한 시청자 말은 버림
      spoke[q.name] = now;
      tvPushChat(player, q.name, q.color, String(q.name).indexOf("[") == 0 ? q.msg : tvQuirk(q.name, q.msg));
    });
  }

  // 평소 잡담: 시청자가 많을수록 자주, 여러 명이 (10명 약 15초마다 1줄 → 1,000명 2~3초마다 여러 줄)
  let busy = tvBusy(player);
  if (afk < TV.afkSoftSec && now - mem.lastIdleChat > mem.idleGap && !tvIsQuiet(player)) {
    mem.lastIdleChat = now;
    mem.idleGap = (TV.idleChatMaxSec - (TV.idleChatMaxSec - TV.idleChatMinSec) * busy) * 1000 * (0.6 + Math.random() * 0.8);
    let aiIdleGap = (TV.aiIdleMaxSec - (TV.aiIdleMaxSec - TV.aiIdleMinSec) * busy) * 1000;
    if (TV.aiIdle && now - (mem.aiIdleAt || 0) > aiIdleGap && global.tvAiRequest && global.tvAiRequest(player, "idle", "특별한 일 없이 플레이 중")) {
      mem.aiIdleAt = now;
    } else {
      // 90%는 화면 상황 반응, 10%만 일반 잡담
      let tier = tvCrowdTier(player);
      let n = 1 + Math.floor(Math.random() * (1.5 + busy * 3 + TV_CROWD.extraLines[tier]));
      tvCrowdTick(player);
      if (typeof tvStyleChat == "function" && tvStyleChat(player)) {
        // 별명과 맞는 일을 할 때 가끔 "역시 강태공 ㅋㅋ" (streamStyle.js)
      } else if (typeof tvCollabChat == "function" && tvCollabChat(player)) {
        // 합방 중: 같이 하는 사람과 오늘 기록 비교·놀림 (streamCollab.js)
      } else if (Math.random() < TV_REG.memoryChatChance && tvRegMemoryChat(player)) {
        // 단골이 예전 장면 얘기
      } else if (Math.random() < TV.situationChatRatio) {
        // 화면 반응. 화면이 계속 같아서 새로 할 말이 없으면 가끔만 일반 잡담 (아니면 잠깐 조용)
        if (!tvSituationChat(player, n, 3)) tvPersonaChat(player); // 화면 반응이 바닥나면 성격별 상황 대사
      } else if (Math.random() < 0.85) {
        tvPersonaChat(player); // 시청자 성격대로 한마디 (지금 상황에 맞게)
      } else {
        tvViewerChat(player, "idle", {}, 1, 3);
      }
    }
  }

  // 해골 광산 깊이 기록
  if (String(player.level.dimension) == "society:skull_cavern") {
    let depth = Math.max(0, Math.floor((511 - player.y) / 16));
    if (depth > Number(pd.tvSkullBest)) {
      let gained = depth - Number(pd.tvSkullBest);
      pd.tvSkullBest = depth;
      tvEvent(player, 4 * gained, gained, `해골 광산 ${depth}구간 신기록`, "skull_depth", { depth: depth });
      if (depth >= 10 && depth % 5 == 0) tvRemember(player, `해골 광산 ${depth}구간까지 내려간 거`);
    }
  }

  // 미션
  // 스크립트를 다시 불러오면 진행 중이던 미션 기억이 사라지는데 화면 위 미션 바는 남아서 숫자가 멈춘 채로 보였음 (2026-12-01 "이동하기 미션 숫자가 안 올라감")
  // → 기억에 미션이 없으면 한 번 지움
  if (!mem.missionRestored) {
    mem.missionRestored = true;
    tvMissionRestore(player, mem);
  }
  if (!mem.mission && !mem.barCleaned) {
    mem.barCleaned = true;
    player.server.runCommandSilent(`bossbar remove ${tvBossbarId(player)}`);
  }
  tvMissionTick(player);
  tvMissionSave(player, mem);

  // 단골 선물 (잠수 중엔 안 옴)
  if (tvIsOn(player) && afk < TV.afkSoftSec) tvGiftTick(player);

  // 수입·지출 감지 (10초마다)
  if (player.age % (TV_TICKS_PER_SEC * 10) < TV_TICKS_PER_SEC) tvCheckBalance(player);

  // 랜덤 후원
  if (afk < TV.afkHardSec) {
    let perMin = Math.min(TV.donationRateMax, TV.donationRateBase + tvViewers(player) / TV.donationRatePerViewers);
    if (Math.random() < perMin / 60) tvDonate(player, null);
    if (!mem.mission && now - mem.lastMissionEnd > TV.missionMinGapSec * 1000 && Math.random() < TV.requestChancePerMin / 60) {
      tvRequestStart(player);
    } else if (!mem.mission && now - mem.lastMissionEnd > TV.missionMinGapSec * 1000 && Math.random() < TV.missionChancePerMin / 60) {
      tvMissionStart(player);
    }
  }

  // 순위·채팅창 갱신 (5초마다, 시청자 수가 바뀌었을 때)
  if (player.age % (TV_TICKS_PER_SEC * 5) < TV_TICKS_PER_SEC) {
    let v = tvViewers(player);
    if (v != mem.lastViewers) {
      mem.lastViewers = v;
      tvSetSidebarScore(player);
    }
    tvRenderChat(player);
  }
}

// 강화비·병원비처럼 이유를 아는 돈 변화는 "또 지름?" 같은 반응에서 빼기
global.tvIgnoreBalance = (player, delta) => {
  try {
    let mem = tvMem(player);
    if (mem.lastBalance != null) mem.lastBalance += delta;
  } catch (err) {
    // 무시
  }
};

function tvCheckBalance(player) {
  let account;
  try {
    account = global.getPersonalOrCurioAccount(player.level, player);
  } catch (e) {
    return;
  }
  if (!account) return;
  let mem = tvMem(player);
  let bal = Number(account.getBalance()) || 0;
  if (mem.lastBalance == null) {
    mem.lastBalance = bal;
    return;
  }
  let diff = bal - mem.lastBalance;
  mem.lastBalance = bal;
  if (diff >= 500) {
    let big = diff >= 20000;
    let hype = Math.min(60, Math.round(Math.log(diff) * 3)) * tvDaily(player, "income");
    tvEvent(player, hype, 0, `수입 ${tvFmt(diff)}`, big ? "income_big" : "income_small", { amt: tvFmt(diff) });
  } else if (diff <= -2000) {
    tvViewerChat(player, "spend", {}, 1, 4);
  }
}

// ───────────── 이벤트 연결 ─────────────

const TV_RARE_ORES = {
  "minecraft:emerald_ore": "에메랄드", "minecraft:deepslate_emerald_ore": "에메랄드",
  "minecraft:ancient_debris": "고대 잔해",
};

// ───────────── 무슨 일을 하는지 더 정확히 (2026-12-01) ─────────────
// 블록을 놓는다고 다 건축이 아니고, 나무 블록을 부순다고 다 벌목이 아님
//  - 내가 놓은 블록을 다시 부수면 "철거" (벌목·광질·수확으로 안 셈, 광석 이벤트·미션도 X)
//  - 원목은 주변에 나뭇잎이 있을 때만 "벌목" (나무집 원목 부수기는 철거)
//  - 발밑에 놓는 블록은 "발판"(기둥 타기·다리 놓기), 횃불·상자·작업대 같은 건 "설치" → 건축으로 안 셈
//  - 덜 자란 작물을 부수면 수확이 아니라 "덜 자란 작물"
function tvPosKey(b) {
  return `${Math.floor(b.x)},${Math.floor(b.y)},${Math.floor(b.z)}`;
}
function tvPlacedMap(player) {
  let mem = tvMem(player);
  return mem.placedPos || (mem.placedPos = {});
}
function tvWasPlaced(player, b) {
  let m = tvPlacedMap(player);
  let k = tvPosKey(b);
  let t = m[k];
  return !!(t && tvNow() - t < 3600000);
}
function tvNaturalLog(b) {
  // 원목 근처(옆·위 6칸)에 나뭇잎이 있으면 자연 나무로 봄
  let offs = [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2], [1, 1], [-1, -1]];
  for (let k = 0; k <= 6; k++) {
    for (let i = 0; i < offs.length; i++) {
      try {
        let id = String(b.offset(offs[i][0], k, offs[i][1]).id);
        if (/leaves|wart_block|shroomlight/.test(id)) return true;
      } catch (err) {
        return true; // 확인 못 하면 예전처럼 벌목으로
      }
    }
  }
  return false;
}
function tvRipeCrop(b) {
  try {
    let bs = b.blockState;
    let bl = bs.block;
    if (typeof bl.isMaxAge === "function") return !!bl.isMaxAge(bs);
  } catch (err) {
    // 확인 못 하면 수확으로
  }
  return true;
}
const TV_UTILITY_BLOCK = /torch|lantern|chest|barrel|crafting_table|furnace|smoker|anvil|bed$|_bed|sign|campfire|hopper|rail|ladder|scaffolding|shipping_bin|sprinkler|water_|bucket|jukebox|enchanting|brewing|composter|grindstone|stonecutter|loom|smithing|cartography|fletching|lectern|bell|spawner|item_frame|flower_pot|candle/;

BlockEvents.broken((e) => {
  let player = e.player;
  if (!player || player.isFake()) return;
  tvMarkActive(player);
  if (!tvIsOn(player)) return;
  let id = String(e.block.id);
  let short = id.split(":")[1] || id;
  let koBlock = tvBlockName(id);
  let isLog = false, isCrop = false;
  try {
    isLog = e.block.hasTag("minecraft:logs");
    isCrop = e.block.hasTag("minecraft:crops");
  } catch (err) {
    // 태그 확인 실패
  }
  if (tvWasPlaced(player, e.block)) {
    // 내가 놓았던 블록 → 철거 (광석·나무로 안 셈). 표시는 그대로 둠 (다른 스크립트도 같은 판정을 하게)
    tvNote(player, `철거 ${koBlock}`, 1);
    return;
  }
  if (isLog && !tvNaturalLog(e.block)) {
    tvNote(player, `철거 ${koBlock}`, 1);
    return;
  }
  if (isLog) tvNote(player, `벤 나무 ${koBlock}`, 1);
  else if (isCrop || /crop|wheat|carrot|potato|beetroot|melon|pumpkin|berry|grape|tomato|rice/.test(short)) tvNote(player, tvRipeCrop(e.block) ? `수확 ${koBlock}` : `덜 자란 작물 ${koBlock}`, 1);
  else if (/dirt|grass_block|sand|gravel|clay|mud|farmland|podzol/.test(short)) tvNote(player, `판 흙 ${koBlock}`, 1);
  else if (/leaves|grass|fern|flower|vine|torch|snow$/.test(short)) {
    // 잎·풀·횃불 등은 기록 안 함
  } else tvNote(player, `캔 블록 ${koBlock}`, 1);
  if (id == "minecraft:diamond_ore" || id == "minecraft:deepslate_diamond_ore") {
    if (tvFirst(player, "diamond")) tvEvent(player, 25, 5, "생애 첫 다이아몬드!", "diamond_first", {});
    else tvEvent(player, Math.round(25 * tvDaily(player, "diamond")), 0, "다이아몬드", "diamond", {});
  } else if (TV_RARE_ORES[id] || id.indexOf("iridium") >= 0) {
    let label = TV_RARE_ORES[id] || "이리듐";
    let first = tvFirst(player, "ore:" + id);
    tvEvent(player, Math.round(20 * tvDaily(player, "ore:" + id)), first ? 3 : 0, first ? `첫 ${label}!` : label, "rare_ore", { item: label });
  }
  if (id.indexOf("_ore") >= 0 || id == "minecraft:ancient_debris" || isLog) tvMissionProgress(player, "mine", 1);
});

EntityEvents.death((e) => {
  let entity = e.entity;
  // 스트리머가 죽음
  if (entity.isPlayer()) {
    if (entity.isFake && entity.isFake()) return;
    // 다른 플레이어한테 죽었으면 streamPvp.js가 처리 (사망 -30 대신 PvP 반응)
    let pk = e.source ? e.source.player : null;
    if (pk && pk.isPlayer() && !pk.isFake() && String(pk.uuid) != String(entity.uuid) && typeof tvPvpKill == "function") {
      let pm = tvMem(entity).mission;
      if (pm && pm.type != "request") tvMissionEnd(entity, false);
      return;
    }
    let boss = tvBossNearby(entity);
    if (boss) {
      tvEvent(entity, 10, 0, "보스전 사망 (레전드 장면)", "death_boss", {});
      tvRemember(entity, "보스전에서 죽은 거");
    }
    else tvEvent(entity, -30, 0, "사망", "death", {});
    let m = tvMem(entity).mission;
    if (m && m.type != "request") tvMissionEnd(entity, false); // 사연은 죽어도 유지
    return;
  }
  let player = e.source ? e.source.player : null;
  if (!player || !player.isPlayer() || player.isFake()) return;
  tvMarkActive(player);
  if (!entity.isLiving()) return;
  let hp = Number(entity.maxHealth) || 0;
  let mobName = tvEntityName(entity);
  let typeId = String(entity.type);
  let hostile = false;
  try {
    hostile = !!entity.isMonster();
  } catch (err) {
    hostile = false;
  }
  if (hostile) tvMissionProgress(player, "kill", 1);
  tvNote(player, `처치 ${mobName}`, 1);
  if (hp >= 500) {
    let first = tvFirst(player, "boss:" + typeId);
    tvEvent(player, first ? 150 : 60, first ? 30 : 3, `${mobName} 처치!`, "kill_boss", { mob: mobName });
    tvRemember(player, first ? `${mobName} 처음 잡은 거` : `${mobName} 또 잡은 거`);
  } else if (hp >= 100) {
    let first = tvFirst(player, "mini:" + typeId);
    if (first) tvRemember(player, `${mobName} 처음 잡은 거`);
    tvEvent(player, first ? 40 : Math.round(15 * tvDaily(player, "mini")), first ? 5 : 0, `${mobName} 처치`, "kill_mini", { mob: mobName });
  } else if (hostile && tvFirst(player, "kill:" + typeId)) {
    tvChange(player, 3, 1, `처음 잡은 몹: ${mobName}`);
  }
});

// 비속어 → 시청자 이탈 (공백·숫자·특수문자를 빼고 검사)
function tvSwearCheck(player, msg) {
  let words = TV.swearWords || [];
  let norm = String(msg).toLowerCase().replace(/[\s0-9.,!?~_\-*^@#$%&()\[\]{}'"]/g, "");
  if (!words.some((w) => norm.indexOf(w) >= 0)) return false;
  let mult = Math.round(1 / tvDaily(player, "swear")); // 오늘 몇 번째인지
  let hype = -Math.min(60, TV.swearHype * mult);
  let subs = mult >= TV.swearSubsFrom ? -1 : 0;
  tvEvent(player, hype, subs, mult > 1 ? `비속어 (오늘 ${mult}번째)` : "비속어", "swear", {});
  return true;
}

// 채팅 이벤트는 마크가 채팅 전용 스레드(메인 스레드 아님)에서 부름.
// 거기서 블록·청크를 읽으면 메인 스레드를 기다리는데, 메인 스레드는 스크립트 잠금을 기다려서 서로 멈춤 → 2분 뒤 서버 강제 종료
// (2026-12-01 22:55 실제로 터짐: 39Melt 채팅 + 마그마 위 슬라임 데미지 이벤트). 그래서 채팅은 받아 두기만 하고 메인 스레드(틱)에서 처리.
let tvChatInbox = [];
PlayerEvents.chat((e) => {
  tvChatInbox.push({ uuid: String(e.player.uuid), msg: String(e.message) });
});
ServerEvents.tick((e) => {
  if (!tvChatInbox.length) return;
  let list = tvChatInbox;
  tvChatInbox = [];
  list.forEach((c) => {
    let player = null;
    e.server.players.forEach((p) => {
      if (String(p.uuid) == c.uuid) player = p;
    });
    if (!player) return;
    try {
      tvHandleStreamerChat(player, c.msg);
    } catch (err) {
      console.error(`[TheValley] chat error: ${err}`);
    }
  });
});

function tvHandleStreamerChat(player, msg) {
  tvMarkActive(player);
  if (!tvIsOn(player)) return;
  if (TV.chatLog) console.info(`[TVCHAT] ${tvName(player)} ${tvViewers(player)} | >> 스트리머: ${msg}`);
  if (tvSwearCheck(player, msg)) return;
  if (tvStreamerAsk(player, msg)) return; // 시청자에게 하는 부탁 (ㅋㅋ 쳐줘, 투표, 후원 구걸 등)
  if (global.tvAiRequest && global.tvAiRequest(player, "chat", msg)) return; // AI가 답함
  let matched = null;
  global.TV_CHAT_REPLIES.forEach((r) => {
    if (!matched && r.keys.some((k) => msg.indexOf(k) >= 0)) matched = r;
  });
  let mem = tvMem(player);
  if (matched) {
    let n = 2 + Math.floor(Math.random() * 2);
    let lines = matched.lines.slice().sort(() => Math.random() - 0.5);
    for (let i = 0; i < n && i < lines.length; i++) {
      let v = tvPickViewer(player);
      mem.queue.push({ at: tvNow() + 1000 + Math.random() * 4000, name: v.name, color: v.color, msg: lines[i] });
    }
  } else {
    // 키워드가 없어도 스트리머가 말하면 항상 1~2명은 반응
    let n = 2 + Math.floor(Math.random() * 2);
    let lines = global.TV_TEMPLATES.chat_generic.slice().sort(() => Math.random() - 0.5);
    for (let i = 0; i < n; i++) {
      let v = tvPickViewer(player);
      mem.queue.push({ at: tvNow() + 1200 + Math.random() * 3500, name: v.name, color: v.color, msg: lines[i] });
    }
  }
}

ItemEvents.rightClicked((e) => {
  if (e.player && !e.player.isFake()) tvMarkActive(e.player);
});
BlockEvents.rightClicked((e) => {
  if (e.player && !e.player.isFake()) tvMarkActive(e.player);
});
BlockEvents.placed((e) => {
  if (!e.player || e.player.isFake()) return;
  tvMarkActive(e.player);
  let pid = String(e.block.id).split(":")[1] || "";
  let crop = false;
  try {
    crop = e.block.hasTag("minecraft:crops");
  } catch (err) {
    crop = false;
  }
  let koPlaced = tvBlockName(e.block.id);
  let pm = tvPlacedMap(e.player);
  // 작물·묘목 자리는 표시 안 함 (나중에 수확·자란 나무를 철거로 착각하지 않게)
  if (!(crop || /crop|sapling|seed|propagule|fungus/.test(pid))) pm[tvPosKey(e.block)] = tvNow();
  else delete pm[tvPosKey(e.block)];
  let pk = Object.keys(pm);
  if (pk.length > 600) pk.forEach((k) => {
    if (tvNow() - pm[k] > 3600000) delete pm[k];
  });
  // 발밑(내 바로 아래 칸 근처)에 놓으면 기둥 타기·다리 놓기
  let footing = false;
  try {
    let px = Math.floor(Number(e.player.x)), py = Math.floor(Number(e.player.y)), pz = Math.floor(Number(e.player.z));
    let bx = Math.floor(e.block.x), by = Math.floor(e.block.y), bz = Math.floor(e.block.z);
    footing = (by == py - 1 || by == py - 2) && Math.abs(bx - px) <= 1 && Math.abs(bz - pz) <= 1;
  } catch (err) {
    footing = false;
  }
  if (crop || /crop|sapling|seed/.test(pid)) tvNote(e.player, `심은 작물 ${koPlaced}`, 1);
  else if (TV_UTILITY_BLOCK.test(pid)) tvNote(e.player, `설치 ${koPlaced}`, 1);
  else if (footing) tvNote(e.player, `발판 ${koPlaced}`, 1);
  else tvNote(e.player, `놓은 블록 ${koPlaced}`, 1);
});

// 업적: 선릿 밸리 주요 업적만 (streamConfig.js의 advancementRules)
function tvAdvRule(id) {
  let rules = TV.advancementRules || [];
  for (let i = 0; i < rules.length; i++) {
    let r = rules[i];
    if ((r.id && r.id == id) || (r.prefix && id.indexOf(r.prefix) == 0)) return r;
  }
  return null;
}

if (PlayerEvents.advancement) {
  PlayerEvents.advancement((e) => {
    let player = e.player;
    if (!player || player.isFake() || !tvIsOn(player)) return;
    let adv = e.advancement;
    let id = String(adv.id());
    let rule = tvAdvRule(id);
    if (!rule) return;
    let title = "업적";
    try {
      let t = adv.getTitle();
      let c = typeof t.getContents === "function" ? t.getContents() : t.contents;
      title = tvKo(tvG(c, "key", "getKey")) || String(t.string).replace(/[\[\]]/g, "");
    } catch (err) {
      title = "업적";
    }
    tvEvent(player, rule.hype, rule.subs || 0, `업적: ${title}`, "advancement", { item: title });
    if (rule.hype >= 40) tvRemember(player, `'${title}' 업적 딴 거`);
  });
}

// 강화: enhance.js가 결과마다 부름
global.tvOnEnhance = (player, result, level, name) => {
  if (!player || !tvIsOn(player)) return;
  let vars = { item: name, n: level };
  if (result == "success" && level >= 10) tvRemember(player, `+${level} 강화 성공한 거`);
  if (result == "break") tvRemember(player, `+${level} ${name} 터진 거`);
  if (result == "saved") {
    tvEvent(player, Math.round(level * 2), 0, `+${level} 파괴 방지 성공`, "enhance_saved", vars);
    return;
  }
  if (result == "success") {
    if (level >= 7) tvEvent(player, Math.round(level * level * 0.8), level >= 10 ? level : 0, `+${level} 강화 성공`, "enhance_success", vars);
    else tvViewerChat(player, "enhance_success", vars, 1, 3);
  } else if (result == "break") {
    // 파괴는 방송에선 최고의 장면
    tvEvent(player, Math.round(level * level), 0, `+${level} ${name} 파괴`, "enhance_break", vars);
  } else if (result == "down") {
    tvEvent(player, level >= 7 ? 8 : 2, 0, `강화 실패 (+${level} → +${level - 1})`, "enhance_fail", vars);
  } else {
    tvViewerChat(player, "enhance_fail", vars, 1, 3);
  }
};

// 다른 사람의 고강화 성공·파괴 소식 → 방송 중인 다른 스트리머 시청자들이 반응
global.tvOnEnhanceOthers = (who, result, level, name) => {
  who.server.players.forEach((p) => {
    if (p == who || String(p.uuid) == String(who.uuid) || p.isFake() || !tvIsOn(p)) return;
    let vars = { o: tvName(who), n: level, item: name };
    tvViewerChat(p, result == "break" ? "other_enhance_break" : "other_enhance_success", vars, 2 + Math.round(tvBusy(p) * 2), 6);
    tvChange(p, 3, 0, `${tvName(who)}님 +${level} ${result == "break" ? "파괴" : "강화"} 소식`);
  });
};

// 낚시: 시작 스크립트(streamFishing.js)의 Forge 이벤트가 이 함수를 부름
global.tvOnFished = (player, itemIds) => {
  if (!player || player.isFake() || !tvIsOn(player)) return;
  tvMarkActive(player);
  itemIds.forEach((id) => {
    let trade = global.trades ? global.trades.get(String(id)) : null;
    let value = trade ? Number(trade.value) : 0;
    let label = id;
    try {
      label = tvStackName(Item.of(id));
    } catch (err) {
      label = id;
    }
    let first = tvFirst(player, "fish:" + id);
    // 2026-12-01 "낚시 시청자 너무 잘 는다": 값 기준을 낮추고(16→48, 최대 40→15), 10분 안에 많이 낚을수록 덜 오름
    let mem = tvMem(player);
    let nowF = tvNow();
    mem.fishTimes = (mem.fishTimes || []).filter((t) => nowF - t < 600000);
    mem.fishTimes.push(nowF);
    let streak = 1 / (1 + (mem.fishTimes.length - 1) * 0.35);
    let hype = Math.max(1, Math.min(15, Math.round(value / 48))) * (first ? 2 : 1) * tvDaily(player, "fish:" + id) * streak;
    let cat = value >= 160 ? "fish_big" : "fish_small";
    if (first) cat = value >= 160 ? "fish_first" : "fish_first_small";
    // 처음 낚은 물고기 팔로워 +2 → 비싼 물고기만 +1
    tvEvent(player, Math.max(hype >= 0.5 ? 1 : 0, Math.round(hype)), first && value >= 160 ? 1 : 0, first ? `처음 낚은 ${label}` : label, cat, { item: label });
    tvMissionProgress(player, "fish", 1);
    tvNote(player, `낚음 ${label}`, 1);
  });
};

PlayerEvents.loggedIn((e) => {
  let player = e.player;
  tvData(player);
  let mem = tvMem(player);
  mem.lastActive = tvNow();
  mem.lastBalance = null;
  tvUpdateSidebar(player.server);
  player.server.runCommandSilent(`team leave ${tvName(player)}`);
  tvSetSidebarScore(player);
  player.server.scheduleInTicks(60, () => {
    if (player.isRemoved()) return;
    tvShowStoredRecap(player);
    tvApplyRankAwards(player);
  });
  if (tvIsOn(player)) {
    player.server.scheduleInTicks(100, () => {
      if (player.isRemoved()) return;
      tvSessionStart(player);
      tvChange(player, 10, 0, "방송 시작");
      tvViewerChat(player, "stream_on", {}, 2, 8);
      tvRegGreet(player);
      player.tell(Text.of("[방송] 방송 중이에요. /방송 을 입력하면 메뉴가 열려요.").gray());
    });
  }
});

PlayerEvents.loggedOut((e) => {
  let player = e.player;
  let id = String(player.uuid);
  player.server.runCommandSilent(`bossbar remove ${tvBossbarId(player)}`);
  // 오른쪽 순위표에는 지금 방송 중인(접속한) 사람만
  player.server.runCommandSilent(`scoreboard players reset ${tvName(player)} tv_viewers`);
  try {
    tvSessionEnd(player, true);
  } catch (err) {
    console.error("[TheValley] stream recap error: " + err);
  }
  delete TV_ACTIVE[id];
});

function tvIsSpectator(p) {
  try {
    return !!p.isSpectator();
  } catch (err) {
    return false;
  }
}

PlayerEvents.tick((e) => {
  let player = e.player;
  if (player.age % TV_TICKS_PER_SEC != 0) return;
  if (player.isFake()) return;
  // 관전 모드면 방송 잠깐 멈춤 (채팅·시청자 변화 없음, 2026-11-30 재현 요청)
  if (tvIsSpectator(player)) return;
  try {
    tvSecond(player);
  } catch (err) {
    console.error("[TheValley] stream tick error: " + err);
  }
});

// ───────────── 방송 결산 ─────────────
// 레전드 장면 = 이번 방송에서 시청자가 가장 많이 늘어난 순간 3개 (같은 이유는 한 번만)

function tvSessionStart(player) {
  let mem = tvMem(player);
  let v = tvViewers(player);
  mem.session = { start: tvNow(), startViewers: v, peak: v, donated: 0, donations: 0, topDonation: null, missions: 0, highlights: [], subsStart: tvSubs(player) };
}

function tvSessionNote(player, diff, reason) {
  let mem = tvMem(player);
  if (!mem.session) return;
  let v = tvViewers(player);
  if (v > mem.session.peak) mem.session.peak = v;
  tvRankNote(player, v);
  if (diff <= 0 || reason == "방송 시작" || reason == "꾸준한 방송") return;
  let h = mem.session.highlights;
  let same = h.filter((x) => x.reason == reason)[0];
  if (same) {
    if (diff > same.diff) same.diff = diff;
  } else {
    h.push({ reason: reason, diff: diff });
  }
  h.sort((a, b) => b.diff - a.diff);
  if (h.length > 3) h.length = 3;
}

function tvSessionDonation(player, amount, from) {
  let mem = tvMem(player);
  if (!mem.session) return;
  mem.session.donated += amount;
  mem.session.donations++;
  if (!mem.session.topDonation || amount > mem.session.topDonation.amount) mem.session.topDonation = { amount: amount, from: from };
}

function tvRecapLines(r) {
  let min = Math.max(1, Math.round(r.durationSec / 60));
  let lines = [
    "§c━━━━━━ 오늘 방송 결산 ━━━━━━",
    `§f방송 시간 §e${min >= 60 ? Math.floor(min / 60) + "시간 " + (min % 60) + "분" : min + "분"}§f · 최고 시청자 §e${tvFmt(r.peak)}§f명`,
    `§f팔로워 §e${tvFmt(r.subsStart)} → ${tvFmt(r.subsEnd)}§f (${r.subsEnd - r.subsStart >= 0 ? "+" : ""}${tvFmt(r.subsEnd - r.subsStart)})`,
    `§f받은 후원 §e${tvFmt(r.donated)}§f (${r.donations}회) · 미션 성공 §e${r.missions}§f번`,
  ];
  if (r.topDonation) lines.push(`§f최고 후원 §e${tvFmt(r.topDonation.amount)}§f · ${r.topDonation.from}`);
  if (r.highlights.length) {
    lines.push("§6레전드 장면");
    r.highlights.forEach((h, i) => lines.push(`  §e${i + 1}. §f${h.reason} §a(+${tvFmt(h.diff)}명)`));
  }
  lines.push("§c━━━━━━━━━━━━━━━━━━━━━━");
  return lines;
}

function tvSessionEnd(player, loggingOut) {
  let mem = tvMem(player);
  let sess = mem.session;
  mem.session = null;
  if (!sess) return;
  let durationSec = (tvNow() - sess.start) / 1000;
  if (durationSec < 120) return; // 2분 미만은 결산 안 함
  let recap = {
    durationSec: durationSec, peak: sess.peak, subsStart: sess.subsStart, subsEnd: tvSubs(player),
    donated: sess.donated, donations: sess.donations, topDonation: sess.topDonation, missions: sess.missions, highlights: sess.highlights,
  };
  if (loggingOut) {
    tvData(player).tvLastRecap = tvJson(recap); // 다음 접속 때 보여줌
  } else {
    tvRecapLines(recap).forEach((l) => player.tell(l));
    tvRecapAi(player, recap);
  }
}

// AI 한 줄 평 (방송을 끌 때만, AI가 켜져 있으면)
function tvRecapAi(player, recap) {
  if (!global.tvAiRequest) return;
  let min = Math.max(1, Math.round(recap.durationSec / 60));
  let parts = [
    `방송 ${min}분`,
    `최고 시청자 ${recap.peak}명`,
    `팔로워 ${recap.subsStart}→${recap.subsEnd}`,
    `후원 ${recap.donations}회 ${recap.donated}원`,
    `미션 성공 ${recap.missions}번`,
  ];
  if (recap.highlights.length) parts.push("주요 장면: " + recap.highlights.map((h) => h.reason).join(", "));
  global.tvAiRequest(player, "recap", parts.join(" / "), {}, (p, lines) => {
    if (!p || !lines.length || !lines[0].m) return;
    p.tell(Text.of("[오늘의 한 줄 평] ").color("#FF77FF").append(Text.of(lines[0].m.slice(0, 60)).white()));
  });
}

function tvShowStoredRecap(player) {
  let pd = tvData(player);
  let raw = String(pd.tvLastRecap || "");
  if (!raw) return;
  pd.tvLastRecap = "";
  try {
    player.tell("§7지난 방송 결산이에요.");
    tvRecapLines(JSON.parse(raw)).forEach((l) => player.tell(l));
  } catch (err) {
    console.error("[TheValley] recap parse error: " + err);
  }
}

// ───────────── 구독자 달성 트로피 ─────────────

function tvCheckTrophies(player) {
  let subs = tvSubs(player);
  TV.trophies.forEach((t) => {
    if (subs < t.subs) return;
    if (!tvFirst(player, "trophy:" + t.id)) return;
    let name = tvName(player);
    player.server.runCommandSilent(`give ${name} ${t.block}{BlockEntityTag:{Trophy:"${t.id}"}}`);
    player.server.runCommandSilent(
      `tellraw @a ${tvJson([{ text: "[방송] ", color: "#FF5555" }, { text: `${name}님 팔로워 ${tvFmt(t.subs)}명 달성! `, color: "#FFFFFF" }, { text: t.name, color: t.color, bold: true }])}`
    );
    player.server.runCommandSilent(`execute as ${name} at @s run playsound minecraft:ui.toast.challenge_complete player @s ~ ~ ~ 1 1`);
    tvViewerChat(player, "trophy", { item: t.name }, 4, 6);
  });
}

// ───────────── 일간 순위 ─────────────
// 오른쪽 순위표는 실시간 시청자. 매일 자정(한국·일본 시간)에 그날 최고 시청자 순위로 보너스 후원 (미정산금으로)
// 서버 컴퓨터 시간대와 상관없이 UTC+TV.rankUtcOffsetHours 기준으로 날짜를 셈

function tvRankWeek(server) {
  return Math.floor((Date.now() + TV.rankUtcOffsetHours * 3600000) / 86400000);
}
function tvRankLoad(server) {
  try {
    let raw = server.persistentData.tvRankJson;
    if (raw) return JSON.parse(String(raw));
  } catch (err) {
    console.error("[TheValley] rank load error: " + err);
  }
  return { week: tvRankWeek(server), players: {}, awards: {} };
}
function tvRankSave(server, data) {
  server.persistentData.tvRankJson = tvJson(data);
}

function tvRankNote(player, viewers) {
  let server = player.server;
  let data = tvRankLoad(server);
  let id = String(player.uuid);
  let cur = data.players[id];
  if (cur && cur.peak >= viewers) return;
  data.players[id] = { name: tvName(player), peak: viewers };
  tvRankSave(server, data);
}

function tvRankCheck(server) {
  let data = tvRankLoad(server);
  let week = tvRankWeek(server);
  if (week == data.week) return;
  let ranked = Object.keys(data.players)
    .map((id) => ({ id: id, name: data.players[id].name, peak: data.players[id].peak }))
    .sort((a, b) => b.peak - a.peak)
    .slice(0, TV.rankRewards.length);
  if (ranked.length) {
    server.runCommandSilent(`tellraw @a ${tvJson({ text: "━━━━ [방송] 오늘의 시청자 순위 ━━━━", color: "#FF5555" })}`);
    ranked.forEach((r, i) => {
      let award = tvRoundCoins(Math.min(TV.rankRewardCaps[i], r.peak * TV.rankRewards[i]));
      data.awards[r.id] = (data.awards[r.id] || 0) + award;
      server.runCommandSilent(
        `tellraw @a ${tvJson([{ text: `${i + 1}등 `, color: "#FFD54F", bold: true }, { text: `${r.name} · 최고 ${tvFmt(r.peak)}명 · 보너스 후원 ${tvFmt(award)}`, color: "#FFFFFF" }])}`
      );
    });
  }
  data.week = week;
  data.players = {};
  tvRankSave(server, data);
  server.players.forEach((p) => tvApplyRankAwards(p));
}

function tvApplyRankAwards(player) {
  let server = player.server;
  let data = tvRankLoad(server);
  let id = String(player.uuid);
  let award = data.awards[id];
  if (!award) return;
  delete data.awards[id];
  tvRankSave(server, data);
  let pd = tvData(player);
  pd.tvPending = Number(pd.tvPending) + award;
  pd.tvDonatedTotal = Number(pd.tvDonatedTotal) + award;
  player.tell(Text.of(`[방송] 일간 순위 보너스 ${tvFmt(award)}이 미정산 후원금에 들어왔어요.`).gold());
}

ServerEvents.tick((e) => {
  let server = e.server;
  if (server.tickCount % 600 != 0) return; // 30초마다
  try {
    tvRankCheck(server);
  } catch (err) {
    console.error("[TheValley] rank tick error: " + err);
  }
});

// ───────────── 명령어 ─────────────

function tvSetOn(player, on) {
  let pd = tvData(player);
  pd.tvOn = on ? 1 : 0;
  let mem = tvMem(player);
  if (!on) {
    if (mem.mission) {
      mem.mission = null;
      player.server.runCommandSilent(`bossbar remove ${tvBossbarId(player)}`);
    }
    player.tell(Text.of("[방송] 방송을 껐어요. 시청자가 서서히 빠져요.").gray());
    tvSessionEnd(player, false);
  } else {
    player.tell(Text.of("[방송] 방송을 켰어요!").green());
    tvSessionStart(player);
    tvChange(player, 10, 0, "방송 시작");
    tvViewerChat(player, "stream_on", {}, 2, 8);
    tvRegGreet(player);
  }
  tvSetSidebarScore(player);
  tvRenderChat(player);
  return 1;
}

function tvStats(player) {
  let pd = tvData(player);
  let tier = tvTier(player);
  let mem = tvMem(player);
  let lines = [
    `§c[방송 통계]§r ${tvIsOn(player) ? "§aON" : "§7OFF"}`,
    `§f시청자 §e${tvFmt(tvViewers(player))}§f = 팔로워 §e${tvFmt(tvSubs(player))}§f × 화제성 §e${(1 + tvHype(player) / 100).toFixed(2)}배`,
    typeof tvPaidStatusLine == "function" ? tvPaidStatusLine(player) : "",
    typeof tvTrainStatusLine == "function" ? tvTrainStatusLine(player) : "",
    `§f등급 §e${tier.name}§f (정산 수수료 ${Math.round(tier.fee * 100)}%)`,
    `§f미정산 후원금 §e${tvFmt(pd.tvPending)}§7 (병원비는 계좌에서 먼저, 모자라면 여기서)`,
    `§f누적 후원 §e${tvFmt(pd.tvDonatedTotal)}§f · 해골 광산 최고 ${pd.tvSkullBest}구간`,
    "§7최근 변동:",
  ];
  mem.changes.slice(-6).reverse().forEach((c) => {
    let sign = c.diff >= 0 ? "§a+" : "§c";
    lines.push(`  ${sign}${tvFmt(c.diff)}§7 · ${c.reason}${c.subs ? ` (팔로워 ${c.subs > 0 ? "+" : ""}${c.subs})` : ""}`);
  });
  lines.forEach((l) => {
    if (l) player.tell(l);
  });
  if (Number(pd.tvPending) > 0) tvSettleHint(player, false);
  return 1;
}

function tvToggleChat(player, on) {
  tvData(player).tvChatOn = on ? 1 : 0;
  tvRenderChat(player);
  player.tell(Text.of(`[방송] 방송 채팅창 ${on ? "켬" : "끔"}`).gray());
  return 1;
}

// ───────────── 병원비 ─────────────
// streamFeeHook.js: 미정산금도 계좌에 있는 돈으로 쳐서 병원비를 계산하고, 계좌에서 먼저 뺀다.

// ───────────── 메뉴 (상자 모양 창, KubeJS 기본 기능) ─────────────

function tvMenuItem(id, name, color, lore) {
  let item = Item.of(id).withName(Text.of(name).color(color).italic(false));
  if (lore && lore.length) item = item.withLore(lore.map((l) => Text.of(l).gray().italic(false)));
  return item;
}

// gui.button은 아이템 이름을 덮어써서 직접 칸을 채운다
function tvBtn(gui, x, y, item, cb) {
  gui.slot(x, y, (slot) => {
    slot.item = item;
    slot.resetClickHandlers(); // 다시 그릴 때 클릭 동작이 겹치지 않게
    if (cb) slot.leftClicked = cb;
  });
}

function tvCloseGui(player) {
  if (typeof player.closeContainer === "function") player.closeContainer();
  else player.server.runCommandSilent(`execute as ${tvName(player)} run tp @s @s`);
}

function tvOpenMenu(player) {
  player.openChestGUI(Text.of("방송 메뉴"), 3, (gui) => {
    gui.playerSlots = false;
    let draw = () => {
      let pd = tvData(player);
      let on = tvIsOn(player);
      let tier = tvTier(player);
      let pending = Number(pd.tvPending) || 0;
      let fee = Math.min(pending, Math.ceil((pending * tier.fee) / 100) * 100);
      gui.slot(4, 0, (slot) => {
        slot.resetClickHandlers();
        slot.item = tvMenuItem(on ? "minecraft:redstone_torch" : "minecraft:lever", on ? "● 방송 중" : "방송 꺼짐", on ? "#FF5555" : "#AAAAAA", [
          `시청자 ${tvFmt(tvViewers(player))}명`,
          `팔로워 ${tvFmt(tvSubs(player))}명 · 등급 ${tier.name}`,
          typeof tvPaidSubs == "function" ? `구독자 ${tvFmt(tvPaidSubs(player))}명 (방송 2시간마다 1명당 1,000원)` : "",
          `누적 후원 ${tvFmt(pd.tvDonatedTotal)}`,
        ]);
      });
      tvBtn(gui, 2, 1, tvMenuItem(on ? "minecraft:red_dye" : "minecraft:lime_dye", on ? "방송 끄기" : "방송 켜기", on ? "#F28B82" : "#7EE0A1", [on ? "누르면 방송을 꺼요" : "누르면 방송을 켜요"]), (e) => {
        tvSetOn(player, !tvIsOn(player));
        draw();
      });
      tvBtn(gui, 4, 1, tvMenuItem(pending > 0 ? "minecraft:gold_ingot" : "minecraft:iron_nugget", "정산하기", "#FFD54F", [
        `미정산 후원금 ${tvFmt(pending)}`,
        `수수료 ${Math.round(tier.fee * 100)}% (${tvFmt(fee)}) 떼고`,
        `${tvFmt(pending - fee)} 입금`,
      ]), (e) => {
        tvSettle(player);
        draw();
      });
      let chatOn = Number(pd.tvChatOn) == 1;
      tvBtn(gui, 6, 1, tvMenuItem("minecraft:oak_sign", chatOn ? "방송 채팅창 끄기" : "방송 채팅창 켜기", "#FFFFFF", [chatOn ? "화면 왼쪽 채팅창을 숨겨요" : "화면 왼쪽 채팅창을 보여요"]), (e) => {
        tvToggleChat(player, Number(tvData(player).tvChatOn) != 1);
        draw();
      });
      let rankOn = tvRankOn(player);
      tvBtn(gui, 2, 2, tvMenuItem("minecraft:item_frame", rankOn ? "시청자 순위 끄기" : "시청자 순위 켜기", "#FF8A80", [rankOn ? "화면 오른쪽 순위를 숨겨요" : "화면 오른쪽 순위를 보여요"]), (e) => {
        tvToggleRank(player, !tvRankOn(player));
        draw();
      });
      let ov = tvOverlay(player);
      tvBtn(gui, 6, 2, tvMenuItem("minecraft:painting", "채팅창 설정", "#9AD0EC", [
        `위치: ${TV_OVERLAY_POS.filter((p) => p.key == ov.pos)[0].name}`,
        `줄 수: ${ov.lines}줄 · 글자 크기: ${Math.round(ov.scale * 100)}%`,
        "누르면 설정 창이 열려요",
      ]), (e) => tvOpenOverlayMenu(player));
      tvBtn(gui, 8, 2, tvMenuItem("minecraft:barrier", "닫기", "#AAAAAA", []), (e) => tvCloseGui(player));
      gui.sync();
    };
    draw();
  });
  return 1;
}

function tvNextOf(list, cur) {
  let i = list.indexOf(cur);
  return list[(i + 1) % list.length];
}

function tvOpenOverlayMenu(player) {
  player.openChestGUI(Text.of("채팅창 설정"), 3, (gui) => {
    gui.playerSlots = false;
    let draw = () => {
      let pd = tvData(player);
      let ov = tvOverlay(player);
      let posName = TV_OVERLAY_POS.filter((p) => p.key == ov.pos)[0].name;
      tvBtn(gui, 2, 1, tvMenuItem("minecraft:compass", `위치: ${posName}`, "#9AD0EC", TV_OVERLAY_POS.map((p) => (p.key == ov.pos ? "▶ " : "   ") + p.name).concat(["누르면 다음 위치로"])), (e) => {
        let keys = TV_OVERLAY_POS.map((p) => p.key);
        tvData(player).tvOvPos = tvNextOf(keys, tvOverlay(player).pos);
        tvRenderChat(player);
        draw();
      });
      tvBtn(gui, 4, 1, tvMenuItem("minecraft:paper", `줄 수: ${ov.lines}줄`, "#FFFFFF", [TV_OVERLAY_LINES.map((n) => (n == ov.lines ? `[${n}]` : `${n}`)).join(" "), "누르면 바뀌어요"]), (e) => {
        tvData(player).tvOvLines = tvNextOf(TV_OVERLAY_LINES, tvOverlay(player).lines);
        tvRenderChat(player);
        draw();
      });
      tvBtn(gui, 6, 1, tvMenuItem("minecraft:spyglass", `글자 크기: ${Math.round(ov.scale * 100)}%`, "#FFFFFF", [TV_OVERLAY_SCALES.map((n) => (n == ov.scale ? `[${Math.round(n * 100)}%]` : `${Math.round(n * 100)}%`)).join(" "), "누르면 바뀌어요"]), (e) => {
        tvData(player).tvOvScale = tvNextOf(TV_OVERLAY_SCALES, tvOverlay(player).scale);
        tvRenderChat(player);
        draw();
      });
      tvBtn(gui, 4, 2, tvMenuItem("minecraft:gray_dye", "기본값으로", "#AAAAAA", ["왼쪽 가운데 · 8줄 · 100%"]), (e) => {
        let d = tvData(player);
        d.tvOvPos = "left";
        d.tvOvLines = TV.chatLines;
        d.tvOvScale = 1;
        tvRenderChat(player);
        draw();
      });
      tvBtn(gui, 0, 2, tvMenuItem("minecraft:arrow", "뒤로", "#AAAAAA", []), (e) => tvOpenMenu(player));
      tvBtn(gui, 8, 2, tvMenuItem("minecraft:barrier", "닫기", "#AAAAAA", []), (e) => tvCloseGui(player));
      gui.sync();
    };
    draw();
  });
  return 1;
}

// ───────────── 자체 점검 (OP, 콘솔에서 "stream selftest") ─────────────
// 플레이어 없이 확인할 수 있는 실제 게임 기능: 작물 다 자람 판정, 원목 주변 나뭇잎 판정, 이벤트 존재 여부
// 스폰 위 하늘(Y 300 근처)에 잠깐 블록을 놓고 확인한 뒤 바로 지움
function tvSelfTest(server) {
  let lv = server.overworld();
  let sp = lv.getSharedSpawnPos();
  let x = sp.x, z = sp.z, y = 300;
  let cmd = (c) => server.runCommandSilent(`execute in minecraft:overworld run ${c}`);
  let out = [];
  try {
    cmd(`forceload add ${x} ${z}`);
    cmd(`setblock ${x} ${y} ${z} minecraft:farmland`);
    cmd(`setblock ${x} ${y + 1} ${z} minecraft:wheat[age=7]`);
    cmd(`setblock ${x + 1} ${y} ${z} minecraft:farmland`);
    cmd(`setblock ${x + 1} ${y + 1} ${z} minecraft:wheat[age=0]`);
    cmd(`setblock ${x + 5} ${y} ${z} minecraft:oak_log`);
    cmd(`setblock ${x + 5} ${y + 3} ${z} minecraft:oak_leaves[persistent=true]`);
    cmd(`setblock ${x + 10} ${y} ${z} minecraft:oak_log`);
    let ripe = lv.getBlock(x, y + 1, z), young = lv.getBlock(x + 1, y + 1, z);
    let treeLog = lv.getBlock(x + 5, y, z), houseLog = lv.getBlock(x + 10, y, z);
    out.push(`다 자란 밀=${String(ripe.id)} 판정 ${tvRipeCrop(ripe)} (기대 true)`);
    out.push(`어린 밀=${String(young.id)} 판정 ${tvRipeCrop(young)} (기대 false)`);
    out.push(`잎 있는 원목 판정 ${tvNaturalLog(treeLog)} (기대 true)`);
    out.push(`잎 없는 원목 판정 ${tvNaturalLog(houseLog)} (기대 false)`);
    let bs = ripe.blockState;
    out.push(`isMaxAge 함수 있음: ${typeof bs.block.isMaxAge === "function"}`);
    out.push(`EntityEvents.hurt 있음: ${!!EntityEvents.hurt}`);
    out.push(`위치 키: ${tvPosKey(treeLog)}`);
  } catch (err) {
    out.push(`오류: ${err}`);
  }
  [[0, 1], [0, 0], [1, 1], [1, 0], [5, 0], [5, 3], [10, 0]].forEach((o) => cmd(`setblock ${x + o[0]} ${y + o[1]} ${z} minecraft:air`));
  cmd(`forceload remove ${x} ${z}`);
  out.forEach((l) => console.info(`[TheValley selftest] ${l}`));
}

// ───────────── 초기화 (OP) ─────────────
// 구독자·화제성·미정산 후원금·누적 후원·첫 기록·트로피 기록·해골 광산 기록을 처음 상태로 (방송 켜짐/채팅창 설정은 유지)
function tvResetPlayer(player) {
  let pd = player.persistentData;
  let on = pd.tvOn, chatOn = pd.tvChatOn;
  pd.tvInit = 0;
  tvData(player);
  if (on != null) pd.tvOn = on;
  if (chatOn != null) pd.tvChatOn = chatOn;
  let mem = tvMem(player);
  mem.changes = [];
  mem.donTot = null;
  mem.session = tvIsOn(player) ? null : mem.session;
  if (tvIsOn(player)) tvSessionStart(player);
  if (mem.mission) {
    mem.mission = null;
    player.server.runCommandSilent(`bossbar remove ${tvBossbarId(player)}`);
  }
  tvSetSidebarScore(player);
  tvRenderChat(player);
  player.tell(Text.of("[방송] 방송 데이터가 초기화됐어요 (팔로워·구독자·후원금·기록).").yellow());
}

function tvResetAll(server, by) {
  server.persistentData.tvResetEpoch = String(Date.now());
  server.persistentData.tvRankJson = "";
  server.players.forEach((p) => tvResetPlayer(p));
  server.runCommandSilent(`tellraw @a ${tvJson({ text: `[방송] ${by}님이 모든 방송 데이터를 초기화했어요. 접속하지 않은 사람은 다음 접속 때 초기화돼요.`, color: "#FFD54F" })}`);
}

ServerEvents.commandRegistry((event) => {
  let { commands: Commands, arguments: Arguments } = event;
  let run = (fn) => (ctx) => {
    let player = ctx.source.player;
    if (!player) return 0;
    return fn(player) || 1;
  };
  let build = (root, words) =>
    Commands.literal(root)
      .executes(run(tvOpenMenu))
      .then(Commands.literal(words.on).executes(run((p) => tvSetOn(p, true))))
      .then(Commands.literal(words.off).executes(run((p) => tvSetOn(p, false))))
      .then(Commands.literal(words.stats).executes(run(tvStats)))
      .then(Commands.literal(words.settle).executes(run(tvSettle)))
      .then(Commands.literal(words.send).executes(run(tvRequestSend)))
      .then(
        Commands.literal(words.rank)
          .then(Commands.literal(words.on).executes(run((p) => tvToggleRank(p, true))))
          .then(Commands.literal(words.off).executes(run((p) => tvToggleRank(p, false))))
      )
      .then(Commands.literal("ai").requires((src) => src.hasPermission(2)).executes(run((p) => (global.tvAiStats ? global.tvAiStats(p) : 0))))
      .then(
        Commands.literal("selftest")
          .requires((src) => src.hasPermission(2))
          .executes((ctx) => {
            tvSelfTest(ctx.source.server);
            return 1;
          })
      )
      .then(
        Commands.literal(words.reset)
          .requires((src) => src.hasPermission(2))
          .then(
            Commands.literal(words.all).executes((ctx) => {
              tvResetAll(ctx.source.server, ctx.source.player ? tvName(ctx.source.player) : "관리자");
              return 1;
            })
          )
          .then(
            Commands.argument("target", Arguments.PLAYER.create(event)).executes((ctx) => {
              let target = Arguments.PLAYER.getResult(ctx, "target");
              tvResetPlayer(target);
              if (ctx.source.player && ctx.source.player != target) ctx.source.player.tell(Text.of(`[방송] ${tvName(target)} 방송 데이터 초기화 완료`).yellow());
              return 1;
            })
          )
      )
      .then(
        Commands.literal(words.chat)
          .then(Commands.literal(words.on).executes(run((p) => tvToggleChat(p, true))))
          .then(Commands.literal(words.off).executes(run((p) => tvToggleChat(p, false))))
      );
  event.register(build("stream", { on: "on", off: "off", stats: "stats", settle: "settle", chat: "chat", reset: "reset", all: "all", send: "send", rank: "rank" }));
  event.register(build("방송", { on: "켜기", off: "끄기", stats: "통계", settle: "정산", chat: "채팅", reset: "초기화", all: "전원", send: "보내기", rank: "순위" }));
});

ServerEvents.loaded((e) => {
  tvUpdateSidebar(e.server);
  // 한국어 이름표를 미리 불러와서 확인 (예: 대구 / 좀비)
  console.info(`[TheValley] 이름표 확인: ${tvKo("item.minecraft.cod")} / ${tvKo("entity.minecraft.zombie")}`);
});
