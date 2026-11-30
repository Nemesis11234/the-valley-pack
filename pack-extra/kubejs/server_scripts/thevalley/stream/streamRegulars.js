// priority: 8
// The Valley 방송: 단골 시청자와 방송 기억
// - 스트리머마다 단골 시청자가 있음 (처음엔 6명, 큰 후원을 한 시청자가 새 단골이 되기도 함)
// - 방송을 켜면 단골이 출석 인사, 채팅·후원도 단골이 자주 함
// - 큰 장면(보스 처치, 고강화, 파괴, 큰 후원 등)을 기억해 두고 나중에 단골이 "어제 ~한 거" 하고 꺼냄
// - 가장 많이 후원한 단골은 "큰손"
// 주의: 이 Rhino는 블록({ }) 안의 const를 오류로 처리함. 블록 안에서는 let만.

const TV_REG = {
  startCount: 6, // 처음 단골 수
  maxCount: 10, // 최대 단골 수
  chatShare: 0.35, // 시청자 채팅 중 단골이 치는 비율
  donateShare: 0.5, // 후원 중 단골이 하는 비율
  bigDonorShare: 0.35, // 5천원 이상 후원 중 큰손(후원 상위 5명 단골, 지갑이 되는 사람)이 하는 비율
  newRegularMin: 5000, // 단골 아닌 시청자가 이 이상 후원하면 단골이 됨
  greetCount: [2, 4], // 방송 켤 때 인사하는 단골 수
  memoryMax: 15, // 기억해 두는 장면 수
  memoryChatChance: 0.08, // 평소 잡담 중 기억 꺼내는 비율
  memoryChatGapSec: 600, // 기억 꺼내기 최소 간격 (10분)
  memoryMinAgeMin: 20, // 이 시간(분)이 지난 장면만 꺼냄 (방금 일은 다른 채팅이 반응함)
};

global.TV_REG_TEMPLATES = {
  greet: ["출첵", "오늘도 왔어요", "{p}님 하이", "출석 ㅋㅋ", "기다렸다", "왔다 ㅎㅇ", "오늘 뭐 해요?", "{v}번째 출석 ㅋㅋ", "알림 보고 바로 옴", "자리 맡았다"],
  greet_big: ["큰손 {d}님 왔다 ㄷㄷ", "{d}님 오셨다 ㅋㅋ 지갑 준비", "큰손 입장", "{d}님 ㅎㅇ요"],
  memory: [
    "{ago} {mem} 진짜 레전드였음",
    "{ago} {mem} 다시보기로 봤어요 ㅋㅋ",
    "{mem} 또 해줘요",
    "아직도 {ago} {mem} 생각남 ㅋㅋ",
    "{ago} {mem} 클립 떴던데",
    "{ago} {mem} 실시간으로 봤음 ㅋㅋ",
    "{mem} 그거 진짜였냐",
  ],
  donate_regular: ["오늘도 응원해요", "단골 후원 ㅋㅋ", "오늘도 왔으니 후원", "출석 후원", "맨날 보는 중"],
  new_regular: ["앞으로 자주 올게요", "팬 됐어요", "팔로우 박고 감", "오늘부터 1일"],
};

function tvRegGet(player) {
  let pd = tvData(player);
  let regs = null;
  try {
    regs = JSON.parse(String(pd.tvRegulars || ""));
  } catch (err) {
    regs = null;
  }
  if (!regs || typeof regs != "object") {
    regs = {};
    let pool = global.TV_VIEWERS.slice();
    for (let i = 0; i < TV_REG.startCount && pool.length; i++) {
      let v = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
      regs[v.name] = { v: 0, d: 0 };
    }
    pd.tvRegulars = JSON.stringify(regs);
  }
  return regs;
}

function tvRegSave(player, regs) {
  tvData(player).tvRegulars = JSON.stringify(regs);
}

function tvRegViewer(name) {
  return typeof tvViewerByName === "function" ? tvViewerByName(name) : { name: name, color: "#CCCCCC" };
}

// 큰손: 단골 중 후원 많이 한 순서 (후원한 적 있는 사람만)
function tvRegBigDonors(player, n) {
  let regs = tvRegGet(player);
  return Object.keys(regs)
    .filter((k) => regs[k].d > 0)
    .sort((a, b) => regs[b].d - regs[a].d)
    .slice(0, n || 2);
}

// 채팅할 시청자 뽑기 (단골 우선)
function tvPickViewer(player) {
  // 밴한 시청자는 다시 안 나옴 (streamBan.js)
  for (let i = 0; i < 8; i++) {
    let v = tvPickViewerRaw(player);
    if (typeof tvIsBanned != "function" || !tvIsBanned(player, v.name)) return v;
  }
  return tvPickViewerRaw(player);
}

