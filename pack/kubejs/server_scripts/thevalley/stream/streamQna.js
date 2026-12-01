// priority: 6
// The Valley 방송: 스트리머가 게임 질문을 하면 시청자 여러 명이 답하는데, 누구는 진짜 누구는 가짜 (2026-12-01 재현 요청)
//  - 진짜 답은 퀘스트 책·모드 설정에서 확인한 것만 (아래 표). 가짜는 그럴듯한 틀린 말
//  - 누가 진짜인지 표시 안 함. 말투·확신도 똑같이 섞어서 티 안 나게
//  - 표에 없는 질문은 AI에게 "진짜/가짜 섞어서" 부탁 (AI가 꺼져 있으면 평소 반응)
//  - "누구 말이 맞아?" 하면 가끔 다른 시청자가 진짜 쪽을 짚어 줌
//  - 가짜 답한 사람을 밴하면 정의구현, 진짜 답한 사람을 밴하면 억울 반응 (streamBan.js)
// 주의: 이 Rhino는 블록({ }) 안의 const를 오류로 처리함. let만.

const TV_QNA = {
  rememberMs: 1800000, // 누가 진짜/가짜 말했는지 30분 기억
  revealWithinMs: 300000, // "누가 맞아?"는 질문 5분 안에만
  revealChance: 0.7,
  confuseChance: 0.4,
  sameTopicGapMs: 600000, // 같은 질문 10분 안에 또 하면 "아까 말했잖아" 섞임
};

