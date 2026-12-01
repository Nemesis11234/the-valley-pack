// priority: 6
// The Valley 방송: 시청자 조련 (2026-12-01)
// 스트리머가 방송 채팅에 말로 시청자 문화를 만들어 감. 방송(플레이어)마다 따로 저장
//  1. 애칭    "앞으로 너희는 감자들이다" / "애칭 감자"            → 시청자가 스스로를 그 이름으로 부름   (취소: "애칭 취소")
//  2. 인사    "인사는 ㅂㅇㅂㅇ로 해" / "구호 ㅂㅇㅂㅇ"              → 인사가 점점 그 말로 바뀜            (취소: "인사 취소")
//  3. 약속    "다이아 캐면 ㅊㅋ 쳐줘", "죽으면 F 쳐"               → 그 일이 생기면 채팅이 그 말로 도배   (취소: "약속 취소")
//  4. 규칙    "훈수 금지", "도배 금지"                             → 그런 채팅이 확 줄고, 어기면 서로 잡음 (해제: "훈수 허용")
//  5. 칭찬    방금 나온 채팅에 "그 드립 좋다", "ㅋㅋ 인정"          → 그 말이 이 방송의 밈이 돼서 가끔 다시 나옴
//     혼내기  "그 말 하지 마", "그 드립 그만"                       → 그 말은 이 방송에서 다시 안 나옴
// 선물(아이템)·후원 확률은 조련으로 바뀌지 않음 (그건 streamRequests.js 규칙 그대로)
// 저장: persistentData.tvTrain (JSON 문자열)
// 주의: 이 Rhino는 블록({ }) 안의 const를 오류로 처리함. let만.

const TV_TRAIN = {
  adoptMs: 7200000, // 애칭·인사가 시청자 대부분에게 퍼지기까지 (처음 30% → 2시간 뒤 90%)
  ruleKeep: 0.1, // 금지된 종류의 채팅이 그래도 나오는 비율 (나오면 다른 시청자가 잡음)
  memeChancePerMin: 0.25, // 밈이 있을 때 1분마다 누가 밈을 칠 확률
  maxMemes: 15,
  maxCalls: 8,
  // 약속에 쓸 수 있는 일 (말 → 방송 이벤트 종류)
  events: [
    { re: /다이아/, cats: /^diamond/ , name: "다이아" },
    { re: /광석|희귀/, cats: /^(rare_ore|diamond)/, name: "희귀 광석" },
    { re: /죽|사망|뒤지|뒤짐/, cats: /^death/, name: "죽음" },
    { re: /보스/, cats: /^kill_(boss|mini)/, name: "보스 처치" },
    { re: /낚|물고기|월척/, cats: /^fish/, name: "낚시" },
    { re: /강화.*(성공|되)|성공/, cats: /^enhance_(success|saved)/, name: "강화 성공" },
    { re: /터지|파괴|깨지/, cats: /^enhance_break/, name: "강화 파괴" },
    { re: /업적|도전과제/, cats: /^advancement/, name: "업적" },
    { re: /돈|출하|정산|수입/, cats: /^income_big/, name: "큰 수입" },
  ],
  nickLines: ["{n} 출석", "{n} 1 추가요", "오늘도 {n} 모였다", "{n} 단결 ㅋㅋ", "{n}은 웁니다", "{n} 등장", "{n} 여기 있음", "{n} 다 모여라"],
  setLines: {
    nick: ["ㅋㅋ {n} 접수", "이제 우리 {n}임?", "{n} 인정", "{n} ㅋㅋㅋ", "{n} 좋다"],
    greet: ["{g}", "{g} ㅋㅋ", "인사 {g} 확정", "{g} {g}"],
    call: ["ㅇㅋ {w} 대기", "{w} 준비 완료 ㅋㅋ", "{w} 칠 준비됨", "ㅋㅋ {what} 하면 {w}"],
    rule: ["{r} 금지래요 다들", "넵 {r} 안 함", "{r}충 긴장해라 ㅋㅋ", "ㅇㅋ 조용히 볼게요"],
    like: ["ㅋㅋㅋ 방장 픽", "{x} 밈 됐다 ㅋㅋ", "방장한테 칭찬받음 ㄷㄷ", "ㅋㅋ 이제 이거 국룰"],
    dislike: ["넵 ㅠ", "그 말 금지 ㅋㅋ", "방장 정색함 ㄷㄷ", "ㅋㅋ 혼났다"],
    ruleBreak: ["훈수 금지라니까요 ㅋㅋ", "@{x} 훈수 금지임 ㅋㅋ", "훈수충 검거", "방장이 훈수 하지 말랬음"],
    spamBreak: ["도배 금지래요", "@{x} 도배 ㄴㄴ", "도배하지 마요 ㅋㅋ"],
  },
};