function tvPickViewerRaw(player) {
  // 단골 비율은 방송이 커질수록 줄어듦 (사람이 많아지면 단골 채팅이 묻힘)
  let t = typeof tvCrowdTier === "function" ? tvCrowdTier(player) : 0;
  if (Math.random() < TV_REG.chatShare * [1, 0.7, 0.45, 0.3][t]) {
    let names = Object.keys(tvRegGet(player));
    if (names.length) return tvRegViewer(tvRand(names));
  }
  return typeof tvPresentViewer === "function" ? tvPresentViewer(player) : tvRand(global.TV_VIEWERS);
}

// 후원할 시청자 뽑기
// 시청자마다 지갑 크기가 다름 (2026-12-01: "새벽세시만 7천 원 넘게 후원함" → 큰 후원이 1·2위 단골에게 몰리던 문제)
//  - 같은 시청자라도 방송(스트리머)마다 후원 성향이 다름 → 플레이어마다 큰손이 다른 사람
//    (이름 두 개로 정한 고정 난수라 서버를 껐다 켜도 같은 사람이 계속 그 방송의 큰손)
//  - 다른 플레이어 방송의 큰손(상위 5명)은 이 방송에선 큰 후원(3천 원 이상)을 안 함
//  - 큰 후원은 같은 사람이 30분 안에 또 하지 않음
function tvPairRand(a, b, salt) {
  let w = String(a) + "|" + String(b) + "|" + (salt || "");
  let abc = "abcdefghijklmnopqrstuvwxyz0123456789_|가나다라마바사아자차카타파하";
  let h = 7;
  for (let i = 0; i < w.length; i++) h = (h * 131 + abc.indexOf(w.substring(i, i + 1).toLowerCase()) + 3 + i) % 1000003;
  return (h % 10007) / 10007;
}
function tvDonorFor(player, v) {
  // 대부분 낮고 몇 명만 높게 (난수 두 개 곱)
  return tvPairRand(tvName(player), v.name, "a") * tvPairRand(tvName(player), v.name, "b");
}
function tvWalletMax(player, v) {
  let d = Math.max(0, Math.min(1, tvDonorFor(player, v)));
  return Math.round(1000 + Math.pow(d, 1.3) * 9000); // 0.05 → 약 1,200원, 0.3 → 약 2,900원, 0.7 → 약 6,800원, 1 → 1만 원
}
// 지금 방송 중인 다른 플레이어들의 큰손 이름
function tvOtherBigDonors(player) {
  let out = {};
  try {
    player.server.players.forEach((o) => {
      if (o.isFake() || String(o.username) == String(player.username) || !tvIsOn(o)) return;
      tvRegBigDonors(o, 5).forEach((n) => (out[n] = 1));
    });
  } catch (err) {
    // 무시
  }
  return out;
}

function tvPickDonor(player, amount) {
  let mem = tvMem(player);
  let now = tvNow();
  let others = amount >= 3000 ? tvOtherBigDonors(player) : {};
  let banned = (n) => typeof tvIsBanned == "function" && tvIsBanned(player, n);
  let recentBig = (n) => amount >= 3000 && mem.bigDonors && mem.bigDonors[n] && now - mem.bigDonors[n] < 1800000;
  let fits = (v) => v && !banned(v.name) && !recentBig(v.name) && !others[v.name] && tvWalletMax(player, v) >= amount;
  let pick = null;
  if (amount >= 5000 && Math.random() < TV_REG.bigDonorShare) {
    let big = tvRegBigDonors(player, 5).map((n) => tvRegViewer(n)).filter(fits);
    if (big.length) pick = tvRand(big);
  }
  if (!pick) {
    let regs = Object.keys(tvRegGet(player)).map((n) => tvRegViewer(n)).filter(fits);
    if (regs.length && Math.random() < TV_REG.donateShare) pick = tvRand(regs);
  }
  // 이 방송에서 후원 성향이 높은 시청자일수록 후원을 잘 함
  for (let i = 0; i < 20 && !pick; i++) {
    let v = tvPickViewer(player);
    if (fits(v) && Math.random() < 0.15 + tvDonorFor(player, v) * 1.5) pick = v;
  }
  // 그래도 없으면 명단에서 이 금액을 낼 수 있는 사람
  if (!pick) {
    let roster = global.TV_ROSTER || [];
    let start = Math.floor(Math.random() * Math.max(1, roster.length));
    for (let i = 0; i < roster.length && !pick; i++) {
      let v = roster[(start + i) % roster.length];
      if (fits(v)) pick = v;
    }
  }
  if (!pick) pick = tvPickViewer(player);
  if (amount >= 3000) {
    let bd = mem.bigDonors || (mem.bigDonors = {});
    bd[pick.name] = now;
  }
  return pick;
}

