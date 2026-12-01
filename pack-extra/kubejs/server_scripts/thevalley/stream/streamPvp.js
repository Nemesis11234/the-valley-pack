// priority: 6
// The Valley 방송: 플레이어끼리 싸워서 죽이면 시청자가 오름 (2026-12-01 재현 요청 "유저랑 싸워도 어느 정도 올라가게, 살해 기준")
//  - 주고받기: 죽은 사람 화제성 -20 → 죽인 사람 +20 (실제로 빠진 만큼만, 합계 0 → 둘이 짜고 서로 죽여도 이득 없음)
//  - 같은 상대 그날 2번째는 절반, 3번째부터 0. 복수는 채팅 반응만
//  - 다른 스트리머 방송엔 소식 채팅만 (점수 없음)
// 주의: 이 Rhino는 블록({ }) 안의 const를 오류로 처리함. let만.

const TV_PVP = {
  stake: 20, // 죽은 사람에게서 빼서 죽인 사람에게 주는 화제성 (주고받기, 합계 0)
  revengeMs: 1800000, // 이 안에 나를 죽인 사람을 죽이면 "복수" 채팅
  repeatMult: [1, 0.5, 0], // 같은 상대 그날 1번째, 2번째, 3번째부터
};

const TV_PVP_LINES = {
  kill: ["{v}님 잡았다 ㄷㄷ", "PvP 장인 ㅋㅋ", "{v}님 순삭 ㅋㅋ", "방장 무섭네 ㄷㄷ", "선전포고 ㅋㅋ", "이거 클립각", "{v}님 복수하러 올 듯 ㅋㅋ", "평화로운 농장 마을 어디 감 ㅋㅋ"],
  again: ["또 잡음 ㅋㅋ 그만해", "{v}님 불쌍해 ㅋㅋ", "{v}님 오늘 동네북 ㅋㅋ", "학살 중 ㄷㄷ"],
  revenge: ["복수 성공 ㅋㅋㅋ", "갚아 줬다 ㄷㄷ", "{v}님 업보 ㅋㅋ", "이게 복수지"],
  victim: ["{k}님한테 당함 ㅋㅋ", "복수 ㄱㄱ", "{k}님 가만 안 둬", "억울하다 ㅠ", "ㅋㅋㅋㅋ 털림", "칼 들고 가요 ㅋㅋ", "{k}님 배신 ㄷㄷ"],
  news: ["{k}님이 {v}님 잡았대 ㅋㅋ", "밖에서 PvP 터짐 ㄷㄷ", "{k}님 무섭다 ㅋㅋ", "{v}님 당했대요"],
};

function tvPvpSay(player, pool, vars, n) {
  if (!tvIsOn(player)) return;
  let mem = tvMem(player);
  let now = tvNow();
  let lines = pool.slice().sort(() => Math.random() - 0.5);
  let used = {};
  for (let i = 0; i < n && i < lines.length; i++) {
    let v = tvPickViewer(player);
    if (used[v.name]) continue;
    used[v.name] = 1;
    mem.queue.push({ at: now + 600 + Math.random() * 3000 + i * 400, name: v.name, color: v.color, msg: tvFill(lines[i], vars) });
  }
}

// stream.js의 사망 처리에서 다른 플레이어한테 죽었으면 여기로 안 오고, 아래 이벤트가 처리
// 2026-12-02 "작(짜고 치기)이 되면 안 돼": 서로 죽여 주면 둘 다 이득이 되지 않게 '주고받기'로 함
//  - 죽은 사람 화제성에서 실제로 빠진 만큼만 죽인 사람에게 더함 (합계 0). 죽은 사람이 방송 중이 아니거나 화제성이 0이면 죽인 사람도 0
//  - 같은 상대 그날 1번째 100%, 2번째 50%, 3번째부터 0 / 복수 보너스·다른 방송 소식 점수 없음 (채팅 반응만)
function tvPvpKill(killer, victim) {
  let kName = String(tvName(killer)), vName = String(tvName(victim));
  let vars = { k: kName, v: vName };
  let wave = (p) => 2 + (typeof tvCrowdTier == "function" ? tvCrowdTier(p) : 0);
  let n = Math.round(1 / tvDaily(killer, "pvp:" + String(victim.uuid)));
  let mult = TV_PVP.repeatMult[Math.min(n, TV_PVP.repeatMult.length) - 1];
  let km = tvMem(killer);
  let revenge = !!(km.pvpKilledBy && km.pvpKilledBy[String(victim.uuid)] && tvNow() - km.pvpKilledBy[String(victim.uuid)] < TV_PVP.revengeMs);
  if (revenge) delete km.pvpKilledBy[String(victim.uuid)];
  // 1) 죽은 사람에게서 빠진 만큼 (실제로 빠진 양)
  let taken = 0;
  if (tvIsOn(victim)) {
    let want = Math.round(TV_PVP.stake * mult);
    let before = tvHype(victim);
    if (want > 0) tvChange(victim, -want, 0, `${kName}님한테 당함`);
    taken = Math.max(0, before - tvHype(victim));
    tvPvpSay(victim, TV_PVP_LINES.victim, vars, wave(victim));
  }
  // 2) 죽인 사람에게 그만큼
  if (tvIsOn(killer)) {
    if (taken > 0) tvChange(killer, taken, 0, revenge ? `${vName}님한테 복수` : `${vName}님 처치 (PvP)`);
    tvPvpSay(killer, revenge ? TV_PVP_LINES.revenge : n > 1 ? TV_PVP_LINES.again : TV_PVP_LINES.kill, vars, wave(killer));
    if (n == 1 && typeof tvRemember == "function") tvRemember(killer, `${vName}님 잡은 거`);
  }
  let vm = tvMem(victim);
  vm.pvpKilledBy = vm.pvpKilledBy || {};
  vm.pvpKilledBy[String(killer.uuid)] = tvNow();
  // 3) 다른 방송: 소식 채팅만 (점수 없음), 같은 둘 사이 그날 첫 번째만
  if (n == 1) {
    killer.server.players.forEach((p) => {
      let id = String(p.uuid);
      if (p.isFake() || id == String(killer.uuid) || id == String(victim.uuid) || !tvIsOn(p)) return;
      if (Math.random() < 0.6) tvPvpSay(p, TV_PVP_LINES.news, vars, 1);
    });
  }
  console.info(`[TheValley] PvP: ${kName} → ${vName} (${n}번째, 옮겨진 화제성 ${taken})`);
}

EntityEvents.death((e) => {
  let victim = e.entity;
  if (!victim || !victim.isPlayer() || (victim.isFake && victim.isFake())) return;
  let killer = e.source ? e.source.player : null;
  if (!killer || !killer.isPlayer() || killer.isFake() || String(killer.uuid) == String(victim.uuid)) return;
  try {
    tvPvpKill(killer, victim);
  } catch (err) {
    console.error(`[TheValley] pvp error: ${err}`);
  }
});
