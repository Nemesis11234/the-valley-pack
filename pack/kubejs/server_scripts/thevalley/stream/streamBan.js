// priority: 6
// The Valley 방송: 시청자 밴
//  - 스트리머가 채팅에 "밴 닉네임" (또는 "강퇴 닉네임") → 그 시청자는 다시 방송에 안 나옴
//  - "언밴 닉네임" → 다시 나올 수 있음
//  - 닉네임은 최근 채팅에 나온 이름에서 찾음 (앞부분만 쳐도 됨: "밴 감자" → 감자러버)
//  - 시청자 반응: 방금 놀리던 사람이면 "정의구현", 멀쩡한 사람이면 "왜 밴함??", 단골이면 더 크게
//  - "타임아웃 닉네임 [N분]" (또는 "채금 닉네임") → N분(기본 10분) 동안만 못 나옴, 풀리면 돌아와서 한마디 (2026-12-01)
//  - 밴당한 사람이 가끔 부계정("닉2", "닉_부계" …)으로 돌아옴 → 시청자들이 알아봄, 또 밴할 수 있음
//  - 10분 안에 3명 넘게 밴하면 "독재 방송 ㄷㄷ" 역효과 (화제성·팔로워 감소)
//  - 가끔 다른 시청자가 "○○님 밴 풀어주세요 ㅠㅠ" 부탁 (단골일수록 자주)
// 저장: player.persistentData.tvBans (JSON 문자열, 이름 목록)
// 주의: 이 Rhino는 블록({ }) 안의 const를 오류로 처리함. let만.