// ───────────── 외화 유출 ─────────────
// 내 방송 단골이 다른 플레이어 방송에서 후원하면 내 채팅에 "다른 방(OO)에 「닉」 외화 유출" (가끔)
const TV_LEAK = {
  stealChance: 0.08, // 다른 사람이 방송 중일 때, 후원(3천 원 미만) 중 그 사람 단골이 와서 하는 비율
  noticeChance: 0.5, // 단골이 다른 방에서 후원했을 때 내 채팅에 알림이 뜰 확률
  gapMs: 1500000, // 한 방송에 알림은 25분에 한 번
  minAmount: 500, // 이보다 작은 후원은 알림 안 함
  lines: ["외화 유출 ㄷㄷ", "배신이다 ㅋㅋㅋ", "@{x} 여기도 좀 쏴줘요", "방장 서운하겠다 ㅋㅋ", "외화 유출 막아라", "{x}님 거기서 뭐 함 ㅋㅋ", "양다리 ㄷㄷ", "우리 방엔 언제 쏨 ㅋㅋ", "ㅋㅋㅋ 외화 유출"],
};
// 이번 후원을 다른 방송의 단골이 하게 할지 (하면 그 시청자, 아니면 null)
function tvLeakStealDonor(player, amount) {
  if (amount >= 3000 || Math.random() >= TV_LEAK.stealChance) return null;
  let cands = [];
  try {
    player.server.players.forEach((o) => {
      if (o.isFake() || String(o.username) == String(player.username) || !tvIsOn(o)) return;
      Object.keys(tvRegGet(o)).forEach((n) => {
        if (!tvRegGet(player)[n] && !(typeof tvIsBanned == "function" && tvIsBanned(player, n))) cands.push(n);
      });
    });
  } catch (err) {
    return null;
  }
  return cands.length ? tvRegViewer(tvRand(cands)) : null;
}
// 후원이 끝난 뒤: 그 시청자가 단골인 다른 방송에 알림
function tvLeakNotify(player, viewerName, amount) {
  try {
    player.server.players.forEach((o) => {
      if (o.isFake() || String(o.username) == String(player.username) || !tvIsOn(o)) return;
      if (amount < TV_LEAK.minAmount || !tvRegGet(o)[viewerName]) return;
      let om = tvMem(o);
      if (tvNow() - (om.leakAt || 0) < TV_LEAK.gapMs || Math.random() >= TV_LEAK.noticeChance) return;
      om.leakAt = tvNow();
      tvPushChat(o, "[알림]", "#FF8A65", `다른 방(${tvName(player)})에 「${viewerName}」 외화 유출 ${tvFmt(amount)}원`, true);
      for (let i = 0; i < 1 + Math.floor(Math.random() * 2); i++) {
        let w = tvPickViewer(o);
        if (w.name == viewerName) continue;
        om.queue.push({ at: tvNow() + 1500 + Math.random() * 3500, name: w.name, color: w.color, msg: tvFill(tvRand(TV_LEAK.lines), { x: viewerName }) });
      }
    });
  } catch (err) {
    // 무시
  }
}

// 후원 기록. 단골이면 누적, 아니면 큰 후원일 때 새 단골. 단골이면 true
function tvRegDonated(player, name, amount) {
  let regs = tvRegGet(player);
  if (regs[name]) {
    regs[name].d = (Number(regs[name].d) || 0) + amount;
    tvRegSave(player, regs);
    return true;
  }
  if (amount < TV_REG.newRegularMin) return false;
  let names = Object.keys(regs);
  if (names.length >= TV_REG.maxCount) {
    // 가장 덜 온 단골 한 명이 빠짐
    names.sort((a, b) => regs[a].v + regs[a].d / 1000 - (regs[b].v + regs[b].d / 1000));
    delete regs[names[0]];
  }
  regs[name] = { v: 1, d: amount };
  tvRegSave(player, regs);
  let mem = tvMem(player);
  let v = tvRegViewer(name);
  mem.queue.push({ at: tvNow() + 2500, name: v.name, color: v.color, msg: tvRand(global.TV_REG_TEMPLATES.new_regular) });
  return false;
}

