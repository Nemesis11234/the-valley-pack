// priority: 6
// The Valley 방송: 도박(돼지 경주·슬롯머신) 하면 시청자가 같이 응원하고 놀림 (2026-12-01 재현 요청)
//  - 돼지 경주(혼자): 티켓 쓰면 "가즈아", 시청자도 각자 돼지 고름 → 결과 보고 2배면 환호, 지면 놀림
//  - 돼지 경주(여럿): 누가 열면 "참가 ㄱ?", 방장이 걸면 반응, 결과(1등 2배 / 2등 본전 / 꽝)
//  - 슬롯머신: 돌릴 때 가끔 "돌려 돌려", 3개 맞으면 "777 ㄷㄷ", 꽝은 가끔 놀림
//  - 연패하면 "도박 중독 아니냐 ㅋㅋ", 연승하면 "타짜"
// 원래 팩 스크립트(itemEvents/pigRacing.js, blockEvents/slotMachine.js)는 안 건드리고 옆에서 지켜봄.
//  이 파일이 priority 6이라 원래 스크립트보다 먼저 등록돼서, 티켓을 쓰는 순간의 반대 손 동전·고른 돼지를 읽을 수 있음
// 주의: 이 Rhino는 블록({ }) 안의 const를 오류로 처리함. let만.

const TV_GAMBLE = {
  pigCoins: ["numismatics:crown", "numismatics:sun", "numismatics:neptunium_coin", "numismatics:ancient_coin", "numismatics:prismatic_coin"],
  coinValue: { spur: 1, bevel: 8, sprocket: 16, cog: 64, crown: 512, sun: 4096, neptunium_coin: 32768, ancient_coin: 262144, prismatic_coin: 16777216 },
  coinKo: { spur: "스퍼", bevel: "베벨", sprocket: "스프로킷", cog: "코그", crown: "크라운", sun: "썬", neptunium_coin: "넵투늄 코인", ancient_coin: "고대 코인", prismatic_coin: "무지갯빛 코인" },
  pigKo: { red: "빨강", blue: "파랑", yellow: "노랑", green: "초록" },
  spResultTicks: 258, // 원래 스크립트는 250틱 뒤 결과
  mpBetTicks: 2400, // 여럿 경주 참가 시간 2분
  slotTicks: 117, // 원래 스크립트는 115틱 뒤 결과
  slotChatChance: 0.35, // 슬롯 돌릴 때마다 말하면 시끄러워서
  bigBet: 4096,
};

const TV_GAMBLE_LINES = {
  start: ["가즈아", "{pig} 간다 ㄷㄷ", "{amt}원 걸었다고? ㄷㄷ", "도박 방송 시작 ㅋㅋ", "{pig} 믿는다", "돼지 경주 개꿀잼", "이번엔 된다", "제발제발"],
  bigStart: ["{amt}원을 건다고?? ㄷㄷ", "통 크네 ㄷㄷ", "올인 각 ㅋㅋ", "손 떨린다 ㄷㄷ"],
  pick: ["나는 {other}", "{other} ㄱㄱ", "{other}이 1등임", "{pig} 느려 보이는데 ㅋㅋ", "{other} 각인데", "{pig} 맞음 ㄱㄱ"],
  win: ["ㄷㄷ 2배", "도박왕 ㅋㅋ", "{amt}원 벌었다", "타짜 등장", "운 미쳤다", "오늘 되는 날이네", "이 맛에 하지", "{pig} 효자네 ㅋㅋ"],
  lose: ["ㅋㅋㅋㅋ 돈 날림", "{amt}원 증발 ㅋㅋ", "돼지한테 털림 ㅋㅋ", "도박은 나쁜 거예요", "개미 털렸다 ㅋㅋ", "{pig} 왜 그래 ㅋㅋ", "다음엔 될 거야 (아님)", "내가 {other} 하랬잖아 ㅋㅋ"],
  draw: ["2등이라 본전 ㅋㅋ", "돈은 지켰다", "아깝다 2등", "본전이면 이긴 거임"],
  loseStreak: ["도박 중독 아니냐 ㅋㅋ", "그만해요 ㅋㅋㅋ", "통장 우는 소리 들림", "한 판만 더는 국룰이지 ㅋㅋ", "오늘은 접자", "{n}연패 ㄷㄷ", "돼지가 방장 싫어하나 봄"],
  winStreak: ["{n}연승 ㄷㄷ", "타짜네", "돼지 조련사 ㅋㅋ", "오늘 운 다 쓰는 중"],
  mpOpen: ["{who}님이 돼지 경주 열었다", "멀티 경주 떴다 참가 ㄱ?", "{who}님 경주 참가해요 ㅋㅋ", "같이 걸어요 ㅋㅋ"],
  mpJoin: ["방장도 참가 ㅋㅋ", "{pig}에 {amt}원 ㄷㄷ", "{who}님이랑 대결이네", "누가 이길까"],
  slotSpin: ["돌려 돌려", "777 가자", "한 번만 더 ㅋㅋ", "슬롯 소리 좋다", "이번엔 맞는다"],
  slotWin: ["777 ㄷㄷㄷ", "슬롯 터졌다", "{coin} 3배 ㄷㄷ", "잭팟 ㅋㅋ", "기계 이김 ㅋㅋ", "와 맞췄다"],
  slotLose: ["꽝 ㅋㅋ", "{coin} 먹혔다", "기계가 이김 ㅋㅋ", "슬롯은 원래 지는 거임", "하나 차이 ㅋㅋ"],
};

