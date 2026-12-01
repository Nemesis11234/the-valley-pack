// priority: 6
// The Valley 방송: 공동 통장 쓰는 사람들 얘기로 시청자가 장난침 (2026-12-01, 같은 날 "팀 말고 통장 공유하는 사람들로" 변경)
//  - 같은 은행 계좌를 쓰는 사람 = ID 카드를 끼고 있어서 계좌가 같은 사람 (Numismatics Utils의 getPersonalOrCurioAccount)
//  - 공동 통장 돈이 크게 줄면, 방금 상점·블록·주민을 만진 사람을 범인으로 지목
//      "첩보) ○○님 공동 통장에서 3,500원 썼대요 ㅋㅋ" / 방장이 썼으면 "방장 공금 3,500원 씀 ㅋㅋ"
//      누가 썼는지 모르면 "공동 통장에서 3,500원 사라짐 범인 찾습니다 ㅋㅋ"
//  - 크게 늘면 "공동 통장 불어남 ㄷㄷ"
//  - 가끔 근거 없는 소문: "○○님이 공동 통장 다 쓰려고 한다는 첩보!" (장난, 드물게)
//  - 같은 통장 쓰는 사람이 접속해 있을 때만, 한 방송에 25분에 한 번 이하
// 주의: 이 Rhino는 블록({ }) 안의 const를 오류로 처리함. let만.

const TV_TEAM = {
  gapMs: 1500000, // 통장 얘기는 25분에 한 번 이하
  spendMin: 1000, // 이만큼 이상 줄면 "돈 썼다"
  spendRatio: 0.1, // 그리고 통장의 10% 이상 (단 spendAlways 이상이면 무조건)
  spendAlways: 5000,
  earnMin: 3000, // 이만큼 이상 늘면 "불어남"
  touchMs: 30000, // 돈 줄기 전 30초 안에 뭔가 만진 사람을 범인으로
  rumorChancePerMin: 0.02, // 소문 (근거 없는 장난)
  lines: {
    spend: ["첩보) {m}님 공동 통장에서 {amt}원 썼대요 ㅋㅋ", "속보) {m}님 공금 {amt}원 사용 ㅋㅋ", "{m}님 공동 통장 {amt}원 질렀다는 제보 들어옴 ㅋㅋ", "{m}님 {amt}원 어디다 썼는지 해명하세요 ㅋㅋ", "공동 통장 털이범 {m}님 ㅋㅋ {amt}원"],
    self: ["방장 공금 {amt}원 씀 ㅋㅋ", "방장 공동 통장 {amt}원 횡령 ㅋㅋ", "{amt}원 공금으로 쓴 거 다른 사람들 알아요? ㅋㅋ", "방장 지금 같이 쓰는 돈 쓴 거 아님? ㅋㅋ"],
    unknown: ["공동 통장에서 {amt}원 사라짐 ㄷㄷ 범인 찾습니다", "첩보) 누가 공동 통장 {amt}원 뺐대요 ㅋㅋ", "통장 {amt}원 빠졌는데 범인 누구임 ㅋㅋ"],
    earn: ["공동 통장 불어남 ㄷㄷ", "공동 통장 {amt}원 들어옴 ㅋㅋ", "통장 부자 됐다 ㅋㅋ", "{m}님이랑 같이 부자 됨 ㅋㅋ"],
    rumor: ["{m}님이 공동 통장 다 쓰려고 한다는 첩보!", "속보) {m}님 공동 통장 털 계획 중이라고 함 ㅋㅋ", "{m}님이 공금으로 비싼 거 산다는 소문 있음", "{m}님 오늘 공동 통장 열 각이라는 제보 들어옴 ㅋㅋ", "통장 같이 쓰는 {m}님 수상함 ㅋㅋ 돈 냄새 맡음", "{m}님 몰래 비상금 빼돌린다는 첩보 ㅋㅋ"],
    earnReact: ["부럽다 ㅋㅋ", "밥 사라 ㅋㅋ", "ㄷㄷ", "공동 통장 최고", "다 같이 부자 ㅋㅋ"],
    react: ["ㅋㅋㅋ 믿을 수 없어", "{m}님 해명해 주세요 ㅋㅋ", "방장 통장 지켜", "공동 통장은 위험해 ㅋㅋ", "ㄹㅇ? ㅋㅋ", "첩보원 누구임 ㅋㅋ", "통장 분리 각 ㄷㄷ", "돈 앞에 우정 없다 ㅋㅋ"],
  },
};

let tvTeamTouch = {}; // uuid → 마지막으로 상점·블록·주민을 만진 시각