// 방송 시작: 단골 출석 인사
function tvRegGreet(player) {
  if (!tvIsOn(player)) return;
  let regs = tvRegGet(player);
  let names = Object.keys(regs);
  if (!names.length) return;
  let mem = tvMem(player);
  let n = TV_REG.greetCount[0] + Math.floor(Math.random() * (TV_REG.greetCount[1] - TV_REG.greetCount[0] + 1));
  let big = tvRegBigDonors(player, 1)[0];
  let delay = 1500;
  let shuffled = names.slice().sort(() => Math.random() - 0.5).slice(0, n);
  if (big && shuffled.indexOf(big) < 0 && Math.random() < 0.5) shuffled.push(big);
  shuffled.forEach((name) => {
    regs[name].v = (Number(regs[name].v) || 0) + 1;
    let v = tvRegViewer(name);
    delay += 1200 + Math.random() * 3000;
    mem.queue.push({ at: tvNow() + delay, name: v.name, color: v.color, msg: tvFill(tvRand(global.TV_REG_TEMPLATES.greet), { p: tvName(player), v: regs[name].v }) });
    if (name == big) {
      let other = tvPickViewer(player);
      if (other.name != big) {
        delay += 900;
        mem.queue.push({ at: tvNow() + delay, name: other.name, color: other.color, msg: tvFill(tvRand(global.TV_REG_TEMPLATES.greet_big), { d: big }) });
      }
    }
  });
  tvRegSave(player, regs);
}

// ───────────── 방송 기억 ─────────────
// text는 "~한 거" 꼴 (예: "+12 강화 성공한 거")

function tvRemember(player, text) {
  let pd = tvData(player);
  let list = [];
  try {
    list = JSON.parse(String(pd.tvMemories || "[]"));
  } catch (err) {
    list = [];
  }
  if (!Array.isArray(list)) list = [];
  list = list.filter((m) => m.t != text);
  list.push({ t: String(text), at: Date.now() });
  if (list.length > TV_REG.memoryMax) list = list.slice(-TV_REG.memoryMax);
  pd.tvMemories = JSON.stringify(list);
}

function tvMemories(player) {
  try {
    let list = JSON.parse(String(tvData(player).tvMemories || "[]"));
    return Array.isArray(list) ? list : [];
  } catch (err) {
    return [];
  }
}

function tvAgo(at) {
  let min = (Date.now() - Number(at)) / 60000;
  if (min < 120) return "아까";
  if (min < 60 * 30) return "어제";
  if (min < 60 * 24 * 7) return "며칠 전에";
  return "예전에";
}

// 단골이 예전 장면을 꺼냄. 꺼낼 게 없으면 false
function tvRegMemoryChat(player) {
  let mem = tvMem(player);
  let now = Date.now();
  if (mem.lastMemoryChat && now - mem.lastMemoryChat < TV_REG.memoryChatGapSec * 1000) return false;
  mem.usedMemories = mem.usedMemories || {};
  // 오래된 장면 중 이번 접속에서 아직 안 꺼낸 것
  let old = tvMemories(player).filter((m) => now - Number(m.at) > TV_REG.memoryMinAgeMin * 60000 && !mem.usedMemories[m.t]);
  let names = Object.keys(tvRegGet(player));
  if (!old.length || !names.length) return false;
  let m = tvRand(old);
  // 장면 속 주인공(예: 선물한 사람)이 자기 얘기를 남 얘기처럼 하지 않게
  let speakers = names.filter((n) => m.t.indexOf(n + "님") < 0);
  if (!speakers.length) return false;
  mem.usedMemories[m.t] = 1;
  mem.lastMemoryChat = now;
  let v = tvRegViewer(tvRand(speakers));
  let msg = tvFill(tvRand(global.TV_REG_TEMPLATES.memory), { ago: tvAgo(m.at), mem: m.t }).replace(/^\s+/, "");
  mem.queue.push({ at: tvNow() + Math.random() * 2000, name: v.name, color: v.color, msg: msg.slice(0, 40) });
  return true;
}

// AI에게 넘길 단골·기억 요약
function tvRegAiContext(player) {
  let regs = tvRegGet(player);
  let names = Object.keys(regs);
  let big = tvRegBigDonors(player, 2);
  let lines = [];
  if (names.length) lines.push(`단골 시청자: ${names.join(", ")}${big.length ? ` (큰손: ${big.join(", ")})` : ""}`);
  let mems = tvMemories(player).slice(-5);
  if (mems.length) lines.push(`지난 방송 명장면: ${mems.map((m) => `${tvAgo(m.at)} ${m.t}`).join(" / ")}`);
  return lines.join("\n");
}