global.TV_BAN_LINES = {
  justice: ["정의구현 ㅋㅋ", "ㅂㅂ ㅋㅋ", "잘 가라 ㅋㅋ", "밴 ㄷㄷ", "말 조심해야겠다", "역시 방장 단호하네", "ㅋㅋㅋ 바로 밴", "속 시원하다", "그럴 만했음", "참교육 ㅋㅋ", "밴 각이었지", "ㅋㅋㅋㅋ 사라짐"],
  innocent: ["??? 왜 밴함", "억울하겠다 ㅋㅋ", "아무 말도 안 했는데 ㅋㅋ", "방장 무섭네", "기분파 방장 ㄷㄷ", "나도 밴당할 듯 ㅋㅋ", "밴 사유 공개해라 ㅋㅋ", "손 미끄러졌나", "엥 왜?", "그분 뭐 했음?", "채팅 조심해야지 ㄷㄷ"],
  regular: ["단골을 밴함??", "헐 단골 밴 ㄷㄷ", "방장 미쳤냐 ㅋㅋ", "그분 매일 오던 분인데", "레전드 사건 ㅋㅋ", "단골도 가차없네", "클립 따야겠다 ㄷㄷ", "역대급 사건", "단골 손절 ㄷㄷ", "이거 뉴스감임 ㅋㅋ"],
  unban: ["언밴 ㅋㅋ", "돌아왔다 ㅋㅋ", "방장 마음 약하네", "사면 ㄷㄷ", "풀려났다 ㅋㅋ", "자비로운 방장", "다시 기회 줌 ㅋㅋ", "환영합니다 ㅋㅋ"],
  unbanSelf: ["감사합니다 ㅠㅠ", "다시는 안 그럴게요", "풀어줘서 고마워요 ㅠ", "살았다 ㅋㅋ", "반성했습니다"],
  timeout: ["타임아웃 ㅋㅋ", "{m}분 반성해라 ㅋㅋ", "채금 ㄷㄷ", "조용해졌다 ㅋㅋ", "잠깐 쉬다 와요 ㅋㅋ", "벌 받는 중 ㅋㅋ", "타임아웃이면 봐준 거임", "ㅋㅋㅋ 채금"],
  timeoutBack: ["풀려났다 ㅋㅋ", "돌아왔습니다", "다시는 안 그럴게요 ㅋㅋ", "타임아웃 억울했다", "반성하고 옴", "조용히 볼게요 ㅠ", "저 왔어요 ㅎㅎ"],
  timeoutBackReact: ["어서 와 ㅋㅋ", "반성은 했냐 ㅋㅋ", "돌아왔네", "또 그러면 밴임 ㅋㅋ", "출소 축하 ㅋㅋ"],
  altSay: ["저 아님 ㅋㅋ", "새로 왔어요 ㅎㅇ", "처음 와 봤어요 ㅎㅎ", "ㅎㅇ", "여기 재밌네요", "저 뉴비예요 ㅎㅎ", "누구세요? ㅋㅋ"],
  altReact: ["부계 ㅋㅋㅋ", "이름 보소 ㅋㅋ", "@{a} 들켰다 ㅋㅋ", "밴 피해서 돌아옴 ㄷㄷ", "방장 이거 부계임", "{n} 아님? ㅋㅋ", "닉 바꾸면 모를 줄 알았냐 ㅋㅋ", "집념 ㄷㄷ"],
  tyrant: ["독재 방송 ㄷㄷ", "무서워서 채팅 못 치겠다", "밴 파티 ㅋㅋ", "방장 오늘 예민함", "나 나갈래 ㅋㅋ", "채팅 치기 겁나네", "숙청 들어갔다 ㄷㄷ", "다음은 나인가"],
  // 밴 풀어달라는 말은 밴하고 한참 뒤에, 무슨 일인지 짚으면서 (2026-12-01: 밴 2분 뒤 뜬금없이 나오던 문제)
  plea: ["아까 밴당한 {n}님 풀어주면 안 돼요? ㅠㅠ", "{n}님 아까 그냥 장난친 거였는데 ㅠ 밴 풀어주세요", "{n} 제 친군데 밴 풀어주세요 ㅠㅠ", "{n}님 반성 많이 했대요 ㅠ 풀어주세요", "{n}님 없으니까 채팅 허전해요 ㅠ 풀어주세요", "방장 아까 {n}님 밴한 거 너무했다 ㅠ 풀어줘요", "{n}님 디코에서 울고 있대요 ㅋㅋ 풀어주세요"],
  pleaRegular: ["{n}님 매일 오던 분인데 밴 풀어주세요 ㅠㅠ", "단골 {n}님 밴 풀어주세요 ㅠ 방장 섭섭하대요", "{n}님 없으니까 방송 이상해요 ㅠ 풀어줘요"],
  pleaAlt: ["저 {n}인데요 ㅠㅠ 밴 풀어주세요", "반성했어요 ㅠ 밴 풀어주세요", "부계로 와서 죄송한데 밴 풀어주세요 ㅠㅠ"],
  pleaAgree: ["ㅇㅈ 풀어줘요", "풀어줘라 ㅋㅋ", "저도 찬성 ㅠ", "한 번만 봐줘요", "풀어주자 ㅋㅋ"],
  pleaDisagree: ["ㄴㄴ 밴 유지", "그냥 둬요 ㅋㅋ", "그럴 만했음", "방장 마음이지 ㅋㅋ"],
};
const TV_BAN = {
  timeoutDefaultMin: 10,
  altChance: 0.35, // 밴 1번에 부계로 돌아올 확률
  altDelayMin: [10, 40],
  tyrantWindowMs: 600000, // 10분
  tyrantCount: 3, // 이 안에 이만큼 밴하면 역효과
  pleaGapMs: 1200000, // 밴 풀어달라는 부탁은 20분에 한 번 이하
  pleaChancePerMin: 0.06,
  pleaMinAfterMs: 1200000, // 밴하고 최소 20분은 지나야
  pleaWeight: { regular: 3, innocent: 2, justice: 0.3 }, // 억울해 보일수록 부탁이 잘 나옴
};

function tvBanList(player) {
  try {
    let s = String(player.persistentData.getString("tvBans") || "");
    return s ? JSON.parse(s) : [];
  } catch (err) {
    return [];
  }
}

function tvBanSave(player, list) {
  player.persistentData.putString("tvBans", JSON.stringify(list.slice(-500)));
}

function tvIsBanned(player, name) {
  let mem = tvMem(player);
  let to = mem.timeouts && mem.timeouts[String(name)];
  if (to && tvNow() < to) return true;
  if (!mem.banSet) {
    mem.banSet = {};
    tvBanList(player).forEach((n) => (mem.banSet[n] = 1));
  }
  return !!mem.banSet[String(name)];
}

// 최근 채팅에서 이름 찾기 (정확히 같은 이름 우선, 없으면 앞부분이 같은 이름 중 가장 최근)
function tvBanFind(player, typed) {
  let chat = tvMem(player).chat || [];
  let names = [];
  for (let i = chat.length - 1; i >= 0; i--) {
    let n = String(chat[i].name || "");
    if (!n || n.indexOf("[") == 0) continue;
    if (names.indexOf(n) < 0) names.push(n);
  }
  // 방금 질문에 답한 사람도 찾을 수 있게 (채팅이 빨리 흘러가도 "그 구라쟁이" 밴 가능, streamQna.js)
  let qa = tvMem(player).qaRoles || {};
  Object.keys(qa).forEach((n) => {
    if (names.indexOf(n) < 0) names.push(n);
  });
  if (names.indexOf(typed) >= 0) return typed;
  let hit = names.filter((n) => n.indexOf(typed) == 0);
  if (hit.length) return hit[0];
  hit = names.filter((n) => n.indexOf(typed) >= 0);
  return hit.length ? hit[0] : null;
}