function tvTrainGet(player) {
  let pd = tvData(player);
  let t = null;
  try {
    t = JSON.parse(String(pd.tvTrain || "{}"));
  } catch (err) {
    t = {};
  }
  if (!t || typeof t != "object") t = {};
  if (!t.calls) t.calls = [];
  if (!t.rules) t.rules = {};
  if (!t.memes) t.memes = [];
  if (!t.bad) t.bad = {};
  return t;
}
function tvTrainSave(player, t) {
  tvData(player).tvTrain = JSON.stringify(t);
}
function tvTrainNorm(m) {
  return String(m).replace(/[\s!?.~ㅋㅎ,]+/g, "");
}
function tvTrainClean(s) {
  return String(s)
    .replace(/[^가-힣ㄱ-ㅎㅏ-ㅣA-Za-z0-9 ]/g, "")
    .trim()
    .substring(0, 12);
}
// 퍼진 정도 (0.3 → 0.9)
function tvTrainAdopt(at) {
  let k = Math.min(1, Math.max(0, (tvNow() - (Number(at) || 0)) / TV_TRAIN.adoptMs));
  return 0.3 + 0.6 * k;
}
function tvTrainReact(player, pool, vars, n) {
  let mem = tvMem(player);
  let left = pool.slice();
  for (let i = 0; i < (n || 2) && left.length; i++) {
    let v = tvPickViewer(player);
    let k = Math.floor(Math.random() * left.length);
    let line = left.splice(k, 1)[0]; // 같은 말 두 번 안 나오게
    mem.queue.push({ at: tvNow() + 1200 + Math.random() * 3500 + i * 600, name: v.name, color: v.color, msg: tvFill(line, vars || {}) });
  }
}
// 금지 규칙에 걸리는 채팅인지 미리 모아 둠
let tvTrainCoachSet = null;
function tvTrainIsCoach(msg) {
  if (!tvTrainCoachSet) {
    tvTrainCoachSet = {};
    let add = (arr) => (arr || []).forEach((l) => (tvTrainCoachSet[tvTrainNorm(l)] = 1));
    try {
      add(global.TV_PERSONA_LINES.coach);
      add(global.TV_PERSONA_LINES.info);
      Object.keys(global.TV_PERSONA_SIT || {}).forEach((k) => {
        add(global.TV_PERSONA_SIT[k].coach);
        add(global.TV_PERSONA_SIT[k].info);
      });
      (global.TV_DEBATES || []).forEach((d) => add([d.wrong]));
    } catch (err) {
      // 무시
    }
  }
  return !!tvTrainCoachSet[tvTrainNorm(msg)];
}

