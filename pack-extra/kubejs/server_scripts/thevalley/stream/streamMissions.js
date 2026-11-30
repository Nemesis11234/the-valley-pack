// priority: 6
// The Valley 방송: 시청자 미션 종류 (2026-12-01 다양화)
//  - 지금 하는 일·장소·시간에 맞는 미션이 더 잘 나옴 (광산에선 광석, 밤엔 몹, 낚싯대 들면 낚시 …)
//  - 미션마다 시청자가 말하는 방식도 여러 가지
//  - 진행은 stream.js의 tvMissionProgress / tvMissionTick / tvMissionEnd를 그대로 씀
// 주의: 이 Rhino는 블록({ }) 안의 const를 오류로 처리함. let만.

const TV_MISSION_MOBS = [
  { id: "minecraft:zombie", ko: "좀비", n: [4, 7] },
  { id: "minecraft:skeleton", ko: "스켈레톤", n: [3, 6] },
  { id: "minecraft:spider", ko: "거미", n: [3, 5] },
  { id: "minecraft:creeper", ko: "크리퍼", n: [2, 4] },
];

// 시청자가 미션 거는 말투 ({t} 시간, {n} 개수, {r} 보상, {what} 대상)
const TV_MISSION_SAY = {
  kill: ["{t} 안에 몹 {n}마리 잡으면 {r} 쏨", "몹 {n}마리 컷 ㄱㄱ {t} 줌", "{t} 안에 {n}킬 하면 {r}", "학살 미션: {t}에 몹 {n}마리"],
  kill_mob: ["{what} {n}마리 잡아 와요 {t} 안에", "{what} {n}마리 잡으면 {r} ㅋㅋ", "{t} 안에 {what} {n}마리 사냥", "오늘의 사냥감: {what} {n}마리 ({t})"],
  ore: ["{t} 안에 광석 {n}개 캐면 {r}", "광석 {n}개 ㄱㄱ {t} 줌", "광부 미션: {t}에 광석 {n}개", "{n}개만 캐 와요 광석으로 ({t})"],
  log: ["{t} 안에 원목 {n}개 캐기", "나무 {n}개 베면 {r} 쏨", "벌목 미션 {n}개 {t} ㄱ", "{t}에 원목 {n}개 가능?"],
  harvest: ["다 자란 작물 {n}개 수확하면 {r}", "{t} 안에 수확 {n}개 ㄱㄱ", "농부 미션: {t}에 작물 {n}개 수확", "수확 {n}개 하면 {r} 드림"],
  plant: ["{t} 안에 씨앗 {n}개 심기", "작물 {n}개 심으면 {r}", "밭 늘리자 {n}개 심기 ({t})"],
  place: ["{t} 안에 블록 {n}개 쌓기", "건축 미션: 블록 {n}개 ({t})", "{n}블록 놓으면 {r} ㅋㅋ", "{t} 동안 뭐라도 {n}개 지어 봐요"],
  fish: ["{t} 안에 물고기 {n}마리 낚기", "물고기 {n}마리 낚으면 {r}", "낚시 미션 {n}마리 ㄱ ({t})", "{t}에 {n}마리 가능?"],
  goto: ["{t} 안에 ({x}, {z})까지 와 봐요", "좌표 찍어 줌 ({x}, {z}) {t} 안에", "여기 가 봐요 ({x}, {z}) {r} 걸게", "({x}, {z})에 뭐 있는지 보러 가요 {t} 줌"],
  high: ["{t} 안에 Y {y} 위로 올라가기", "높은 데 가 봐요 Y {y} ({t})", "하늘 구경 미션: Y {y}까지 {t}"],
  deep: ["{t} 안에 Y {y} 아래로 내려가기", "Y {y}까지 파고 내려가요 ({t})", "지하 탐험 미션: Y {y} 아래 {t}"],
  travel: ["{t} 동안 {n}블록 이동하기", "산책 미션 {n}블록 ({t})", "{t} 안에 {n}블록 달려요", "멀리 가 봐요 {n}블록 ({t})"],
  nohit: ["{t} 동안 한 대도 안 맞기", "{t} 노히트 하면 {r}", "무피격 미션 {t} ㄱㄱ", "{t} 동안 맞으면 실패 ㅋㅋ"],
  sleep: ["{t} 안에 침대에서 자기", "밤인데 자요 {t} 안에", "꿀잠 미션 {t} 안에 침대 ㄱ"],
};

function tvMissionTimeLabel(sec) {
  return sec >= 60 ? `${Math.round(sec / 60)}분` : `${sec}초`;
}

function tvMissionRandN(a, b) {
  return a + Math.floor(Math.random() * (b - a + 1));
}

