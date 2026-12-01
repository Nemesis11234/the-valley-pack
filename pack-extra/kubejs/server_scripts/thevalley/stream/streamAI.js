// priority: 5
// The Valley 방송 시스템 2단계: AI 시청자 채팅
// KubeJS는 인터넷에 직접 접속할 수 없어서, 서버 폴더의 작은 프로그램(thevalley-ai.jar)이 대신 Claude API를 부른다.
//   KubeJS → thevalley_ai/out.json (요청)  →  thevalley-ai.jar  →  Claude API
//   KubeJS ← thevalley_ai/in.json (답)     ←  thevalley-ai.jar
// thevalley-ai.jar가 꺼져 있거나 API 키가 없거나 한도를 넘으면 자동으로 템플릿 채팅만 쓴다.
// 주의: 이 Rhino는 블록({ }) 안의 const를 오류로 처리함. 블록 안에서는 let만 쓸 것.

const TV_AI = {
  dir: "thevalley_ai",
  enabled: true,
  minGapSec: 10, // 한 사람에게 AI 요청 최소 간격 (시청자가 많으면 5초까지 줄어듦)
  eventMinHype: 15, // 이 이상 화제성인 장면만 AI로 (작은 일은 템플릿)
  idleEverySec: 180, // 조용할 때 AI 잡담 간격
  chatReply: true, // 스트리머가 채팅 치면 AI가 반응
  maxPerHour: 60, // 한 사람당 시간당 최대 AI 호출: 시청자 적을 때 60 → 1,000명 이상 120 (비용 상한). 2026-12-02 40→60 (1.5배)
  aliveSec: 30, // thevalley-ai.jar 신호가 이 시간 안에 있어야 사용
};

const TV_AI_STATE = { seq: 0, outbox: [], dirty: false, lastApplied: 0, status: null, statusReadAt: 0, callbacks: {} };

function tvAiPath(name) {
  return `${TV_AI.dir}/${name}`;
}

function tvAiReadJson(name) {
  try {
    let m = JsonIO.read(tvAiPath(name));
    if (!m) return null;
    // 자바 Map은 null 값을 읽으면 오류가 나서, 순수 JS 객체로 바꿔서 씀
    return JSON.parse(String(JsonIO.toString(JsonIO.of(m))));
  } catch (err) {
    return null;
  }
}

function tvAiAlive() {
  if (!TV_AI.enabled) return false;
  let st = TV_AI_STATE.status;
  if (!st) return false;
  return Date.now() - Number(st.heartbeat || 0) < TV_AI.aliveSec * 1000 && st.ok == true;
}

// kind: event | chat | idle
// ───────────── 화면 상황 (AI가 "보는" 것) ─────────────
// 화면을 직접 보진 않지만, 서버가 아는 플레이어 상태를 글로 넘겨서 상황에 맞게 반응하게 함

function tvAiSafe(fn, fallback) {
  try {
    let v = fn();
    return v == null ? fallback : v;
  } catch (err) {
    return fallback;
  }
}