function tvBanSay(player, text, color) {
  player.server.runCommandSilent(`tellraw ${tvName(player)} ${tvJson([{ text: "[방송] ", color: "#FF5555" }, { text: text, color: color || "#AAAAAA" }])}`);
}

// 채팅이 밴 명령이면 처리하고 true
function tvBanCommand(player, msg) {
  let tm = String(msg).trim().match(/^(타임아웃|채금|채팅 ?금지)\s+(\S+)(?:\s+([0-9]{1,3})\s*분?)?$/);
  if (tm) return tvTimeoutCommand(player, tm[2].replace(/^@/, ""), tm[3] ? Number(tm[3]) : TV_BAN.timeoutDefaultMin);
  let m = String(msg).trim().match(/^(밴|강퇴|언밴|밴해제|밴 해제)\s+(.+)$/);
  if (!m) return false;
  let unban = m[1] != "밴" && m[1] != "강퇴";
  let typed = m[2].trim().replace(/^@/, "");
  let mem = tvMem(player);
  let now = tvNow();
  let list = tvBanList(player);
  if (unban) {
    let name = list.indexOf(typed) >= 0 ? typed : list.filter((n) => n.indexOf(typed) == 0)[0];
    if (!name) {
      tvBanSay(player, `밴 목록에 '${typed}'이(가) 없어요.`);
      return true;
    }
    list = list.filter((n) => n != name);
    tvBanSave(player, list);
    mem.banSet = null;
    mem.queue.push({ at: now + 300, name: "[매니저]", color: "#55FF55", msg: `${name}님의 밴이 풀렸어요` });
    let v = tvPickViewer(player);
    mem.queue.push({ at: now + 1500 + Math.random() * 2000, name: v.name, color: v.color, msg: tvRand(global.TV_BAN_LINES.unban) });
    if (Math.random() < 0.6) {
      mem.queue.push({ at: now + 4000 + Math.random() * 4000, name: name, color: back0(player, name), msg: tvRand(global.TV_BAN_LINES.unbanSelf) });
    }
    return true;
  }
  let name = tvBanFind(player, typed);
  if (!name) {
    tvBanSay(player, `최근 채팅에서 '${typed}'을(를) 못 찾았어요. 채팅에 나온 닉네임으로 쳐 주세요.`);
    return true;
  }
  if (tvIsBanned(player, name)) {
    tvBanSay(player, `${name}님은 이미 밴 되어 있어요.`);
    return true;
  }
  // 반응 종류: 단골 / 방금 놀리던 사람 / 멀쩡한 사람
  let regular = typeof tvRegGet == "function" && !!tvRegGet(player)[name];
  let last = (mem.chat || []).filter((l) => l.name == name).slice(-3).map((l) => String(l.msg)).join(" ");
  // 놀리던 사람인지: ㅋ만으로는 판단 안 함 (2026-12-01 "ㅋㅋ 귀엽다"도 정의구현 되던 문제)
  let teaseSet = {};
  ((global.TV_PERSONA_LINES && global.TV_PERSONA_LINES.tease) || []).forEach((l) => (teaseSet[String(l)] = 1));
  let teasing = /못함|못하|노잼|실력|이슈|발컨|뭐함|ㅉ|억까|구걸|거지|별로|답답|한심|노답|고집|접어|감 잃|손 안 풀|훈수/.test(last) || (mem.chat || []).filter((l) => l.name == name).slice(-3).some((l) => teaseSet[String(l.msg)]);
  // 방금 게임 질문에 가짜로 답한 사람이면 정의구현, 진짜로 답한 사람이면 억울 (streamQna.js)
  let qaRole = typeof tvQnaRole == "function" ? tvQnaRole(player, name) : null;
  if (qaRole == "fake") teasing = true;
  if (qaRole == "true") teasing = false;
  list.push(name);
  tvBanSave(player, list);
  mem.banSet = null;
  let bi = mem.banInfo || (mem.banInfo = {});
  bi[name] = { at: now, kind: regular ? "regular" : teasing ? "justice" : "innocent" };
  // 큐에 남아 있던 그 사람 말은 지움
  mem.queue = (mem.queue || []).filter((q) => q.name != name);
  mem.queue.push({ at: now + 300, name: "[매니저]", color: "#55FF55", msg: `${name}님이 밴 되었습니다` });
  let pool = regular ? global.TV_BAN_LINES.regular : teasing ? global.TV_BAN_LINES.justice : global.TV_BAN_LINES.innocent;
  if (qaRole == "fake") mem.queue.push({ at: now + 1500, name: tvPickViewer(player).name, color: "#CCCCCC", msg: tvRand(["구라쟁이 처단 ㅋㅋ", "거짓말하더니 ㅋㅋ", "낚시꾼 퇴장 ㅋㅋ", "역시 구라였네"]) });
  if (qaRole == "true") mem.queue.push({ at: now + 1500, name: tvPickViewer(player).name, color: "#CCCCCC", msg: tvRand(["그분 맞는 말 했는데 ㅋㅋ", "정답 말한 사람을 밴하네 ㅋㅋ", "진짜 알려 준 사람인데 ㅠ"]) });
  let n = 2 + (typeof tvCrowdTier == "function" ? tvCrowdTier(player) : 0) + (regular ? 2 : 0);
  let used = {};
  for (let i = 0; i < n; i++) {
    let l = tvRand(pool);
    for (let k = 0; k < 4 && used[l]; k++) l = tvRand(pool);
    used[l] = 1;
    let v = tvPickViewer(player);
    mem.queue.push({ at: now + 1200 + Math.random() * 4000, name: v.name, color: v.color, msg: l });
  }
  // 멀쩡한 사람·단골을 밴하면 분위기가 조금 식음, 놀리던 사람이면 오히려 조금 오름
  if (regular) tvChange(player, -5, 0, `단골 ${name} 밴`);
  else if (teasing) tvChange(player, 2, 0, `${name} 밴 (정의구현)`);
  else tvChange(player, -2, 0, `${name} 밴`);
  // 연속 밴 역효과
  mem.banTimes = (mem.banTimes || []).filter((t) => now - t < TV_BAN.tyrantWindowMs);
  mem.banTimes.push(now);
  if (mem.banTimes.length >= TV_BAN.tyrantCount) {
    tvBanReact(player, global.TV_BAN_LINES.tyrant, {}, 3, 5000);
    tvChange(player, -8, -1, `연속 밴 ${mem.banTimes.length}명 (독재 방송)`);
  }
  // 가끔 부계정으로 돌아옴
  if (!String(name).match(/2$|부계|_2$/) && Math.random() < TV_BAN.altChance) {
    let d = TV_BAN.altDelayMin;
    let alts = mem.altReturns || (mem.altReturns = []);
    alts.push({ at: now + (d[0] + Math.random() * (d[1] - d[0])) * 60000, n: name, color: back0(player, name) });
  }
  return true;
}