function tvTeamMarkTouch(p) {
  if (p && !p.isFake()) tvTeamTouch[String(p.uuid)] = Date.now();
}
BlockEvents.rightClicked((e) => tvTeamMarkTouch(e.player));
ItemEvents.entityInteracted((e) => tvTeamMarkTouch(e.player));

function tvTeamAccount(p) {
  try {
    return global.getPersonalOrCurioAccount(p.level, p) || null;
  } catch (err) {
    return null;
  }
}

// 계좌 구별용 값: 계좌 id, 없으면 같은 계좌 객체끼리 같은 문자열
function tvTeamAccKey(acc) {
  if (!acc) return null;
  try {
    if (acc.id != null) return String(acc.id);
  } catch (err) {}
  return String(acc);
}

// 나와 같은 계좌를 쓰는, 지금 접속 중인 다른 사람들
function tvTeammates(player) {
  let out = [];
  let key = tvTeamAccKey(tvTeamAccount(player));
  if (!key) return out;
  player.server.players.forEach((p) => {
    if (p.isFake() || String(p.uuid) == String(player.uuid)) return;
    if (tvTeamAccKey(tvTeamAccount(p)) == key) out.push(p);
  });
  return out;
}

function tvTeamSay(player, kind, vars) {
  let mem = tvMem(player);
  let now = tvNow();
  mem.teamAt = now;
  let v = tvPickViewer(player);
  mem.queue.push({ at: now + 500 + Math.random() * 3000, name: v.name, color: v.color, msg: tvFill(tvRand(TV_TEAM.lines[kind]), vars) });
  let n = Math.floor(Math.random() * 3);
  let pool = (kind == "earn" ? TV_TEAM.lines.earnReact : TV_TEAM.lines.react).slice().sort(() => Math.random() - 0.5);
  for (let i = 0; i < n && i < pool.length; i++) {
    let w = tvPickViewer(player);
    if (w.name == v.name) continue;
    mem.queue.push({ at: now + 4000 + Math.random() * 5000 + i * 800, name: w.name, color: w.color, msg: tvFill(pool[i], vars) });
  }
}

// 돈이 줄기 직전에 뭔가 만진 사람 (방장 포함). 여럿이면 가장 최근
function tvTeamCulprit(player, mates) {
  let best = null, bestAt = 0;
  let cutoff = Date.now() - TV_TEAM.touchMs - 60000; // 1분마다 확인하니 1분 + 30초
  [player].concat(mates).forEach((p) => {
    let at = tvTeamTouch[String(p.uuid)] || 0;
    if (at > cutoff && at > bestAt) {
      best = p;
      bestAt = at;
    }
  });
  return best;
}

// 1분마다
function tvTeamMinute(player) {
  let mem = tvMem(player);
  let mates = tvTeammates(player);
  let acc = tvTeamAccount(player);
  let b = NaN;
  try {
    b = acc ? Number(acc.getBalance()) : NaN;
  } catch (err) {
    b = NaN;
  }
  let prev = mem.teamBal;
  mem.teamBal = isNaN(b) ? null : b;
  if (!mates.length) return; // 혼자 쓰는 통장이면 아무 말 안 함
  let ready = tvNow() - (mem.teamAt || 0) >= TV_TEAM.gapMs;
  if (!ready) return;
  if (prev != null && !isNaN(b)) {
    let d = b - prev;
    if (-d >= Math.min(TV_TEAM.spendAlways, Math.max(TV_TEAM.spendMin, prev * TV_TEAM.spendRatio)) && Math.random() < 0.7) {
      let who = tvTeamCulprit(player, mates);
      if (!who) return tvTeamSay(player, "unknown", { amt: tvFmt(-d), m: tvName(tvRand(mates)) });
      if (String(who.uuid) == String(player.uuid)) return tvTeamSay(player, "self", { amt: tvFmt(-d), m: tvName(tvRand(mates)) });
      return tvTeamSay(player, "spend", { m: tvName(who), amt: tvFmt(-d) });
    }
    if (d >= TV_TEAM.earnMin && Math.random() < 0.5) return tvTeamSay(player, "earn", { m: tvName(tvRand(mates)), amt: tvFmt(d) });
  }
  if (Math.random() < TV_TEAM.rumorChancePerMin) tvTeamSay(player, "rumor", { m: tvName(tvRand(mates)) });
}

PlayerEvents.tick((e) => {
  let p = e.player;
  if (p.age % 1200 != 300 || p.isFake()) return;
  try {
    if (!tvIsOn(p)) return;
    if (typeof tvIsSpectator == "function" && tvIsSpectator(p)) return;
    tvTeamMinute(p);
  } catch (err) {
    console.error(`[TheValley] team error: ${err}`);
  }
});