function tvGamblePigKo(pig) {
  let k = String(pig || "").toLowerCase();
  return TV_GAMBLE.pigKo[k] || "그 돼지";
}

function tvGambleOtherPig(pig) {
  let all = ["red", "blue", "yellow", "green"].filter((c) => c != String(pig || "").toLowerCase());
  return TV_GAMBLE.pigKo[tvRand(all)];
}

// 인벤토리 동전 총액
function tvGambleCoins(player) {
  let total = 0;
  try {
    player.inventory.allItems.forEach((it) => {
      let id = String(it.id);
      if (id.indexOf("numismatics:") != 0) return;
      let v = TV_GAMBLE.coinValue[id.split(":")[1]];
      if (v) total += v * Number(it.count);
    });
  } catch (err) {
    total = NaN;
  }
  return total;
}

function tvGambleSay(player, pool, vars, n, spread) {
  let mem = tvMem(player);
  let now = tvNow();
  let lines = pool.slice().sort(() => Math.random() - 0.5);
  let used = {};
  for (let i = 0; i < n && i < lines.length; i++) {
    let v = tvPickViewer(player);
    if (used[v.name]) continue;
    used[v.name] = 1;
    let fv = Object.assign({ other: tvGambleOtherPig(vars.pigKey) }, vars);
    mem.queue.push({ at: now + 600 + Math.random() * (spread || 3000) + i * 400, name: v.name, color: v.color, msg: tvFill(lines[i], fv) });
  }
}

function tvGambleWave(player, base) {
  return Math.min(6, base + (typeof tvCrowdTier == "function" ? tvCrowdTier(player) : 0));
}

// 결과 처리: kind = win | lose | draw
function tvGambleResult(player, kind, vars) {
  if (!tvIsOn(player)) return;
  let mem = tvMem(player);
  let g = mem.gamble || (mem.gamble = { streak: 0 });
  if (kind == "win") g.streak = g.streak > 0 ? g.streak + 1 : 1;
  else if (kind == "lose") g.streak = g.streak < 0 ? g.streak - 1 : -1;
  tvGambleSay(player, TV_GAMBLE_LINES[kind], vars, tvGambleWave(player, kind == "draw" ? 1 : 2), 2500);
  if (g.streak <= -3) tvGambleSay(player, TV_GAMBLE_LINES.loseStreak, Object.assign({ n: -g.streak }, vars), 1, 2000);
  if (g.streak >= 2) tvGambleSay(player, TV_GAMBLE_LINES.winStreak, Object.assign({ n: g.streak }, vars), 1, 2000);
  // 화제성: 이기면 크게, 져도 웃겨서 조금
  let amt = Number(vars.amtNum) || 0;
  if (kind == "win") tvChange(player, Math.min(40, 6 + Math.floor(amt / 1024)), 0, `도박 승리 (${tvFmt(amt)})`);
  else if (kind == "lose") tvChange(player, 3, 0, "도박 패배");
}

