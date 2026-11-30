// priority: 6
// The Valley 방송: 플레이 성향 별명
//  - 플레이어마다 광질·농사·사냥·탐험·낚시 기록을 계속 쌓아서(서버를 껐다 켜도 유지) 가장 많이 한 걸로 별명을 붙임
//    예) 낚시만 하면 "강태공", 광질만 하면 "두더지", 둘 다 많이 하면 "곡괭이 든 강태공"
//  - 별명이 새로 생기거나 바뀌면 그 사람 방송 시청자들이 한 번 "이제부터 별명 OO임 ㅋㅋ" 하고 붙여줌
//  - 자연스럽게 쓰기 (보일 때마다 부르면 어색하니까):
//      · 내 방송: 지금 하는 일이 별명과 맞을 때만, 20분에 한 번쯤 "역시 강태공 ㅋㅋ"
//      · 다른 사람 방송: 별명이 생기고 5~20분 지나야 "소문이 퍼져서" 쓰기 시작, 그 뒤에도 등장·합방 대사의 30%만, 같은 사람은 15분에 한 번
//  - AI에게도 별명을 넘김 (가끔만 쓰라고)
// 저장: player.persistentData.tvStyle (JSON: 기록 + 별명 + 별명 생긴 시각)
// 주의: 이 Rhino는 블록({ }) 안의 const를 오류로 처리함. let만.

const TV_STYLE = {
  minScore: 40, // 이 점수는 넘어야 별명이 생김
  comboRatio: 0.7, // 2등이 1등의 이 비율 이상이면 두 성향을 섞은 별명
  recalcSec: 120, // 별명 다시 계산 주기
  spreadMinMin: 5, // 다른 시청자에게 퍼지는 데 걸리는 시간 (분, 최소~최대 랜덤)
  spreadMaxMin: 20,
  otherUseChance: 0.3, // 다른 사람 방송에서 이름 대신 별명을 부를 확률
  otherCooldownMin: 15, // 다른 사람 방송에서 같은 사람 별명은 이 시간에 한 번
  ownCooldownMin: 20, // 내 방송에서 별명 부르기 간격
  ownChance: 0.25, // 별명과 맞는 일을 할 때 평소 잡담 중 별명 대사를 할 확률
};

// 성향별 별명: 시청자들이 붙일 법한 인터넷 말투. 단계마다 후보 2개 중 사람마다 하나로 고정(이름으로 정함)
const TV_STYLE_DEF = {
  mine: { label: "광부", titles: [[40, ["광질러", "곡괭이 든 사람"]], [150, ["두더지", "광질 중독"]], [500, ["광산 노예", "곡괭이봇"]], [1500, ["지하 주민", "햇빛 알레르기"]]], combo: "곡괭이 든" },
  farm: { label: "농부", titles: [[40, ["귀농러", "텃밭러"]], [150, ["밭갈이봇", "농사 중독"]], [500, ["순무 재벌", "농사 고인물"]], [1500, ["농사 폐인", "귀농 끝판왕"]]], combo: "농사짓는" },
  hunt: { label: "사냥꾼", titles: [[40, ["칼질러", "싸움꾼"]], [150, ["학살자", "몹 사냥꾼"]], [500, ["전투광", "피에 굶주린 자"]], [1500, ["전투 민족", "몹 멸종시키는 사람"]]], combo: "칼 든" },
  explore: { label: "탐험가", titles: [[40, ["마실러", "산책러"]], [150, ["역마살", "가출러"]], [500, ["유목민", "집 없는 사람"]], [1500, ["인간 내비", "길치 방랑자"]]], combo: "떠도는" },
  fish: { label: "낚시꾼", titles: [[40, ["물멍러", "낚시러"]], [150, ["강태공", "낚시 중독"]], [500, ["낚시 폐인", "물고기 학살자"]], [1500, ["인간 어선", "바다의 아들"]]], combo: "낚싯대 든" },
};

// 별명과 맞는 지금 상황 (streamSituation의 상황 키)
const TV_STYLE_SIT = {
  mine: ["mining", "underground", "skull"],
  farm: ["harvest", "planting"],
  hunt: ["mob", "creeper"],
  explore: [], // 탐험은 바이옴 상황(biome_*)일 때
  fish: ["fishing"],
};

global.TV_STYLE_LINES = {
  coined: ["이제부터 방장 별명 {N}임 ㅋㅋ", "방장 {N} 다 됐네 ㅋㅋ", "{N} 인정", "요즘 {L}만 하네 ㅋㅋ 이제 {N}", "별명 정함 {N}"],
  own: ["역시 {N} ㅋㅋ", "{N} 폼 미쳤다", "오늘도 {N}이네", "{N}답다 ㅋㅋ", "{N} 또 시작이네 ㅋㅋ"],
};