// q: 질문인지 먼저 확인한 뒤 이 정규식으로 주제 찾음 (위에서부터)
// t: 진짜 (출처: 퀘스트 책 설명, 모드 설정, 이 서버 스크립트), f: 가짜
const TV_QNA_TOPICS = [
  {
    id: "skull_time",
    q: /해골.?광산|스컬/,
    and: /시간|언제|몇 ?시|밤|나와야|쓰러|아침/,
    t: ["게임 시간 밤 12시 넘으면 못 들어감", "새벽 5시 50분까지 안 나오면 쓰러짐", "아침 6시 전에 나와야 됨 5:50까지"],
    f: ["시간 제한 없음 계속 있어도 됨", "해 뜨면 자동으로 밖으로 나와짐", "밤에 들어가야 좋은 거 나옴", "안에선 시간 안 흐름"],
  },
  {
    id: "skull_enter",
    q: /해골.?광산|스컬/,
    and: null,
    t: ["금고 꾸러미 다 채우면 텔레포터 줌", "마을 회관 금고에 돈 내면 해골광산 텔레포터 나옴", "금고 꾸러미 4개 합쳐서 51,200원임", "텔레포터 설치하고 우클릭하면 들어감"],
    f: ["계속 깊이 파다 보면 입구 나옴", "네더에 입구 있음", "대장장이한테 처음부터 팖", "기반암 밑에 있음 ㅋㅋ", "광산 퀘스트 다 깨면 열림"],
  },
  {
    id: "teleporter_lost",
    q: /텔레포터/,
    and: /잃|없어|부서|다시|또/,
    t: ["대장장이한테 다시 살 수 있음", "잃어버리면 대장장이 가셈"],
    f: ["한 번 잃으면 끝임", "퀘스트 리셋하면 또 줌", "해골광산 안에서 다시 주움"],
  },
  {
    id: "mobs",
    q: /몹|몬스터|좀비|크리퍼|스켈|적/,
    and: /어디|안 ?나|왜 ?없|나와|나오|스폰|없어/,
    t: ["지상엔 몹 안 나옴 동굴이랑 해골광산만", "이 팩은 땅 위엔 적 안 나옴", "몹 잡으려면 동굴 가야 됨"],
    f: ["밤 되면 지상에도 나옴", "보름달 뜨면 몰려옴", "난이도 어려움으로 하면 나옴", "비 오는 밤엔 나옴"],
  },
  {
    id: "rain_water",
    q: /비/,
    and: /물|줘야|뿌리/,
    t: ["비 오면 물 안 줘도 됨", "비 오는 날은 물 자동임"],
    f: ["비 와도 물 줘야 됨", "비는 반만 채워 줌", "천둥 칠 때만 물 줌"],
  },
  {
    id: "water_daily",
    q: /물/,
    and: /매일|줘야|안 ?주|안 ?줘|말라|물뿌리개|죽/,
    t: ["매일 줘야 됨 아침 6시에 물 먹고 자람", "땅 마르면 작물 죽을 수도 있음", "옆에 물 있어도 안 촉촉해짐 물뿌리개로 줘야 됨"],
    f: ["옆에 물만 있으면 알아서 됨 바닐라처럼", "한 번 주면 3일 감", "안 줘도 느리게는 자람"],
  },
  {
    id: "money",
    q: /돈|팔|판매|출하|정산/,
    and: /어떻게|어캐|어케|어디|벌|언제|팔아|파는/,
    t: ["배송 상자에 넣으면 아침 6시에 팔림", "배송 상자 넣고 자면 다음 날 아침 정산", "판매 상자 툴팁에 총액 나옴"],
    f: ["주민한테 우클릭해서 팔아야 됨", "상자에 넣으면 바로 돈 들어옴", "밤 12시에 정산됨", "마트 주민한테만 팔 수 있음"],
  },
  {
    id: "bank",
    q: /은행|예금|계좌|ATM/,
    and: null,
    t: ["은행 터미널에 넣으면 됨 은행원 주민이 팖", "은행 터미널은 어디서 열어도 같은 계좌임", "공동 계좌는 은행원 블록이랑 ID 카드로 만듦"],
    f: ["상자에 넣어 두는 게 제일 안전함", "은행 터미널은 설치한 데서만 꺼낼 수 있음", "은행은 이자 하루 10% 줌"],
  },
  {
    id: "gift",
    q: /선물|호감/,
    and: /주민|NPC|엔피씨|어떻게|어캐|어케|뭐|언제/,
    t: ["주민한테 쉬프트 우클릭하면 선물임", "선물은 4일에 한 번만 됨", "EMI에 #주민선물 치면 목록 나옴", "팔 수 있는 건 다 선물 됨"],
    f: ["선물은 매일 줄 수 있음", "바닥에 던져 주면 됨", "아무거나 주면 다 좋아함", "선물은 꽃만 됨"],
  },
  {
    id: "animal",
    q: /동물|가축|닭|소|양|돼지/,
    and: /호감|어떻게|어캐|어케|행복|키우|알|우유/,
    t: ["매일 쓰다듬어 주면 호감도 오름", "손으로 먹이 주면 보너스 있음", "6마리 넘게 좁게 모아 두면 답답해함", "빈손으로 우클릭하면 호감도 보임"],
    f: ["많이 모아 둘수록 좋아함", "먹이는 바닥에 뿌리면 됨", "쓰다듬는 건 아무 효과 없음", "밤에 쓰다듬어야 오름"],
  },
  {
    id: "skill",
    q: /스킬|레벨/,
    and: null,
    t: ["K 누르면 스킬 트리 나옴", "농사 목축 채광 낚시 탐험 다섯 개임", "잘못 찍은 거 되돌리는 방법 퀘스트에 있음"],
    f: ["J 누르면 나옴", "한 번 찍으면 절대 못 바꿈", "스킬은 1분야만 올릴 수 있음"],
  },
  {
    id: "nether",
    q: /네더/,
    and: null,
    t: ["네더에서 불의 석영 구해야 다음 단계 감", "농장 키우려면 네더 재료 필요함"],
    f: ["네더는 안 가도 엔딩 봄", "네더엔 쓸 거 하나도 없음", "네더는 해골광산 깨야 열림"],
  },
  {
    id: "end",
    q: /엔드|엔더 ?드래곤|엔더드래곤/,
    and: null,
    t: ["이 팩엔 엔드 없음", "엔드 대신 해골광산 밑바닥에 비슷한 데 있음"],
    f: ["엔드 가야 엔딩 봄", "엔더 드래곤 잡으면 날개 줌", "엔드는 네더 지나서 감"],
  },
  {
    id: "season",
    q: /겨울|계절|온실/,
    and: /작물|농사|키우|키워|길러|기르|심|자라|온실|뭐/,
    t: ["식료품 저장실 다 채우면 온실 유리 줌", "온실 유리 밑은 계절 상관없이 자람", "사바나 정글은 계속 여름이라 여름 작물 됨"],
    f: ["겨울엔 아무것도 못 키움 쉬어야 됨", "횃불 박으면 겨울에도 자람", "아무 유리나 씌우면 온실 됨"],
  },
  {
    id: "rod",
    q: /낚싯대|낚시대|낚시/,
    and: /어디|어떻게|어캐|어케|구해|사|만들/,
    t: ["첫 낚싯대는 어부 주민이 팖", "어부 주민한테 낚시 용품 다 있음"],
    f: ["낚싯대는 퀘스트로만 줌", "보물 상자에서만 나옴", "낚싯대는 마트에서 팖"],
  },
  {
    id: "fruit",
    q: /과일/,
    and: null,
    t: ["과일나무 묘목은 마트에서 팖", "고급 과일나무는 해골광산 가야 나옴", "가위로 다른 잎 밑에 옮겨 심을 수 있음"],
    f: ["사과 심으면 사과나무 됨", "뼛가루 주면 바로 열림", "과일나무는 겨울에만 열림"],
  },
  {
    id: "enhance",
    q: /강화/,
    and: null,
    t: ["대장장이 작업대 보고 웅크린 채 우클릭", "+10부터는 실패하면 터질 수 있음", "무기랑 방어구만 강화 됨"],
    f: ["모루에서 하는 거임", "곡괭이도 강화 됨", "강화는 실패해도 안 떨어짐", "+5부터 터짐"],
  },
  {
    id: "death",
    q: /죽으면|죽었|사망|죽어도/,
    and: null,
    t: ["죽으면 빚 생기고 경험치도 깎임", "확장팩 쪽은 죽으면 장비까지 날아갈 수 있음", "길드 데스크 가입해 두면 템 회수 가능"],
    f: ["죽어도 아무것도 안 잃음", "인벤 유지라 걱정 없음", "죽으면 돈만 절반 날아감"],
  },
];

