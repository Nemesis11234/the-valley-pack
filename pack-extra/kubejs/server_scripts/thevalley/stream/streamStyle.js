// priority: 6
// The Valley 방송: 플레이 성향 별명
//  - 플레이어마다 광질·농사·사냥·탐험·낚시 기록을 계속 쌓아서(서버를 껐다 켜도 유지) 가장 많이 한 걸로 별명을 붙임
//    예) 낚시를 많이 하면 "강태공", 광질을 많이 하면 "두더지" (섞은 별명은 칭호 같아서 안 씀)
//  - 별명이 생겨도 따로 알리지 않음. 시청자들이 어느샌가 그렇게 부르기 시작하는 식
//  - 자연스럽게 쓰기 (보일 때마다 부르면 어색하니까):
//      · 내 방송: 지금 하는 일이 별명과 맞을 때만, 20분에 한 번쯤 "역시 강태공 ㅋㅋ"
//      · 다른 사람 방송: 별명이 생기고 5~20분 지나야 "소문이 퍼져서" 쓰기 시작, 그 뒤에도 등장·합방 대사의 30%만, 같은 사람은 15분에 한 번
//  - AI에게도 별명을 넘김 (가끔만 쓰라고)
// 저장: player.persistentData.tvStyle (JSON: 기록 + 별명 + 별명 생긴 시각)
// 주의: 이 Rhino는 블록({ }) 안의 const를 오류로 처리함. let만.

const TV_STYLE = {
  minScore: 60, // 이 점수는 넘어야 별명이 생김
  switchRatio: 1.3, // 다른 성향이 지금 성향의 이 배수를 넘어야 별명이 바뀜
  recalcSec: 120, // 별명 다시 계산 주기
  spreadMinMin: 5, // 다른 시청자에게 퍼지는 데 걸리는 시간 (분, 최소~최대 랜덤)
  spreadMaxMin: 20,
  otherUseChance: 0.3, // 다른 사람 방송에서 이름 대신 별명을 부를 확률
  otherCooldownMin: 15, // 다른 사람 방송에서 같은 사람 별명은 이 시간에 한 번
  ownCooldownMin: 30, // 내 방송에서 별명 부르기 간격
  ownChance: 0.25, // 별명과 맞는 일을 할 때 평소 잡담 중 별명 대사를 할 확률
};

// 단계 점수는 며칠에 걸쳐 바뀌도록 넉넉히 (별명이 하루에도 몇 번씩 바뀌면 어색함)
// 성향별 별명: 시청자들이 붙일 법한 인터넷 말투. 단계마다 후보 2개 중 사람마다 하나로 고정(이름으로 정함)
const TV_STYLE_DEF = {
  // 다른 방송에선 "별명님"으로 불리고 뒤에 은/이/이랑이 붙으니 짧은 명사만. 문장형·칭호형(…한 자, …의 아들)은 안 씀
  mine: { label: "광부", act: "또 땅 파네", titles: [[60, ["광질러", "광질 뉴비"]], [400, ["두더지", "광질 중독"]], [2000, ["광산 노예", "곡괭이봇"]], [6000, ["지하 주민", "광산 고인물"]]] },
  farm: { label: "농부", act: "또 밭일", titles: [[60, ["귀농러", "텃밭러"]], [400, ["밭갈이봇", "농사 중독"]], [2000, ["순무 재벌", "농사 고인물"]], [6000, ["농사 폐인", "농사왕"]]] },
  hunt: { label: "사냥꾼", act: "또 칼질", titles: [[60, ["칼질러", "싸움꾼"]], [400, ["몹 사냥꾼", "학살자"]], [2000, ["전투광", "사냥 중독"]], [6000, ["전투 민족", "사냥 고인물"]]] },
  explore: { label: "탐험가", act: "또 어디 감", titles: [[60, ["마실러", "산책러"]], [400, ["역마살", "가출러"]], [2000, ["유목민", "방랑자"]], [6000, ["인간 내비", "탐험 고인물"]]] },
  fish: { label: "낚시꾼", act: "또 낚시", titles: [[60, ["물멍러", "낚시러"]], [400, ["강태공", "낚시 중독"]], [2000, ["낚시 폐인", "어부"]], [6000, ["인간 어선", "낚시왕"]]] },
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
  // 받침 따라 조사가 바뀌는 자리({N}이네 등)는 피함
  own: ["역시 {N} ㅋㅋ", "{N} 또 시작이네 ㅋㅋ", "{N}답다 ㅋㅋ", "{N} 본업 시작 ㅋㅋ", "{A} ㅋㅋ {N} 출근했네", "{A} ㅋㅋㅋ", "{A} ㅋㅋ 역시"],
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
  let top = keys[0];
  // 비슷하게 하는 성향 두 개 사이에서 별명이 왔다갔다 하지 않게: 지금 성향을 확실히(1.3배) 넘어야 바꿈
  if (st.style && TV_STYLE_DEF[st.style] && top != st.style && (st[top] || 0) < (st[st.style] || 0) * TV_STYLE.switchRatio) top = st.style;
  let nick = "", style = "";
  if ((st[top] || 0) >= TV_STYLE.minScore) {
    style = top;
    nick = tvStyleTitle(top, st[top], p.username);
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
  if (changed) {
    // 별명이 생겼다고 채팅으로 알리지 않음 (2026-11-30 요청). 바로 "역시 OO" 하지 않게 쿨타임만 시작
    mem.styleOwnAt = tvNow();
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
  mem.queue.push({ at: tvNow() + Math.random() * 2000, name: v.name, color: v.color, msg: tvFill(tvRand(global.TV_STYLE_LINES.own), { N: st.nick, A: TV_STYLE_DEF[st.style].act }) });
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
  if (typeof tvWasPlaced == "function" && tvWasPlaced(p, e.block)) return; // 내가 놓은 블록 철거는 안 셈
  let crop = false;
  try {
    crop = e.block.hasTag("minecraft:crops");
  } catch (err) {
    crop = false;
  }
  if (id.indexOf("_ore") >= 0 || id == "minecraft:ancient_debris") tvStyleAdd(p, "mine", 1);
  else if (/stone|deepslate|cobble|tuff|andesite|diorite|granite/.test(id)) tvStyleAdd(p, "mine", 0.05);
  else if (crop && (typeof tvRipeCrop != "function" || tvRipeCrop(e.block))) tvStyleAdd(p, "farm", 0.5);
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