function tvStyleGet(p) {
  try {
    let s = String(p.persistentData.getString("tvStyle") || "");
    if (s) return JSON.parse(s);
  } catch (err) {
    // 처음
  }
  return { mine: 0, farm: 0, hunt: 0, explore: 0, fish: 0, nick: "", style: "", nickAt: 0, spreadAt: 0 };
}

function tvStyleSave(p, st) {
  p.persistentData.putString("tvStyle", JSON.stringify(st));
}

function tvStyleAdd(p, key, amount) {
  if (!p || p.isFake()) return;
  let mem = tvMem(p);
  // 매번 저장하면 무거우니 메모리에 모았다가 별명 계산할 때 저장
  let acc = mem.styleAcc || (mem.styleAcc = {});
  acc[key] = (acc[key] || 0) + amount;
}

// 이름으로 후보 중 하나를 고정 (재계산할 때마다 별명이 바뀌지 않게)
function tvStyleTitle(key, score, who) {
  let t = TV_STYLE_DEF[key].titles;
  let h = 0;
  let w = String(who);
  // 이 Rhino는 charCodeAt가 Java Character를 돌려줘서 계산이 깨짐 → 글자표 위치로 해시
  let abc = "abcdefghijklmnopqrstuvwxyz0123456789_";
  for (let i = 0; i < w.length; i++) h = (h * 31 + abc.indexOf(w.substring(i, i + 1).toLowerCase()) + 2) % 1000003;
  let name = "";
  t.forEach((x) => {
    if (score >= x[0]) name = x[1][h % x[1].length];
  });
  return name;
}

// 기록 반영 + 별명 다시 계산. 새로 생기거나 바뀌면 그 사람 방송에서 한 번 반응
function tvStyleUpdate(p) {
  let mem = tvMem(p);
  let st = tvStyleGet(p);
  let acc = mem.styleAcc || {};
  Object.keys(acc).forEach((k) => (st[k] = (Number(st[k]) || 0) + acc[k]));
  mem.styleAcc = {};
  let keys = Object.keys(TV_STYLE_DEF).sort((a, b) => (st[b] || 0) - (st[a] || 0));
  let top = keys[0], second = keys[1];
  let nick = "", style = "";
  if ((st[top] || 0) >= TV_STYLE.minScore) {
    style = top;
    nick = tvStyleTitle(top, st[top], p.username);
    if ((st[second] || 0) >= TV_STYLE.minScore && st[second] >= st[top] * TV_STYLE.comboRatio) {
      nick = `${TV_STYLE_DEF[second].combo} ${nick}`; // 예: "곡괭이 든 강태공"
    }
  }
  let now = Date.now();
  let changed = nick && nick != st.nick;
  if (changed) {
    st.nick = nick;
    st.style = style;
    st.nickAt = now;
    st.spreadAt = now + (TV_STYLE.spreadMinMin + Math.random() * (TV_STYLE.spreadMaxMin - TV_STYLE.spreadMinMin)) * 60000;
  }
  tvStyleSave(p, st);
  if (changed && typeof tvIsOn == "function" && tvIsOn(p)) {
    let def = TV_STYLE_DEF[style];
    let line = tvFill(tvRand(global.TV_STYLE_LINES.coined), { N: nick, L: def.label == "광부" ? "광질" : def.label == "농부" ? "농사" : def.label == "사냥꾼" ? "사냥" : def.label == "탐험가" ? "탐험" : "낚시" });
    mem.styleOwnAt = tvNow(); // 별명 붙이자마자 "역시 OO" 하지 않게
    let v = tvPickViewer(p);
    mem.queue.push({ at: tvNow() + 1000, name: v.name, color: v.color, msg: line });
    let w = tvPickViewer(p);
    mem.queue.push({ at: tvNow() + 2500 + Math.random() * 2000, name: w.name, color: w.color, msg: tvRand(["ㅋㅋㅋ 찰떡", "ㅇㅈ", "별명 ㅋㅋㅋ", "ㄹㅇ 그거임", "인정 ㅋㅋ"]) });
    console.info(`[style] ${p.username} 별명: ${nick} (${JSON.stringify(st)})`);
  }
}

