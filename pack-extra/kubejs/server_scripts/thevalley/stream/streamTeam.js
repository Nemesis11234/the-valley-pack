// priority: 6
// The Valley 방송: 같은 FTB 파티(팀) 사람 얘기로 시청자가 장난침 (2026-12-01)
//  - 팀원이 실제로 돈을 크게 쓰면: "첩보) ○○님 방금 3,000원 썼대요 ㅋㅋ"
//  - 팀원이 크게 벌면: "○○님 출하 대박났다는 제보 ㅋㅋ"
//  - 가끔 근거 없는 소문: "○○님이 팀 돈 다 쓰려고 한다는 첩보!" (장난, 드물게)
//  - 팀원이 접속해 있을 때만, 한 방송에 25분에 한 번 이하
// 주의: 이 Rhino는 블록({ }) 안의 const를 오류로 처리함. let만.

const TV_TEAM = {
  gapMs: 1500000, // 팀 얘기는 25분에 한 번 이하
  spendMin: 1000, // 이만큼 이상 줄면 "돈 썼다"
  spendRatio: 0.2, // 또는 가진 돈의 20% 이상
  earnMin: 3000, // 이만큼 이상 늘면 "벌었다"
  rumorChancePerMin: 0.02, // 소문 (근거 없는 장난)
  lines: {
    spend: ["첩보) {m}님 방금 {amt}원 썼대요 ㅋㅋ", "속보) {m}님 지갑 열림 ㅋㅋ {amt}원", "{m}님 {amt}원 질렀다는 제보 들어옴 ㅋㅋ", "방장 {m}님 방금 돈 펑펑 씀 ㅋㅋ", "{m}님 {amt}원 어디다 썼는지 해명하세요 ㅋㅋ"],
    earn: ["{m}님 출하 대박났다는 제보 ㅋㅋ", "{m}님 방금 {amt}원 벌었대요 밥 사라고 해요", "속보) {m}님 부자 됨 ㅋㅋ", "{m}님한테 용돈 달라고 해요 ㅋㅋ"],
    rumor: ["{m}님이 팀 돈 다 쓰려고 한다는 첩보!", "속보) {m}님 공동 계좌 털 계획 중이라고 함 ㅋㅋ", "{m}님이 방장 몰래 비싼 거 산다는 소문 있음", "{m}님 오늘 지갑 열 각이라는 제보 들어옴 ㅋㅋ", "{m}님이 방장 작물 몰래 팔아먹을 거라는 첩보 ㅋㅋ", "팀원 {m}님 수상함 ㅋㅋ 돈 냄새 맡음"],
    react: ["ㅋㅋㅋ 믿을 수 없어", "{m}님 해명해 주세요 ㅋㅋ", "방장 통장 지켜", "팀킬 각 ㅋㅋ", "ㄹㅇ? ㅋㅋ", "첩보원 누구임 ㅋㅋ", "팀 내분 ㄷㄷ"],
  },
};

let $TvTeamsApi = null;
try {
  $TvTeamsApi = Java.loadClass("dev.ftb.mods.ftbteams.api.FTBTeamsAPI");
} catch (err) {
  $TvTeamsApi = null;
}

// 같은 파티에서 지금 접속 중인 다른 사람들
function tvTeammates(player) {
  let out = [];
  if (!$TvTeamsApi) return out;
  try {
    let opt = $TvTeamsApi.api().getManager().getTeamForPlayer(player);
    if (!opt || !opt.isPresent()) return out;
    let team = opt.get();
    if (!team.isPartyTeam()) return out;
    let ids = {};
    team.getMembers().forEach((u) => (ids[String(u)] = 1));
    player.server.players.forEach((p) => {
      if (p.isFake() || String(p.uuid) == String(player.uuid)) return;
      if (ids[String(p.uuid)]) out.push(p);
    });
  } catch (err) {
    out = [];
  }
  return out;
}

function tvTeamBalance(p) {
  try {
    let acc = global.getPersonalOrCurioAccount(p.level, p);
    return acc ? Number(acc.getBalance()) || 0 : NaN;
  } catch (err) {
    return NaN;
  }
}

function tvTeamSay(player, kind, vars) {
  let mem = tvMem(player);
  let now = tvNow();
  mem.teamAt = now;
  let v = tvPickViewer(player);
  mem.queue.push({ at: now + 500 + Math.random() * 3000, name: v.name, color: v.color, msg: tvFill(tvRand(TV_TEAM.lines[kind]), vars) });
  let n = Math.floor(Math.random() * 3);
  for (let i = 0; i < n; i++) {
    let w = tvPickViewer(player);
    if (w.name == v.name) continue;
    mem.queue.push({ at: now + 4000 + Math.random() * 5000 + i * 800, name: w.name, color: w.color, msg: tvFill(tvRand(TV_TEAM.lines.react), vars) });
  }
}

// 1분마다
function tvTeamMinute(player) {
  let mem = tvMem(player);
  let mates = tvTeammates(player);
  let bal = mem.teamBal || (mem.teamBal = {});
  let now = tvNow();
  let ready = now - (mem.teamAt || 0) >= TV_TEAM.gapMs;
  let event = null;
  mates.forEach((m) => {
    let id = String(m.uuid);
    let b = tvTeamBalance(m);
    if (isNaN(b)) return;
    let prev = bal[id];
    bal[id] = b;
    if (prev == null || event) return;
    let d = b - prev;
    if (-d >= Math.max(TV_TEAM.spendMin, prev * TV_TEAM.spendRatio)) event = { kind: "spend", m: tvName(m), amt: tvFmt(-d) };
    else if (d >= TV_TEAM.earnMin) event = { kind: "earn", m: tvName(m), amt: tvFmt(d) };
  });
  if (!ready || !mates.length) return;
  if (event && Math.random() < 0.6) return tvTeamSay(player, event.kind, { m: event.m, amt: event.amt });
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