// 지금 상황에 맞게 미션 하나 고르기. 못 고르면 null (stream.js가 원래 방식으로)
function tvMissionPick(player) {
  let sits = {};
  try {
    tvSituations(player).forEach((s) => (sits[s.k] = 1));
  } catch (err) {
    sits = {};
  }
  let dim = String(player.level.dimension);
  let over = dim == "minecraft:overworld";
  let y = Math.floor(Number(player.y) || 64);
  let night = !!sits.night;
  let under = !!(sits.underground || sits.skull);
  // 선릿 밸리는 오버월드 높이 50 위(지상)엔 적대 몹이 안 나옴 (incontrol spawn.json). 동굴·해골광산·다른 차원에서만
  let mobsHere = !over || y < 50;
  let defs = [];
  let add = (w, fn) => {
    if (w > 0) defs.push({ w: w, fn: fn });
  };

  add(mobsHere ? (under ? 5 : 3) : 0, () => {
    let n = tvMissionRandN(5, 10);
    return { type: "kill", goal: n, sec: 300, text: `5분 안에 적대 몹 ${n}마리 잡기`, n: n };
  });
  add(mobsHere && over ? (under ? 4 : 2) : 0, () => {
    let mob = tvRand(TV_MISSION_MOBS);
    let n = tvMissionRandN(mob.n[0], mob.n[1]);
    return { type: "kill_mob", mob: mob.id, what: mob.ko, goal: n, sec: 420, text: `7분 안에 ${mob.ko} ${n}마리 잡기`, n: n, rewardMult: 1.2 };
  });
  add(under ? 9 : 1, () => {
    let n = tvMissionRandN(6, 14);
    return { type: "ore", goal: n, sec: 300, text: `5분 안에 광석 ${n}개 캐기`, n: n };
  });
  add(sits.chopping ? 9 : over && !under ? 1.5 : 0, () => {
    let n = tvMissionRandN(16, 32);
    return { type: "log", goal: n, sec: 180, text: `3분 안에 원목 ${n}개 캐기`, n: n };
  });
  add(sits.harvest ? 9 : sits.planting ? 2 : 0, () => {
    let n = tvMissionRandN(10, 30);
    return { type: "harvest", goal: n, sec: 240, text: `4분 안에 다 자란 작물 ${n}개 수확`, n: n };
  });
  add(sits.planting ? 7 : sits.harvest ? 2 : 0, () => {
    let n = tvMissionRandN(12, 32);
    return { type: "plant", goal: n, sec: 180, text: `3분 안에 씨앗 ${n}개 심기`, n: n };
  });
  add(sits.building ? 9 : 0.5, () => {
    let n = tvMissionRandN(40, 100);
    return { type: "place", goal: n, sec: 300, text: `5분 안에 블록 ${n}개 놓기`, n: n };
  });
  add(sits.fishing || sits.hold_rod ? 11 : sits.water || sits.rain ? 1.5 : 0.7, () => {
    let n = tvMissionRandN(1, 3);
    return { type: "fish", goal: n, sec: 300, text: `5분 안에 물고기 ${n}마리 낚기`, n: n };
  });
  add(over && !under ? 2 : 0, () => {
    let a = Math.random() * 6.283185307179586;
    let r = 80 + Math.random() * 100;
    let tx = Math.round(player.x + Math.cos(a) * r), tz = Math.round(player.z + Math.sin(a) * r);
    return { type: "goto", tx: tx, tz: tz, goal: 1, sec: 180, text: `3분 안에 좌표 (${tx}, ${tz})까지 가기` };
  });
  add(over && !under && y < 110 ? 1 : 0, () => {
    let ty = Math.max(y + 30, 120);
    return { type: "high", ty: ty, goal: 1, sec: 240, text: `4분 안에 Y ${ty} 위로 올라가기`, y: ty };
  });
  add(over && y > 10 ? (under ? 2 : 0.7) : 0, () => {
    let ty = Math.min(y - 30, 0);
    return { type: "deep", ty: ty, goal: 1, sec: 300, text: `5분 안에 Y ${ty} 아래로 내려가기`, y: ty, rewardMult: 1.2 };
  });
  add(over && !under ? 1.2 : 0, () => {
    let n = tvMissionRandN(3, 6) * 100;
    return { type: "travel", goal: n, sec: 240, text: `4분 동안 ${n}블록 이동하기`, n: n };
  });
  add(mobsHere ? 2 : 0, () => {
    let sec = tvRand([120, 180]);
    return { type: "nohit", goal: 1, sec: sec, text: `${tvMissionTimeLabel(sec)} 동안 한 대도 안 맞기`, rewardMult: 0.8 };
  });
  add(night && over && !under ? 3 : 0, () => {
    return { type: "sleep", goal: 1, sec: 120, text: "2분 안에 침대에서 자기", rewardMult: 0.5 };
  });

  // 방금 한 종류는 덜 나오게 (같은 미션 연속 X)
  let last = tvMem(player).lastMissionType;
  let total = 0;
  defs.forEach((d) => (total += d.w));
  for (let tries = 0; tries < 4; tries++) {
    let r = Math.random() * total;
    let pick = defs[defs.length - 1];
    for (let i = 0; i < defs.length; i++) {
      r -= defs[i].w;
      if (r <= 0) {
        pick = defs[i];
        break;
      }
    }
    let m = pick.fn();
    if (m.type != last || tries == 3) return m;
  }
  return null;
}