function tvAiContext(player) {
  let lines = [];
  let level = player.level;
  let dim = String(level.dimension);
  let y = Math.floor(player.y);
  let biomeId = tvAiSafe(() => String(player.block.biomeId), "?");
  let biome = biomeId.replace("minecraft:", "");
  // 한국어 이름으로 (없으면 안 넘김: "pine barrens" 같은 영어가 채팅에 나오지 않게)
  let biomeKo = tvAiSafe(() => tvKo("biome." + biomeId.replace(":", ".")), null);
  let sky = tvAiSafe(() => !!player.block.canSeeSky, true);
  let place = dim == "society:skull_cavern" ? "해골 광산 안" : !sky ? (y < 50 ? "지하 동굴" : "실내/지붕 아래") : "바깥";
  // 평원·숲처럼 흔한 바이옴은 안 넘김 (AI가 "평원이네" 같은 중계를 하지 않게)
  let biomeText = (/plains|forest|river|taiga|meadow|beach/.test(biome) && !/cherry|flower/.test(biome)) || !biomeKo ? "" : `, 바이옴 ${biomeKo}`;
  // 높이 숫자는 넘기지 않고 특별할 때만 말로 (AI가 "Y=93" 같은 말을 하지 않게)
  let height = y < 0 ? ", 아주 깊은 지하" : y > 150 ? ", 아주 높은 곳" : "";
  lines.push(`장소: ${dim.replace("minecraft:", "")}${biomeText}${height}, ${place}`);

  let t = tvAiSafe(() => Number(player.server.overworld().getDayTime()) % 24000, 6000);
  let tod = t < 1000 ? "아침" : t < 6000 ? "오전" : t < 12000 ? "오후" : t < 13800 ? "저녁(해 질 녘)" : t < 22500 ? "밤" : "새벽";
  let weather = tvAiSafe(() => (level.isThundering() ? "천둥번개" : level.isRaining() ? "비" : "맑음"), "맑음");
  let season = tvAiSafe(() => String(global.getSeasonFromLevel(player.server.overworld())), "?");
  lines.push(`시간: ${tod}, 날씨: ${weather}, 계절: ${season}`);
  // 이 모드팩은 지상(높이 50 위)엔 밤에도 적대 몹이 안 나옴 → "밤이라 위험" 같은 말 안 하게
  if (dim == "minecraft:overworld" && y >= 50) lines.push("참고: 이 모드팩은 지상엔 밤에도 적대 몹이 안 나옴(동굴·해골광산에서만). 밤이라 위험하다는 말은 하지 말 것");

  let hp = Math.round(Number(player.health) || 0), maxHp = Math.round(Number(player.maxHealth) || 20);
  let food = tvAiSafe(() => Number(tvG(tvG(player, "foodData", "getFoodData"), "foodLevel", "getFoodLevel")), 20);
  let held = tvAiSafe(() => {
    let st = player.mainHandItem;
    return st.isEmpty() ? "빈손" : tvStackName(st);
  }, "?");
  let vehicle = tvAiSafe(() => {
    let v = tvG(player, "vehicle", "getVehicle");
    return v ? tvEntityName(v) : "";
  }, "");
  // 숫자는 안 넘김 ("배고픔 14인데" 같은 숫자 중계·과한 걱정 방지). 정말 낮을 때만 말로
  let st = [];
  if (hp <= maxHp * 0.3) st.push("체력 아주 낮음");
  else if (hp <= maxHp * 0.5) st.push("체력 절반 이하");
  if (food <= 6) st.push("배고픔 심함(곧 체력 깎임)");
  lines.push(`상태: ${st.length ? st.join(", ") : "괜찮음"}${held == "빈손" || held == "?" ? "" : ", 손에 든 것: " + held}${vehicle ? ", 타고 있는 것: " + vehicle : ""}${player.isCrouching() ? ", 웅크림" : ""}`);

  let near = tvAiSafe(() => {
    let counts = {};
    let players = [];
    level.getEntitiesWithin(player.boundingBox.inflate(16)).forEach((e) => {
      if (e == player || !e.isLiving()) return;
      if (!tvSeen(player, e)) return; // 화면에 보이는 것만 (등 뒤·벽 너머 제외)
      if (e.isPlayer()) {
        players.push(String(e.username));
        return;
      }
      let name = tvEntityName(e);
      // 적·NPC·동물을 구분해서 넘김 (노움=주민처럼 친근한 NPC를 적으로 착각하지 않게)
      let tkey = String(e.type);
      let kind = e.isMonster() ? "적" : /villager|wandering_trader|npc|golem|mannequin/.test(tkey) ? "친근한 NPC" : "동물";
      let key = `${kind}: ${name}`;
      counts[key] = (counts[key] || 0) + 1;
    });
    let list = Object.keys(counts)
      .sort((a, b) => counts[b] - counts[a])
      .slice(0, 6)
      .map((k) => `${k} ${counts[k]}`);
    return { list: list, players: players };
  }, { list: [], players: [] });
  if (near.list.length) lines.push(`화면에 보이는 것: ${near.list.join(", ")}`);
  if (near.players.length) lines.push(`화면에 보이는 다른 플레이어: ${near.players.join(", ")}`);

  // 개수는 안 넘김 (AI가 "돌 5개 캔 것도" 같은 개수 중계를 하지 않게)
  let recent = tvAiSafe(() => {
    let acts = tvMem(player).recentActs || {};
    tvRecentPrune(acts, tvNow());
    return Object.keys(acts)
      .slice(0, 6)
      .map((k) => (acts[k].n >= 5 ? `${k}(여러 번)` : k))
      .join(", ");
  }, "");
  if (recent) lines.push(`최근 1분 동안 한 일: ${recent}`);
  let reg = tvAiSafe(() => tvRegAiContext(player), "");
  if (reg) lines.push(reg);
  let co = typeof tvCollabAiContext == "function" ? tvAiSafe(() => tvCollabAiContext(player), "") : "";
  if (co) lines.push(co);
  let nick = typeof tvStyleAiContext == "function" ? tvAiSafe(() => tvStyleAiContext(player), "") : "";
  if (nick) lines.push(nick);
  return lines.join("\n");
}