// ───── 돼지 경주 (혼자) ─────
ItemEvents.rightClicked("society:pig_race_ticket", (e) => {
  let player = e.player;
  if (!player || player.isFake()) return;
  try {
    if (!tvIsOn(player)) return;
    let bet = player.offHandItem;
    if (TV_GAMBLE.pigCoins.indexOf(String(bet.id)) < 0 || !e.item.nbt || !e.item.nbt.bet) return; // 원래 스크립트도 거절하는 경우
    let pigKey = String(e.item.nbt.bet).toLowerCase();
    let amt = global.calculateCoinValue(bet);
    let vars = { pig: tvGamblePigKo(pigKey), pigKey: pigKey, amt: tvFmt(amt), amtNum: amt };
    tvGambleSay(player, amt >= TV_GAMBLE.bigBet ? TV_GAMBLE_LINES.bigStart : TV_GAMBLE_LINES.start, vars, tvGambleWave(player, 2), 2500);
    tvGambleSay(player, TV_GAMBLE_LINES.pick, vars, tvGambleWave(player, 1), 5000);
    let before = NaN;
    player.server.scheduleInTicks(2, () => (before = tvGambleCoins(player)));
    player.server.scheduleInTicks(TV_GAMBLE.spResultTicks, () => {
      if (player.isRemoved()) return;
      let after = tvGambleCoins(player);
      if (isNaN(before) || isNaN(after)) return;
      tvGambleResult(player, after - before >= amt * 2 ? "win" : "lose", vars);
    });
  } catch (err) {
    console.error(`[TheValley] gamble pig error: ${err}`);
  }
});

// ───── 돼지 경주 (여럿) ─────
// 누가 열었는지, 방장이 걸었는지는 서버 기록(persistentData.bets)을 1초마다 보고 앎
let tvGambleMp = { race: -1, seen: {} };

function tvGambleMpTick(server) {
  let rd = server.persistentData;
  if (!rd.pigraceInProgress) return;
  let race = Number(rd.ageRaceStarted) || 0;
  let bets = [];
  try {
    for (let i = 0; i < rd.bets.length; i++) bets.push({ player: String(rd.bets[i].player), bet: Number(rd.bets[i].bet), pig: String(rd.bets[i].betPig) });
  } catch (err) {
    return;
  }
  if (race != tvGambleMp.race) {
    tvGambleMp = { race: race, seen: {} };
    let opener = bets.length ? bets[0].player : "누군가";
    server.players.forEach((p) => {
      if (!p.isFake() && tvIsOn(p)) tvGambleSay(p, TV_GAMBLE_LINES.mpOpen, { who: String(tvName(p)) == opener ? "방장" : opener, pigKey: "" }, 2, 3000);
    });
  }
  bets.forEach((b) => {
    if (tvGambleMp.seen[b.player]) return;
    tvGambleMp.seen[b.player] = 1;
    let p = server.getPlayer(b.player);
    if (!p || p.isFake() || !tvIsOn(p)) return;
    let others = bets.filter((x) => x.player != b.player).map((x) => x.player);
    let vars = { pig: tvGamblePigKo(b.pig), pigKey: String(b.pig).toLowerCase(), amt: tvFmt(b.bet), amtNum: b.bet, who: others.length ? tvRand(others) : "다른 사람" };
    tvGambleSay(p, TV_GAMBLE_LINES.mpJoin, vars, 2, 3000);
    // 참가 시간 끝나고 경주가 끝나면 결과
    let left = Math.max(20, TV_GAMBLE.mpBetTicks - (server.getTickCount() - race));
    let before = NaN;
    let ran = false;
    server.scheduleInTicks(left + 5, () => {
      // 참가자가 혼자면 원래 스크립트가 경주를 취소하고 기록을 비움 (건 돈은 돌려줌)
      let rd2 = server.persistentData;
      ran = !!(rd2.bets && rd2.bets.length > 1);
      before = tvGambleCoins(p);
      if (!ran && !p.isRemoved() && tvIsOn(p)) tvGambleSay(p, ["참가자 없어서 취소 ㅋㅋ", "아무도 안 왔네 ㅋㅋ", "혼자 경주는 안 되나 봄 ㅋㅋ"], vars, 1, 2000);
    });
    server.scheduleInTicks(left + TV_GAMBLE.spResultTicks + 20, () => {
      if (!ran || p.isRemoved() || isNaN(before)) return;
      let gain = tvGambleCoins(p) - before;
      if (isNaN(gain)) return;
      // 1등은 판돈 안에서 최대 2배라 정확히 2배가 아닐 수 있음 → 건 돈보다 많이 받았으면 승리, 딱 건 돈이면 2등(본전)
      if (gain > b.bet + 1) tvGambleResult(p, "win", Object.assign({}, vars, { amt: tvFmt(gain - b.bet), amtNum: gain - b.bet }));
      else if (gain >= b.bet - 1) tvGambleResult(p, "draw", vars);
      else tvGambleResult(p, "lose", vars);
    });
  });
}

