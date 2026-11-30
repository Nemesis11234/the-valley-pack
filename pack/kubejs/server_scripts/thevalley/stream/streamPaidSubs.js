// priority: 6
// The Valley 방송: 유료 구독 (2026-12-01)
//  - 팔로워(무료, 기존 숫자)와 따로, 돈 내는 "구독자"가 아주 가끔 생김
//  - 방송을 켜고 플레이한 시간 2시간마다 구독자 × 1000원이 미정산금(정산하기 누를 돈)에 들어감
//  - 잠수(15분 이상) 중인 시간은 안 셈
// 저장: persistentData.tvPaidSubs (구독자 수), tvPaidPlaySec (다음 정산까지 쌓인 초)
// 주의: 이 Rhino는 블록({ }) 안의 const를 오류로 처리함. let만.

const TV_PAID = {
  payEverySec: 7200, // 방송 켜고 플레이한 시간 2시간마다
  perSub: 1000, // 구독자 1명당 (2026-12-01 50원 → 1000원)
  // 1분마다 새 구독이 생길 확률 = 팔로워 / perMinDiv (최대 maxPerMin). 팔로워 500명이면 시간당 약 0.3명
  perMinDiv: 100000,
  maxPerMin: 0.03,
  bigEventHype: 40, // 이만큼 큰 장면이면
  bigEventChance: 0.08, // 이 확률로 그 자리에서 구독
};

const TV_PAID_LINES = {
  sub: ["구독 ㄷㄷ", "구독 감사합니다 해야지 ㅋㅋ", "오 구독", "구독자 늘었다", "돈 쓰셨네 ㄷㄷ", "구독 박았다 ㄷㄷ", "구독 축하해요", "방장 입꼬리 올라감 ㅋㅋ"],
  thanks: ["구독했어요 ㅎㅎ", "구독 박고 갑니다", "이 방송 구독할 가치 있음", "구독 1개월 시작", "구독 눌렀어요 계속 봄", "응원하려고 구독함"],
  pay: ["구독 정산 들어왔다", "구독 수익 ㄷㄷ", "구독자 돈 들어왔네", "월급날이네 ㅋㅋ", "정산하러 가요"],
};

function tvPaidSubs(player) {
  let n = Number(tvData(player).tvPaidSubs);
  return isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function tvPaidAdd(player, why) {
  if (!tvIsOn(player)) return;
  let pd = tvData(player);
  pd.tvPaidSubs = tvPaidSubs(player) + 1;
  let v = tvPickViewer(player);
  let mem = tvMem(player);
  tvPushChat(player, "[구독] " + v.name, "#B388FF", `${v.name}님이 구독했어요!`, true);
  mem.queue.push({ at: tvNow() + 1500, name: v.name, color: v.color, msg: tvRand(TV_PAID_LINES.thanks) });
  for (let i = 0; i < 2 + Math.floor(Math.random() * 2); i++) {
    let w = tvPickViewer(player);
    mem.queue.push({ at: tvNow() + 2500 + Math.random() * 4000, name: w.name, color: w.color, msg: tvRand(TV_PAID_LINES.sub) });
  }
  player.server.runCommandSilent(`execute as ${tvName(player)} at @s run playsound minecraft:entity.player.levelup player @s ~ ~ ~ 0.5 1.4`);
  if (mem.session) mem.session.paidNew = (mem.session.paidNew || 0) + 1;
  console.info(`[TheValley] ${tvName(player)} 유료 구독 +1 (${pd.tvPaidSubs}명, ${why})`);
}

function tvPaidPay(player) {
  let pd = tvData(player);
  let subs = tvPaidSubs(player);
  pd.tvPaidPlaySec = 0;
  if (subs <= 0) return;
  let amount = subs * TV_PAID.perSub;
  pd.tvPending = Number(pd.tvPending) + amount;
  let mem = tvMem(player);
  if (mem.session) mem.session.paidIncome = (mem.session.paidIncome || 0) + amount;
  player.server.runCommandSilent(
    `tellraw ${tvName(player)} ${tvJson([
      { text: "[구독 정산] ", color: "#B388FF" },
      { text: `구독자 ${tvFmt(subs)}명 × ${TV_PAID.perSub}원 = ${tvFmt(amount)}원이 미정산금에 들어왔어요 `, color: "#FFFFFF" },
      { text: "[정산하기]", color: "#FFD54F", bold: true, clickEvent: { action: "run_command", value: "/stream settle" }, hoverEvent: { action: "show_text", contents: "미정산금을 계좌로" } },
    ])}`
  );
  if (tvIsOn(player)) {
    let v = tvPickViewer(player);
    mem.queue.push({ at: tvNow() + 2000, name: v.name, color: v.color, msg: tvRand(TV_PAID_LINES.pay) });
  }
}

// 큰 장면(보스 처치 등) 때 가끔 그 자리에서 구독 (stream.js의 tvEvent가 부름)
function tvPaidOnEvent(player, hype) {
  if (hype >= TV_PAID.bigEventHype && Math.random() < TV_PAID.bigEventChance) {
    player.server.scheduleInTicks(60 + Math.floor(Math.random() * 100), () => {
      if (!player.isRemoved()) tvPaidAdd(player, "큰 장면");
    });
  }
}

function tvPaidStatusLine(player) {
  let pd = tvData(player);
  let subs = tvPaidSubs(player);
  let left = Math.max(0, TV_PAID.payEverySec - (Number(pd.tvPaidPlaySec) || 0));
  return `§f구독자 §d${tvFmt(subs)}명§f · 다음 구독 정산까지 방송 ${Math.ceil(left / 60)}분 (예상 §e${tvFmt(subs * TV_PAID.perSub)}원§f)`;
}

PlayerEvents.tick((e) => {
  let p = e.player;
  if (p.age % 20 != 0 || p.isFake()) return;
  try {
    if (!tvIsOn(p)) return;
    if (typeof tvIsSpectator == "function" && tvIsSpectator(p)) return;
    if (tvAfkSec(p) > TV.afkHardSec) return;
    let pd = tvData(p);
    let sec = (Number(pd.tvPaidPlaySec) || 0) + 1;
    pd.tvPaidPlaySec = sec;
    if (sec >= TV_PAID.payEverySec) tvPaidPay(p);
    // 1분마다 새 구독 확률 (잠수 직전·관전 제외)
    if (p.age % 1200 == 0 && tvAfkSec(p) < TV.afkSoftSec) {
      let chance = Math.min(TV_PAID.maxPerMin, tvSubs(p) / TV_PAID.perMinDiv);
      if (Math.random() < chance) tvPaidAdd(p, "꾸준한 방송");
    }
  } catch (err) {
    console.error(`[TheValley] paid subs error: ${err}`);
  }
});