// kind: event | chat | idle | donation | recap
// extra: 요청에 같이 보낼 값, callback(lines): 답이 오면 기본 채팅 대신 이 함수가 처리
// 성공하면 요청 번호(seq), 못 보내면 false
global.tvAiRequest = (player, kind, text, extra, callback) => {
  if (!tvAiAlive()) return false;
  let mem = tvMem(player);
  let now = Date.now();
  let busy = tvBusy(player);
  let gap = Math.max(5, TV_AI.minGapSec - 7 * busy);
  let special = kind == "donation" || kind == "recap";
  if (!special && kind != "chat" && mem.aiLastAt && now - mem.aiLastAt < gap * 1000) return false;
  if (kind == "chat" && mem.aiLastAt && now - mem.aiLastAt < 4000) return false;
  mem.aiTimes = (mem.aiTimes || []).filter((t) => now - t < 3600000);
  if (mem.aiTimes.length >= TV_AI.maxPerHour * (1 + busy)) return false;
  mem.aiTimes.push(now);
  if (!special) mem.aiLastAt = now;
  TV_AI_STATE.seq++;
  if (callback) TV_AI_STATE.callbacks[TV_AI_STATE.seq] = callback;
  // 최근 채팅을 넉넉히 넘겨서 이미 나온 화제를 반복하지 않게 (8줄일 땐 "밥 안 먹음?"이 계속 나왔음)
  let recent = mem.chat.slice(-20).map((l) => `${l.name}: ${l.msg}`);
  TV_AI_STATE.outbox.push({
    seq: TV_AI_STATE.seq,
    at: now,
    uuid: String(player.uuid),
    streamer: tvName(player),
    kind: kind,
    text: String(text),
    viewers: tvViewers(player),
    subs: tvSubs(player),
    dimension: String(player.level.dimension),
    recent: recent,
    names: tvAiSafe(() => tvAiAudience(player, 16), global.TV_VIEWERS.map((v) => v.name)),
    busy: busy,
    extra: extra || {},
    context: kind == "recap" ? "" : tvAiSafe(() => tvAiContext(player), ""),
  });
  if (TV_AI_STATE.outbox.length > 30) TV_AI_STATE.outbox = TV_AI_STATE.outbox.slice(-30);
  TV_AI_STATE.dirty = true;
  return TV_AI_STATE.seq;
};

function tvAiFlush() {
  if (!TV_AI_STATE.dirty) return;
  TV_AI_STATE.dirty = false;
  try {
    JsonIO.write(tvAiPath("out.json"), { session: global.tvAiSession, requests: TV_AI_STATE.outbox });
  } catch (err) {
    console.error("[TheValley] AI out.json 쓰기 실패: " + err);
  }
}