// ───────────── 시청자 선물 ─────────────
// 가끔 단골이 작은 선물을 택배로 보내 줌 (가방이 꽉 차면 발밑에 떨어짐). 큰손은 가끔 귀한 걸 보냄

const TV_GIFT = {
  chancePerMin: 0.03, // 1분마다 선물이 올 확률 (평균 30분에 한 번쯤)
  minGapSec: 900, // 선물 사이 최소 간격
  rareChance: 0.15, // 큰손이 있을 때 귀한 선물 확률
  small: [
    { id: "minecraft:bread", n: [3, 6], name: "빵" },
    { id: "minecraft:cooked_beef", n: [2, 4], name: "스테이크" },
    { id: "minecraft:baked_potato", n: [3, 6], name: "구운 감자" },
    { id: "minecraft:golden_carrot", n: [2, 3], name: "황금 당근" },
    { id: "minecraft:torch", n: [16, 32], name: "횃불" },
    { id: "minecraft:honey_bottle", n: [1, 3], name: "꿀병" },
    { id: "minecraft:cookie", n: [6, 12], name: "쿠키" },
    { id: "minecraft:pumpkin_pie", n: [1, 3], name: "호박 파이" },
    { id: "minecraft:bone_meal", n: [8, 16], name: "뼛가루" },
    { id: "thevalley:enhance_stone_low", n: [1, 1], name: "하급 강화석" },
  ],
  rare: [
    { id: "thevalley:enhance_stone_low", n: [2, 3], name: "하급 강화석" },
    { id: "thevalley:enhance_stone_mid", n: [1, 1], name: "중급 강화석" },
    { id: "minecraft:golden_apple", n: [1, 1], name: "황금 사과" },
    { id: "minecraft:diamond", n: [1, 2], name: "다이아몬드" },
  ],
};

global.TV_REG_TEMPLATES.gift = ["밥은 먹고 해요", "이거 쓰세요", "택배 왔어요", "응원 선물", "필요할 것 같아서", "맨날 보는 보답", "아껴 쓰세요 ㅋㅋ", "선물 받아요"];
global.TV_REG_TEMPLATES.gift_rare = ["큰맘 먹고 보냄", "이걸로 강화 가즈아", "통 크게 쏜다", "아끼지 말고 써요"];
global.TV_REG_TEMPLATES.gift_react = ["선물 ㄷㄷ", "{d}님 착하다", "나도 보내고 싶다", "택배 왔다 ㅋㅋ", "역시 단골"];

function tvGiftTick(player) {
  let mem = tvMem(player);
  let now = tvNow();
  if (mem.forceGift) {
    mem.forceGift = false; // 스트리머가 졸라서 먹힌 선물
  } else {
    if (mem.lastGift && now - mem.lastGift < TV_GIFT.minGapSec * 1000) return;
    if (Math.random() >= TV_GIFT.chancePerMin / 60) return;
  }
  let names = Object.keys(tvRegGet(player));
  if (!names.length) return;
  mem.lastGift = now;
  let big = tvRegBigDonors(player, 2);
  let rare = big.length && Math.random() < TV_GIFT.rareChance;
  let g = tvRand(rare ? TV_GIFT.rare : TV_GIFT.small);
  let n = g.n[0] + Math.floor(Math.random() * (g.n[1] - g.n[0] + 1));
  let from = tvRegViewer(rare ? tvRand(big) : tvRand(names));
  try {
    player.give(Item.of(g.id, n));
  } catch (err) {
    console.error("[TheValley] gift error: " + err);
    return;
  }
  let msg = tvRand(rare ? global.TV_REG_TEMPLATES.gift_rare : global.TV_REG_TEMPLATES.gift);
  tvPushChat(player, "[선물] " + from.name, from.color, `${g.name} ${n}개 보냄 · ${msg}`, true);
  player.server.runCommandSilent(`execute as ${tvName(player)} at @s run playsound minecraft:entity.item.pickup player @s ~ ~ ~ 0.8 0.8`);
  player.server.runCommandSilent(
    `title ${tvName(player)} actionbar ${tvJson({ text: `${from.name}님이 ${g.name} ${n}개를 보냈어요!`, color: "#FFB3E6" })}`
  );
  let other = tvPickViewer(player);
  if (other.name != from.name) mem.queue.push({ at: now + 2000, name: other.name, color: other.color, msg: tvFill(tvRand(global.TV_REG_TEMPLATES.gift_react), { d: from.name }) });
  if (rare) tvRemember(player, `${from.name}님이 ${g.name} 선물한 거`);
}