// ───────────── 스트리머 말 알아듣기 (streamRequests.js의 tvStreamerAsk가 먼저 부름) ─────────────
function tvTrainCommand(player, m) {
  let t = tvTrainGet(player);
  let now = tvNow();
  let mm;
  // 취소·해제
  if (/^애칭 ?(취소|삭제|없애)/.test(m)) {
    delete t.nick;
    tvTrainSave(player, t);
    tvTrainReact(player, ["애칭 없어졌다 ㅠ", "우리 이름 뺏김 ㅋㅋ"], {}, 1);
    return true;
  }
  if (/^(인사|구호) ?(취소|원래대로|삭제)/.test(m)) {
    delete t.greet;
    tvTrainSave(player, t);
    tvTrainReact(player, ["ㅎㅇ로 돌아감 ㅋㅋ", "ㅇㅋ 원래대로"], {}, 1);
    return true;
  }
  if (/^약속 ?(취소|다 ?취소|삭제|초기화)/.test(m)) {
    t.calls = [];
    tvTrainSave(player, t);
    tvTrainReact(player, ["약속 다 취소 ㅋㅋ", "ㅇㅋ"], {}, 1);
    return true;
  }
  if ((mm = m.match(/(훈수|도배)\s*(허용|해제|풀어|해도 ?돼)/))) {
    delete t.rules[mm[1] == "훈수" ? "coach" : "spam"];
    tvTrainSave(player, t);
    tvTrainReact(player, mm[1] == "훈수" ? ["훈수 풀렸다 ㅋㅋ", "드디어 말할 수 있다"] : ["ㅋㅋㅋㅋㅋㅋㅋㅋㅋㅋ", "도배 해제 ㅋㅋㅋㅋ"], {}, 2);
    return true;
  }
  // 4. 규칙
  if ((mm = m.match(/(훈수|도배)\s*(금지|하지 ?마|ㄴㄴ|그만)/))) {
    t.rules[mm[1] == "훈수" ? "coach" : "spam"] = now;
    tvTrainSave(player, t);
    tvPushChat(player, "[매니저]", "#4FC3F7", `채팅 규칙: ${mm[1]} 금지`, true);
    tvTrainReact(player, TV_TRAIN.setLines.rule, { r: mm[1] }, 2);
    return true;
  }
  // 1. 애칭
  mm = m.match(/^(?:앞으로|이제(?:부터)?)?\s*(?:너희|니들|여러분|시청자(?:들|분들)?)\s*(?:은|는)\s*(?:앞으로|이제(?:부터)?)?\s*(.{1,12}?)\s*(?:들이다|들이야|이다|이야|다|야|임)\s*[!.~ㅋ]*$/) || m.match(/^애칭\s+(.{1,12})$/);
  if (mm) {
    let n = tvTrainClean(mm[1]).replace(/들$/, "");
    // "너희는 진짜 최고야" 같은 칭찬은 애칭이 아님
    if (n.length >= 1 && n.length <= 8 && !/진짜|정말|너무|최고|짱|천재|고마|사랑|대단|착하|귀엽|웃기|미쳤|레전드|바보|멍청|뭐|누구|왜|어디|오늘/.test(n)) {
      t.nick = { n: n, at: now };
      tvTrainSave(player, t);
      tvTrainReact(player, TV_TRAIN.setLines.nick, { n: n + "들" }, 3);
      return true;
    }
  }
  // 2. 인사
  mm = m.match(/(?:인사|인사말)(?:는|은)?\s*(.{1,10}?)\s*(?:으로|로)\s*(?:해|하자|통일|ㄱ|가자|정함)/) || m.match(/^(?:구호|인사)\s+(.{1,10})$/);
  if (mm) {
    let g = tvTrainClean(mm[1]);
    if (g.length >= 1) {
      t.greet = { g: g, at: now };
      tvTrainSave(player, t);
      tvTrainReact(player, TV_TRAIN.setLines.greet, { g: g }, 4);
      return true;
    }
  }
  // 3. 약속: "다이아 캐면 ㅊㅋ 쳐줘"
  mm = m.match(/^(.{0,12}?)\s*(?:하면|캐면|잡으면|죽으면|낚으면|나오면|뜨면|터지면|되면|깨면|성공하면|받으면)\s*(.{1,10}?)\s*(?:쳐줘|쳐|쳐라|해줘|ㄱ|가자|쳐 ?주세요)\s*[!.~ㅋ]*$/);
  if (mm) {
    let whole = m;
    let ev = TV_TRAIN.events.filter((e) => e.re.test(whole))[0];
    let w = tvTrainClean(mm[2]);
    if (ev && w) {
      t.calls = t.calls.filter((c) => c.name != ev.name);
      t.calls.push({ name: ev.name, w: w, at: now });
      if (t.calls.length > TV_TRAIN.maxCalls) t.calls.shift();
      tvTrainSave(player, t);
      tvTrainReact(player, TV_TRAIN.setLines.call, { w: w, what: ev.name }, 2);
      return true;
    }
  }
  // 5. 칭찬·혼내기: 방금(25초 안) 나온 시청자 채팅 대상
  let praise = /(그|이|방금|저)\s*(드립|말|채팅|거)\s*(좋다|좋네|굿|웃기네|최고|인정)|^ㅋ*\s*(인정|ㅇㅈ|굿|좋다)\s*ㅋ*$|^@\S+\s*(굿|인정|좋다|ㅋㅋ+)$/;
  let scold = /(그|이|방금|저)\s*(드립|말|채팅|거)\s*(하지\s*마|그만|노잼|별로|금지)|(하지\s*마|그만해)\s*(그거|그 말)/;
  if (praise.test(m) || scold.test(m)) {
    let target = null;
    let at = m.match(/^@(\S+)/);
    let mem = tvMem(player);
    let chat = mem.chat || [];
    for (let i = chat.length - 1; i >= 0 && !target; i--) {
      let c = chat[i];
      if (now - (Number(c.t) || now) > 25000) break;
      if (c.gold || String(c.name).indexOf("[") == 0 || !tvTrainNorm(c.msg)) continue; // ㅋㅋㅋ만 있는 줄은 건너뜀
      if (at && String(c.name).indexOf(at[1]) != 0) continue;
      target = c;
    }
    if (!target) return false;
    let key = tvTrainNorm(target.msg);
    if (!key) return false;
    if (scold.test(m)) {
      t.bad[key] = now;
      t.memes = t.memes.filter((x) => tvTrainNorm(x) != key);
      tvTrainSave(player, t);
      tvTrainReact(player, TV_TRAIN.setLines.dislike, {}, 1);
    } else {
      if (t.memes.indexOf(String(target.msg)) < 0) t.memes.push(String(target.msg));
      if (t.memes.length > TV_TRAIN.maxMemes) t.memes.shift();
      delete t.bad[key];
      tvTrainSave(player, t);
      tvTrainReact(player, TV_TRAIN.setLines.like, { x: String(target.msg).substring(0, 10) }, 2);
    }
    return true;
  }
  return false;
}