function back0(player, name) {
  try {
    let v = tvViewerByName(name);
    return v && v.color ? v.color : "#AAAAAA";
  } catch (err) {
    return "#AAAAAA";
  }
}

function tvBanReact(player, pool, vars, n, delay) {
  let mem = tvMem(player);
  let left = pool.slice();
  for (let i = 0; i < n && left.length; i++) {
    let v = tvPickViewer(player);
    let line = left.splice(Math.floor(Math.random() * left.length), 1)[0];
    mem.queue.push({ at: tvNow() + (delay || 1200) + Math.random() * 4000 + i * 500, name: v.name, color: v.color, msg: tvFill(line, vars || {}) });
  }
}

// 타임아웃: N분 동안만 못 나옴
function tvTimeoutCommand(player, typed, min) {
  let mem = tvMem(player);
  let name = tvBanFind(player, typed);
  if (!name) {
    tvBanSay(player, `최근 채팅에서 '${typed}'을(를) 못 찾았어요.`);
    return true;
  }
  min = Math.max(1, Math.min(120, Math.round(min) || TV_BAN.timeoutDefaultMin));
  let to = mem.timeouts || (mem.timeouts = {});
  to[name] = tvNow() + min * 60000;
  mem.queue = (mem.queue || []).filter((q) => q.name != name);
  mem.queue.push({ at: tvNow() + 300, name: "[매니저]", color: "#55FF55", msg: `${name}님 ${min}분 타임아웃` });
  tvBanReact(player, global.TV_BAN_LINES.timeout, { m: min }, 2 + (typeof tvCrowdTier == "function" ? tvCrowdTier(player) : 0), 1200);
  return true;
}