ServerEvents.tick((e) => {
  if (e.server.tickCount % 20 != 7) return;
  try {
    tvGambleMpTick(e.server);
  } catch (err) {
    console.error(`[TheValley] gamble mp error: ${err}`);
  }
});

// ───── 슬롯머신 ─────
BlockEvents.rightClicked("tanukidecor:slot_machine", (e) => {
  let player = e.player;
  if (!player || player.isFake() || player.isCrouching() || e.hand == "OFF_HAND") return;
  try {
    if (!tvIsOn(player)) return;
    let held = String(e.item.id);
    if (held.indexOf("numismatics:") != 0 || !TV_GAMBLE.coinValue[held.split(":")[1]]) return;
    let block = e.block;
    let upper = block.getProperties().half === "upper" ? block : block.up;
    if (upper.getEntityData().StartTime !== 0.0) return; // 이미 돌아가는 중
    if (String(block.properties.get("working")) === "true") return;
    let key = held.split(":")[1];
    let vars = { coin: TV_GAMBLE.coinKo[key], pigKey: "", amt: tvFmt(TV_GAMBLE.coinValue[key]), amtNum: TV_GAMBLE.coinValue[key] * 2 };
    let mem = tvMem(player);
    let g = mem.gamble || (mem.gamble = { streak: 0 });
    if (Math.random() < TV_GAMBLE.slotChatChance) tvGambleSay(player, TV_GAMBLE_LINES.slotSpin, vars, 1, 2000);
    player.server.scheduleInTicks(TV_GAMBLE.slotTicks, () => {
      if (player.isRemoved()) return;
      let r = null;
      try {
        r = upper.getEntityData().SlotRotations;
      } catch (err) {
        r = null;
      }
      if (!r) return;
      let win = r.x === r.y && r.y === r.z;
      if (win) {
        g.streak = g.streak > 0 ? g.streak + 1 : 1;
        tvGambleSay(player, TV_GAMBLE_LINES.slotWin, vars, tvGambleWave(player, 2), 2500);
        tvChange(player, Math.min(40, 5 + Math.floor(vars.amtNum / 1024)), 0, `슬롯머신 당첨 (${vars.coin})`);
      } else {
        g.streak = g.streak < 0 ? g.streak - 1 : -1;
        if (Math.random() < TV_GAMBLE.slotChatChance) tvGambleSay(player, TV_GAMBLE_LINES.slotLose, vars, 1, 2000);
        if (g.streak <= -6 && g.streak % 3 == 0) tvGambleSay(player, TV_GAMBLE_LINES.loseStreak, Object.assign({ n: -g.streak }, vars), 1, 2000);
      }
    });
  } catch (err) {
    console.error(`[TheValley] gamble slot error: ${err}`);
  }
});