// ───────────── 채팅에 반영 (stream.js의 tvPushChat이 시청자 채팅마다 부름) ─────────────
// 바꾼 말을 돌려줌. null이면 이 채팅은 안 나옴
function tvTrainFilter(player, name, msg) {
  let t = tvTrainGet(player);
  let key = tvTrainNorm(msg);
  // 혼난 말은 다시 안 나옴
  if (t.bad[key]) return null;
  // 훈수 금지: 대부분 안 나오고, 가끔 나오면 다른 시청자가 잡음
  if (t.rules.coach && tvTrainIsCoach(msg)) {
    if (Math.random() >= TV_TRAIN.ruleKeep) return null;
    tvTrainReact(player, TV_TRAIN.setLines.ruleBreak, { x: name }, 1);
  }
  // 도배 금지: ㅋㅋㅋ·ㄷㄷㄷ·??? 같은 짧은 도배가 확 줄어듦
  if (t.rules.spam && /^[ㅋㄷㅎ?!ㅠ]{4,}$|^(와|오)+$/.test(String(msg).replace(/\s/g, ""))) {
    if (Math.random() >= 0.3) return null;
    if (Math.random() < 0.3) tvTrainReact(player, TV_TRAIN.setLines.spamBreak, { x: name }, 1);
  }
  // 인사: 퍼진 만큼 ㅎㅇ·하이·안녕을 정한 인사로
  if (t.greet && /^(ㅎㅇ|하이|안녕|ㅎㅇㅎㅇ|하이하이|안녕하세요|ㅎㅇ요|하이요)/.test(String(msg)) && Math.random() < tvTrainAdopt(t.greet.at)) {
    return t.nick && Math.random() < 0.4 ? `${t.greet.g} ${t.nick.n} 왔어요` : t.greet.g;
  }
  return msg;
}

