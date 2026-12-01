// priority: 6
// The Valley 방송: 채팅창 닉네임 색 = 그 방송에 후원한 금액 (2026-12-01 재현 요청)
//  - 후원한 적 없는 시청자: 회색
//  - 후원할수록 등급 색: 초록(1원~) → 하늘(2천~) → 분홍(6천~) → 주황 굵게(1만5천~) (2026-12-01 "알아보기 쉽게")
//  - 방송(플레이어)마다 따로 셈. 다른 방송에서 후원한 건 안 셈
// 저장: persistentData.tvDonorTot = {"닉네임": 누적 금액} (많은 순 400명까지)
// 주의: 이 Rhino는 블록({ }) 안의 const를 오류로 처리함. let만.

const TV_DONOR_COLOR = {
  none: "§7", // 후원한 적 없음
  // [누적 금액 이상, 색 코드] 위에서부터 확인
  tiers: [
    [15000, "§6§l"],
    [6000, "§d"],
    [2000, "§b"],
    [1, "§a"],
  ],
  maxNames: 400,
};

function tvDonorTotals(player) {
  let mem = tvMem(player);
  if (mem.donTot) return mem.donTot;
  let tot = null;
  try {
    tot = JSON.parse(String(tvData(player).tvDonorTot || ""));
  } catch (err) {
    tot = null;
  }
  if (!tot || typeof tot != "object") {
    tot = {};
    // 처음엔 단골 기록에 있던 후원 금액으로 시작
    try {
      let regs = tvRegGet(player);
      Object.keys(regs).forEach((k) => {
        let d = Number(regs[k].d) || 0;
        if (d > 0) tot[k] = d;
      });
    } catch (err) {}
    tvData(player).tvDonorTot = JSON.stringify(tot);
  }
  mem.donTot = tot;
  return tot;
}

function tvDonorAdd(player, name, amount) {
  try {
    let tot = tvDonorTotals(player);
    let key = String(name);
    tot[key] = (Number(tot[key]) || 0) + (Number(amount) || 0);
    let names = Object.keys(tot);
    if (names.length > TV_DONOR_COLOR.maxNames) {
      names.sort((a, b) => tot[a] - tot[b]);
      for (let i = 0; i < names.length - TV_DONOR_COLOR.maxNames; i++) delete tot[names[i]];
    }
    tvData(player).tvDonorTot = JSON.stringify(tot);
  } catch (err) {
    console.error(`[TheValley] donor color error: ${err}`);
  }
}

// "[후원] 감자러버" 같은 표시를 떼고 시청자 이름만
function tvDonorCode(player, shownName) {
  let name = String(shownName || "").replace(/^\[[^\]]*\]\s*/, "");
  let total = 0;
  try {
    total = Number(tvDonorTotals(player)[name]) || 0;
  } catch (err) {
    total = 0;
  }
  if (total <= 0) return TV_DONOR_COLOR.none;
  for (let i = 0; i < TV_DONOR_COLOR.tiers.length; i++) {
    if (total >= TV_DONOR_COLOR.tiers[i][0]) return TV_DONOR_COLOR.tiers[i][1];
  }
  return TV_DONOR_COLOR.none;
}