const TV_QNA_LINES = {
  sure: ["", "", "", "", "", " ㄹㅇ", " 확실함", " 나 해봄", " 이거 맞음", " 100%", " ㅇㅇ"],
  confuse: ["누구 말이 맞음? ㅋㅋ", "말이 다 다르네 ㅋㅋ", "구라 섞여 있음 조심", "둘 중 하나는 거짓말임", "나도 궁금했는데", "퀘스트 책 보셈 ㅋㅋ", "다들 확신에 차 있네 ㅋㅋ", "누가 낚시하는 거임"],
  again: ["아까 말했잖아요 ㅋㅋ", "방금 물어봤던 거 ㅋㅋ", "또 물어보네 ㅋㅋ"],
  reveal: ["@{n} 이분 말이 맞음", "@{n} 말이 진짜임", "{n}님 말 믿으셈", "@{n} 이게 정답", "나머진 구라고 {n}님이 맞음"],
  revealNone: ["몰라요 ㅋㅋ", "알아서 하셈 ㅋㅋ", "직접 해 보면 알 듯", "퀘스트 책이 정답임"],
};

function tvQnaIsQuestion(m) {
  return /[?？]/.test(m) || /어떻게|어캐|어케|어떡|뭐야|뭐임|뭐지|뭔데|어디|언제|몇|왜|누가|무슨|얼마|되나|됨\?|있나|있음\?|하나요|해야|하냐|가냐|인가|알려|아는 사람|맞아|맞냐|맞음/.test(m);
}

function tvQnaTopic(m) {
  for (let i = 0; i < TV_QNA_TOPICS.length; i++) {
    let t = TV_QNA_TOPICS[i];
    if (t.q.test(m) && (!t.and || t.and.test(m))) return t;
  }
  return null;
}

function tvQnaRole(player, name) {
  let mem = tvMem(player);
  let r = mem.qaRoles && mem.qaRoles[String(name)];
  if (!r || tvNow() - r.at > TV_QNA.rememberMs) return null;
  return r.role;
}

function tvQnaShuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    let j = Math.floor(Math.random() * (i + 1));
    let x = a[i];
    a[i] = a[j];
    a[j] = x;
  }
  return a;
}

function tvQnaPickFrom(pool, n) {
  return tvQnaShuffle(pool.slice()).slice(0, n);
}

// "누구 말이 맞아?" → 가끔 진짜 답한 사람을 짚어 줌
function tvQnaReveal(player, m) {
  let mem = tvMem(player);
  let last = mem.qaLast;
  if (!last || tvNow() - last.at > TV_QNA.revealWithinMs) return false;
  if (!/누구|누가|뭐가|어느/.test(m) || !/맞|진짜|구라|거짓|정답|사실/.test(m)) return false;
  let now = tvNow();
  let v = tvPickViewer(player);
  if (Math.random() < TV_QNA.revealChance && last.truth.length) {
    let who = tvRand(last.truth);
    if (v.name == who) v = tvPickViewer(player);
    mem.queue.push({ at: now + 1500 + Math.random() * 2500, name: v.name, color: v.color, msg: tvFill(tvRand(TV_QNA_LINES.reveal), { n: who }) });
    // 가짜 답했던 사람이 우기거나 인정
    if (last.fake.length && Math.random() < 0.6) {
      let liar = tvRand(last.fake);
      let lv = tvViewerByName ? tvViewerByName(liar) : { name: liar, color: "#CCCCCC" };
      mem.queue.push({ at: now + 5000 + Math.random() * 3000, name: lv.name, color: lv.color, msg: tvRand(["ㅋㅋㅋ 들켰다", "낚시 실패 ㅋㅋ", "아 그거였나 ㅋㅋ", "내 말도 맞는데", "ㅋㅋㅋㅋ 죄송", "장난이었음 ㅋㅋ"]), keep: true });
    }
  } else {
    mem.queue.push({ at: now + 1500 + Math.random() * 2500, name: v.name, color: v.color, msg: tvRand(TV_QNA_LINES.revealNone) });
  }
  return true;
}