// 1분마다: 애칭 부르기·밈 치기
function tvTrainMinute(player) {
  let t = tvTrainGet(player);
  let mem = tvMem(player);
  if (t.nick && Math.random() < 0.2 * tvTrainAdopt(t.nick.at)) {
    let v = tvPickViewer(player);
    mem.queue.push({ at: tvNow() + Math.random() * 20000, name: v.name, color: v.color, msg: tvFill(tvRand(TV_TRAIN.nickLines), { n: t.nick.n }) });
  }
  if (t.memes.length && Math.random() < TV_TRAIN.memeChancePerMin) {
    let v = tvPickViewer(player);
    let line = tvRand(t.memes);
    mem.queue.push({ at: tvNow() + Math.random() * 20000, name: v.name, color: v.color, msg: typeof tvVary == "function" && Math.random() < 0.5 ? tvVary(line) : line });
  }
}

// 방송 이벤트가 생기면 약속한 말로 도배 (stream.js의 tvEvent가 부름)
function tvTrainOnEvent(player, category) {
  if (!category) return;
  let t = tvTrainGet(player);
  let c = null;
  for (let i = 0; i < t.calls.length && !c; i++) {
    let ev = TV_TRAIN.events.filter((e) => e.name == t.calls[i].name)[0];
    if (ev && ev.cats.test(String(category))) c = t.calls[i];
  }
  if (!c) return;
  let mem = tvMem(player);
  let n = 4 + Math.floor(Math.random() * 4);
  for (let i = 0; i < n; i++) {
    let v = tvPickViewer(player);
    let w = c.w;
    if (Math.random() < 0.3) w = w + " " + w;
    else if (Math.random() < 0.3) w = w + "!!";
    mem.queue.push({ at: tvNow() + 600 + i * 450 + Math.random() * 600, name: v.name, color: v.color, msg: w });
  }
}

// /방송 통계에 한 줄
function tvTrainStatusLine(player) {
  let t = tvTrainGet(player);
  let parts = [];
  if (t.nick) parts.push(`애칭 §e${t.nick.n}들§f`);
  if (t.greet) parts.push(`인사 §e${t.greet.g}§f`);
  if (t.calls.length) parts.push(`약속 ${t.calls.map((c) => `${c.name}→${c.w}`).join(", ")}`);
  let r = [];
  if (t.rules.coach) r.push("훈수");
  if (t.rules.spam) r.push("도배");
  if (r.length) parts.push(`금지 ${r.join("·")}`);
  if (t.memes.length) parts.push(`밈 ${t.memes.length}개`);
  let bad = Object.keys(t.bad).length;
  if (bad) parts.push(`금지된 말 ${bad}개`);
  return parts.length ? `§f조련: ${parts.join(" · ")}` : "";
}

PlayerEvents.tick((e) => {
  let p = e.player;
  if (p.age % 1200 != 0 || p.isFake()) return;
  try {
    if (!tvIsOn(p)) return;
    if (typeof tvIsSpectator == "function" && tvIsSpectator(p)) return;
    tvTrainMinute(p);
  } catch (err) {
    console.error(`[TheValley] train error: ${err}`);
  }
});