// 시청자가 미션을 거는 한마디
function tvMissionSay(m) {
  let lines = TV_MISSION_SAY[m.type];
  if (!lines) return `미션: ${m.text}! 성공하면 ${tvFmt(m.reward)}`;
  let msg = tvFill(tvRand(lines), { t: tvMissionTimeLabel(m.sec), n: m.n || m.goal, r: tvFmt(m.reward), what: m.what || "", x: m.tx, z: m.tz, y: m.y });
  if (msg.indexOf(tvFmt(m.reward)) < 0) msg += ` (성공하면 ${tvFmt(m.reward)})`;
  return msg;
}

// 1초마다: 위치·잠·이동 거리로 끝나는 미션
function tvMissionTickExtra(player, m) {
  let y = Number(player.y) || 0;
  if (m.type == "high" && y >= m.ty) return "ok";
  if (m.type == "deep" && y <= m.ty) return "ok";
  if (m.type == "sleep" && player.isSleeping()) return "ok";
  if (m.type == "travel") {
    let x = Number(player.x) || 0, z = Number(player.z) || 0;
    if (m.lx != null) {
      let d = Math.sqrt((x - m.lx) * (x - m.lx) + (z - m.lz) * (z - m.lz));
      if (d < 40) m.progress += d; // 순간이동은 안 셈
    }
    m.lx = x;
    m.lz = z;
    m.progress = Math.round(m.progress);
    if (m.progress >= m.goal) return "ok";
  }
  if (m.type == "nohit" && tvNow() >= m.ends) return "ok"; // 끝까지 안 맞으면 성공
  return null;
}

// ───────────── 진행 감지 ─────────────
BlockEvents.broken((e) => {
  let p = e.player;
  if (!p || p.isFake()) return;
  let m = tvMem(p).mission;
  if (!m) return;
  if (typeof tvWasPlaced == "function" && tvWasPlaced(p, e.block)) return; // 내가 놓은 블록 다시 부순 건 안 셈
  let id = String(e.block.id);
  if (m.type == "ore" && (id.indexOf("_ore") >= 0 || id == "minecraft:ancient_debris")) tvMissionProgress(p, "ore", 1);
  if (m.type == "log") {
    let log = false;
    try {
      log = e.block.hasTag("minecraft:logs");
    } catch (err) {
      log = false;
    }
    if (log && (typeof tvNaturalLog != "function" || tvNaturalLog(e.block))) tvMissionProgress(p, "log", 1);
  }
  if (m.type == "harvest") {
    // 다 자란 작물만 (씨 심고 바로 부수기 방지)
    let ripe = false;
    try {
      let bs = e.block.blockState;
      let b = bs.block;
      ripe = typeof b.isMaxAge === "function" ? !!b.isMaxAge(bs) : false;
    } catch (err) {
      ripe = false;
    }
    if (ripe) tvMissionProgress(p, "harvest", 1);
  }
});

BlockEvents.placed((e) => {
  let p = e.player;
  if (!p || p.isFake()) return;
  let m = tvMem(p).mission;
  if (!m || (m.type != "place" && m.type != "plant")) return;
  let crop = false;
  try {
    crop = e.block.hasTag("minecraft:crops");
  } catch (err) {
    crop = false;
  }
  let pid = String(e.block.id).split(":")[1] || "";
  if (!crop && /crop|seed/.test(pid)) crop = true;
  if (m.type == "plant" && crop) tvMissionProgress(p, "plant", 1);
  if (m.type == "place" && !crop) tvMissionProgress(p, "place", 1);
});

EntityEvents.death((e) => {
  let ent = e.entity;
  if (!ent || ent.isPlayer()) return;
  let p = e.source ? e.source.player : null;
  if (!p || !p.isPlayer() || p.isFake()) return;
  let m = tvMem(p).mission;
  if (m && m.type == "kill_mob" && String(ent.type) == m.mob) tvMissionProgress(p, "kill_mob", 1);
});

if (EntityEvents.hurt) {
  EntityEvents.hurt((e) => {
    let p = e.entity;
    if (!p || !p.isPlayer() || (p.isFake && p.isFake())) return;
    let m = tvMem(p).mission;
    if (m && m.type == "nohit") tvMissionEnd(p, false);
  });
}