// 1분마다: 타임아웃 풀림, 부계 복귀, 밴 풀어달라는 부탁
function tvBanMinute(player) {
  let mem = tvMem(player);
  let now = tvNow();
  // 타임아웃 끝난 사람 돌아옴
  let to = mem.timeouts || {};
  Object.keys(to).forEach((n) => {
    if (now < to[n]) return;
    delete to[n];
    mem.banSet = null;
    mem.queue.push({ at: now + 1000 + Math.random() * 5000, name: n, color: back0(player, n), msg: tvRand(global.TV_BAN_LINES.timeoutBack) });
    if (Math.random() < 0.7) tvBanReact(player, global.TV_BAN_LINES.timeoutBackReact, {}, 1, 6000);
  });
  // 부계 복귀 (원래 이름이 아직 밴 상태일 때만)
  let alts = mem.altReturns || [];
  for (let i = alts.length - 1; i >= 0; i--) {
    if (now < alts[i].at) continue;
    let a = alts.splice(i, 1)[0];
    if (tvBanList(player).indexOf(a.n) < 0) continue;
    let alt = tvRand([a.n + "2", a.n + "_2", a.n + "부계", "부계" + a.n, "새" + a.n, a.n + "ㅋ"]);
    if (tvIsBanned(player, alt)) continue;
    mem.queue.push({ at: now + 2000, name: alt, color: a.color, msg: tvRand(global.TV_BAN_LINES.altSay) });
    if (mem.banInfo && mem.banInfo[a.n]) mem.banInfo[a.n].alt = { name: alt, color: a.color, at: now };
    if (Math.random() < 0.6) mem.queue.push({ at: now + 30000 + Math.random() * 60000, name: alt, color: a.color, msg: tvRand(["ㅋㅋ", "ㅎㅎ", "오", "재밌다", "아 들켰나", "ㅋㅋㅋ 아님"]) });
    tvBanReact(player, global.TV_BAN_LINES.altReact, { a: alt, n: a.n }, 2, 6000);
    break;
  }
  // 밴 풀어달라는 부탁: 이번 방송에서 밴하고 20분 넘게 지난 사람, 한 사람에 한 번만
  if (now - (mem.pleaAt || 0) < TV_BAN.pleaGapMs) return;
  let bi = mem.banInfo || {};
  let banned = tvBanList(player);
  let cands = Object.keys(bi).filter((n) => banned.indexOf(n) >= 0 && !bi[n].pleaded && now - bi[n].at >= TV_BAN.pleaMinAfterMs);
  if (!cands.length) return;
  let total = 0;
  cands.forEach((n) => (total += TV_BAN.pleaWeight[bi[n].kind] || 1));
  if (Math.random() >= TV_BAN.pleaChancePerMin * Math.min(3, total)) return;
  let r = Math.random() * total;
  let target = cands[cands.length - 1];
  for (let i = 0; i < cands.length; i++) {
    r -= TV_BAN.pleaWeight[bi[cands[i]].kind] || 1;
    if (r <= 0) {
      target = cands[i];
      break;
    }
  }
  bi[target].pleaded = now;
  mem.pleaAt = now;
  let info = bi[target];
  if (info.alt && now - info.alt.at < 1800000 && Math.random() < 0.5) {
    // 부계로 돌아온 본인이 직접 부탁
    mem.queue.push({ at: now + 800, name: info.alt.name, color: info.alt.color, msg: tvFill(tvRand(global.TV_BAN_LINES.pleaAlt), { n: target }) });
  } else {
    tvBanReact(player, info.kind == "regular" && Math.random() < 0.6 ? global.TV_BAN_LINES.pleaRegular : global.TV_BAN_LINES.plea, { n: target }, 1, 500);
  }
  let agree = info.kind == "justice" ? 0.3 : 0.65;
  if (Math.random() < 0.7) tvBanReact(player, Math.random() < agree ? global.TV_BAN_LINES.pleaAgree : global.TV_BAN_LINES.pleaDisagree, {}, 1 + Math.floor(Math.random() * 2), 5000);
}

PlayerEvents.tick((e) => {
  let p = e.player;
  if (p.age % 1200 != 600 || p.isFake()) return;
  try {
    if (!tvIsOn(p)) return;
    if (typeof tvIsSpectator == "function" && tvIsSpectator(p)) return;
    tvBanMinute(p);
  } catch (err) {
    console.error(`[TheValley] ban tick error: ${err}`);
  }
});
