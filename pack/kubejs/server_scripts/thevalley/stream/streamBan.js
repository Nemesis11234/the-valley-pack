// priority: 6
// The Valley 방송: 시청자 밴
//  - 스트리머가 채팅에 "밴 닉네임" (또는 "강퇴 닉네임") → 그 시청자는 다시 방송에 안 나옴
//  - "언밴 닉네임" → 다시 나올 수 있음
//  - 닉네임은 최근 채팅에 나온 이름에서 찾음 (앞부분만 쳐도 됨: "밴 감자" → 감자러버)
//  - 시청자 반응: 방금 놀리던 사람이면 "정의구현", 멀쩡한 사람이면 "왜 밴함??", 단골이면 더 크게
// 저장: player.persistentData.tvBans (JSON 문자열, 이름 목록)
// 주의: 이 Rhino는 블록({ }) 안의 const를 오류로 처리함. let만.

global.TV_BAN_LINES = {
  justice: ["정의구현 ㅋㅋ", "ㅂㅂ ㅋㅋ", "잘 가라 ㅋㅋ", "밴 ㄷㄷ", "말 조심해야겠다", "역시 방장 단호하네", "ㅋㅋㅋ 바로 밴"],
  innocent: ["??? 왜 밴함", "억울하겠다 ㅋㅋ", "아무 말도 안 했는데 ㅋㅋ", "방장 무섭네", "기분파 방장 ㄷㄷ", "나도 밴당할 듯 ㅋㅋ", "밴 사유 공개해라 ㅋㅋ"],
  regular: ["단골을 밴함??", "헐 단골 밴 ㄷㄷ", "방장 미쳤냐 ㅋㅋ", "그분 매일 오던 분인데", "레전드 사건 ㅋㅋ", "단골도 가차없네"],
  unban: ["언밴 ㅋㅋ", "돌아왔다 ㅋㅋ", "방장 마음 약하네", "사면 ㄷㄷ"],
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
  let teasing = /ㅋ|못함|노잼|실력|이슈|발컨|뭐함|ㅉ|억까|구걸|거지|별로/.test(last);
  list.push(name);
  tvBanSave(player, list);
  mem.banSet = null;
  // 큐에 남아 있던 그 사람 말은 지움
  mem.queue = (mem.queue || []).filter((q) => q.name != name);
  mem.queue.push({ at: now + 300, name: "[매니저]", color: "#55FF55", msg: `${name}님이 밴 되었습니다` });
  let pool = regular ? global.TV_BAN_LINES.regular : teasing ? global.TV_BAN_LINES.justice : global.TV_BAN_LINES.innocent;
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
  return true;
}