function tvAiApply(server) {
  let data = tvAiReadJson("in.json");
  if (!data || String(data.session) != String(global.tvAiSession) || !data.responses) return;
  data.responses.forEach((r) => {
    let seq = Number(r.seq);
    if (seq <= TV_AI_STATE.lastApplied) return;
    TV_AI_STATE.lastApplied = Math.max(TV_AI_STATE.lastApplied, seq);
    let player = null;
    server.players.forEach((p) => {
      if (String(p.uuid) == String(r.uuid)) player = p;
    });
    let cb = TV_AI_STATE.callbacks[seq];
    delete TV_AI_STATE.callbacks[seq];
    TV_AI_STATE.outbox = TV_AI_STATE.outbox.filter((q) => q.seq > seq);
    TV_AI_STATE.dirty = true;
    if (cb) {
      try {
        cb(player, (r.lines || []).map((l) => ({ n: String(l.n || ""), m: String(l.m || "").replace(/[§\n\r]/g, "") })));
      } catch (err) {
        console.error("[TheValley] AI callback error: " + err);
      }
      return;
    }
    if (!player || !tvIsOn(player)) return;
    let mem = tvMem(player);
    let colors = {};
    global.TV_VIEWERS.forEach((v) => (colors[v.name] = v.color));
    Object.keys(global.TV_ROSTER_MAP || {}).forEach((k) => (colors[k] = global.TV_ROSTER_MAP[k].color));
    let delay = 0;
    (r.lines || []).forEach((l) => {
      let name = String(l.n || "").replace(/\(.*\)$/, "").slice(0, 12) || tvRand(global.TV_VIEWERS).name;
      let msg = String(l.m || "").replace(/[§\n\r]/g, "").slice(0, 40);
      if (!msg) return;
      delay += 600 + Math.random() * 2200;
      mem.queue.push({ at: tvNow() + delay, name: name, color: colors[name] || "#CCCCCC", msg: msg });
    });
    // 요청이 처리됐으니 보낸 목록에서 제거
    TV_AI_STATE.outbox = TV_AI_STATE.outbox.filter((q) => q.seq > seq);
    TV_AI_STATE.dirty = true;
  });
}

// 서버가 켜질 때마다 새 세션 번호 (이전 답이 섞이지 않게)
global.tvAiSession = String(Date.now());

ServerEvents.tick((e) => {
  let server = e.server;
  if (server.tickCount % 20 != 0) return;
  try {
    if (Date.now() - TV_AI_STATE.statusReadAt > 5000) {
      TV_AI_STATE.status = tvAiReadJson("status.json");
      TV_AI_STATE.statusReadAt = Date.now();
    }
    tvAiFlush();
    tvAiApply(server);
  } catch (err) {
    console.error("[TheValley] AI tick error: " + err);
  }
});

// 재현(OP)만: /방송 ai → 사용량
global.tvAiStats = (player) => {
  let st = TV_AI_STATE.status;
  if (!st) {
    player.tell(Text.of("[AI] thevalley-ai.jar 신호가 없어요 (꺼져 있음). 템플릿 채팅만 쓰는 중.").gray());
    return 1;
  }
  let alive = tvAiAlive();
  let day = st.today || {};
  let month = st.month || {};
  [
    `§b[AI 채팅]§r ${alive ? "§a작동 중" : "§7꺼짐/중지"}${st.lastError ? " §c(" + st.lastError + ")" : ""}`,
    `§f오늘 §e${day.calls || 0}§f회 · 입력 ${tvFmt(day.inTok || 0)} / 출력 ${tvFmt(day.outTok || 0)} 토큰 · §e$${Number(day.usd || 0).toFixed(3)}§f / 한도 $${st.dailyLimitUsd}`,
    `§f이번 달 §e$${Number(month.usd || 0).toFixed(2)}§f / 한도 $${st.monthlyLimitUsd} (${month.calls || 0}회)`,
    "§7정확한 청구 금액은 Claude Console의 Usage·Cost 화면 기준이에요.",
  ].forEach((l) => player.tell(l));
  return 1;
};