// 스트리머 채팅이 게임 질문이면 처리하고 true (streamRequests.js의 tvStreamerAsk가 부름)
function tvQnaAsk(player, m) {
  if (tvQnaReveal(player, m)) return true;
  if (!tvQnaIsQuestion(m)) return false;
  let topic = tvQnaTopic(m);
  let mem = tvMem(player);
  let now = tvNow();
  if (!topic) {
    // 표에 없는 게임 질문: AI에게 진짜/가짜 섞어서 답하게 함 (AI 꺼져 있으면 평소 반응으로)
    if (!/방법|어떻게|어캐|어케|어디|뭐 ?해야|뭐가 ?좋|구해|만들|얻|나와|되나|돼\?/.test(m)) return false;
    return !!(global.tvAiRequest &&
      global.tvAiRequest(player, "chat", m, {
        request: "게임 질문",
        outcome:
          "시청자 여럿이 서로 다른 답을 함. 1~2명은 확실히 아는 진짜 정보(모르면 '정확히는 모름'), 1~2명은 그럴듯하지만 틀린 가짜 정보를 진짜처럼 자신 있게 말함(장난). 누가 진짜인지 밝히거나 '구라'라고 스스로 말하지 않는다. 한 명쯤은 '누구 말이 맞음?'처럼 헷갈려함",
      }));
  }
  mem.qaRoles = mem.qaRoles || {};
  Object.keys(mem.qaRoles).forEach((k) => {
    if (now - mem.qaRoles[k].at > TV_QNA.rememberMs) delete mem.qaRoles[k];
  });
  let tier = typeof tvCrowdTier == "function" ? tvCrowdTier(player) : 0;
  let nTrue = 1 + (Math.random() < 0.4 + tier * 0.1 ? 1 : 0);
  let nFake = 1 + (Math.random() < 0.5 + tier * 0.1 ? 1 : 0);
  let lines = [];
  tvQnaPickFrom(topic.t, nTrue).forEach((l) => lines.push({ role: "true", msg: l }));
  tvQnaPickFrom(topic.f, nFake).forEach((l) => lines.push({ role: "fake", msg: l }));
  tvQnaShuffle(lines);
  let used = {};
  let truth = [], fake = [];
  let delay = 1200;
  let again = mem.qaTopicAt && mem.qaTopicAt[topic.id] && now - mem.qaTopicAt[topic.id] < TV_QNA.sameTopicGapMs;
  if (again) {
    let v0 = tvPickViewer(player);
    mem.queue.push({ at: now + 800, name: v0.name, color: v0.color, msg: tvRand(TV_QNA_LINES.again) });
    used[v0.name] = 1;
  }
  lines.forEach((l) => {
    let v = tvPickViewer(player);
    for (let k = 0; k < 4 && used[v.name]; k++) v = tvPickViewer(player);
    if (used[v.name]) return;
    used[v.name] = 1;
    delay += 900 + Math.random() * 2600;
    mem.queue.push({ at: now + delay, name: v.name, color: v.color, msg: l.msg + tvRand(TV_QNA_LINES.sure), keep: true });
    mem.qaRoles[v.name] = { role: l.role, at: now };
    if (l.role == "true") truth.push(v.name);
    else fake.push(v.name);
  });
  if (Math.random() < TV_QNA.confuseChance) {
    let c = tvPickViewer(player);
    if (!used[c.name]) mem.queue.push({ at: now + delay + 2000 + Math.random() * 2500, name: c.name, color: c.color, msg: tvRand(TV_QNA_LINES.confuse) });
  }
  mem.qaLast = { at: now, topic: topic.id, truth: truth, fake: fake };
  mem.qaTopicAt = mem.qaTopicAt || {};
  mem.qaTopicAt[topic.id] = now;
  if (TV.chatLog) console.info(`[TVCHAT] ${tvName(player)} 질문 "${m}" → ${topic.id} 진짜:${truth.join(",")} 가짜:${fake.join(",")}`);
  return true;
}