// 다른 사람 방송에서 이 사람을 부를 이름: 별명이 퍼졌고 확률·쿨타임이 맞으면 "별명님", 아니면 null
function tvStyleCallFor(viewerOwner, target) {
  let st = tvStyleGet(target);
  if (!st.nick || Date.now() < (st.spreadAt || 0)) return null;
  let mem = tvMem(viewerOwner);
  let used = mem.styleUsed || (mem.styleUsed = {});
  let key = String(target.username);
  if (used[key] && tvNow() - used[key] < TV_STYLE.otherCooldownMin * 60000) return null;
  if (Math.random() >= TV_STYLE.otherUseChance) return null;
  used[key] = tvNow();
  return st.nick + "님";
}

// 내 방송: 지금 하는 일이 별명과 맞을 때만 가끔 (stream.js 평소 잡담이 부름)
function tvStyleChat(player) {
  let st = tvStyleGet(player);
  if (!st.nick || !st.style) return false;
  let mem = tvMem(player);
  if (tvNow() - (mem.styleOwnAt || 0) < TV_STYLE.ownCooldownMin * 60000) return false;
  if (Math.random() >= TV_STYLE.ownChance) return false;
  let sits = typeof tvSituations == "function" ? tvSituations(player).map((s) => s.k) : [];
  let match = st.style == "explore" ? sits.some((k) => /^biome_/.test(k)) : (TV_STYLE_SIT[st.style] || []).some((k) => sits.indexOf(k) >= 0);
  if (!match) return false;
  mem.styleOwnAt = tvNow();
  let v = tvPickViewer(player);
  mem.queue.push({ at: tvNow() + Math.random() * 2000, name: v.name, color: v.color, msg: tvFill(tvRand(global.TV_STYLE_LINES.own), { N: st.nick }) });
  return true;
}

function tvStyleAiContext(player) {
  let st = tvStyleGet(player);
  return st.nick ? `방장 별명(시청자들이 붙인 것, 가끔만 부름): ${st.nick}` : "";
}

// ───────────── 기록 쌓기 (방송을 켰든 안 켰든) ─────────────
BlockEvents.broken((e) => {
  let p = e.player;
  if (!p || p.isFake()) return;
  let id = String(e.block.id);
  let crop = false;
  try {
    crop = e.block.hasTag("minecraft:crops");
  } catch (err) {
    crop = false;
  }
  if (id.indexOf("_ore") >= 0 || id == "minecraft:ancient_debris") tvStyleAdd(p, "mine", 1);
  else if (/stone|deepslate|cobble|tuff|andesite|diorite|granite/.test(id)) tvStyleAdd(p, "mine", 0.05);
  else if (crop) tvStyleAdd(p, "farm", 0.5);
});

EntityEvents.death((e) => {
  let ent = e.entity;
  if (ent.isPlayer()) return;
  let p = e.source ? e.source.player : null;
  if (!p || !p.isPlayer() || p.isFake()) return;
  let hostile = false;
  try {
    hostile = !!ent.isMonster();
  } catch (err) {
    hostile = false;
  }
  if (hostile) tvStyleAdd(p, "hunt", 1);
});

let tvStyleFishOrig = global.tvOnFished;
global.tvOnFished = (player, itemIds) => {
  try {
    if (player && !player.isFake()) tvStyleAdd(player, "fish", 2 * itemIds.length);
  } catch (err) {
    // 기록 실패해도 낚시 반응은 그대로
  }
  if (tvStyleFishOrig) tvStyleFishOrig(player, itemIds);
};

// 5초마다 이동 거리(탐험), 2분마다 별명 계산
PlayerEvents.tick((e) => {
  let p = e.player;
  if (p.age % 100 != 0 || p.isFake()) return;
  let mem = tvMem(p);
  let riding = false;
  try {
    riding = !!p.isPassenger();
  } catch (err) {
    riding = false;
  }
  if (mem.styleLast && !(typeof tvIsSpectator == "function" && tvIsSpectator(p)) && !riding) {
    let dx = p.x - mem.styleLast.x, dz = p.z - mem.styleLast.z;
    let d = Math.sqrt(dx * dx + dz * dz);
    if (d > 3 && d < 200) tvStyleAdd(p, "explore", d / 50); // 순간이동은 빼고, 50칸 = 1점
  }
  mem.styleLast = { x: p.x, z: p.z };
  if (!mem.styleCalcAt || tvNow() - mem.styleCalcAt > TV_STYLE.recalcSec * 1000) {
    mem.styleCalcAt = tvNow();
    try {
      tvStyleUpdate(p);
    } catch (err) {
      console.error("[style] " + err);
    }
  }
});
