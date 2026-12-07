// priority: 0
// 죽어서 잃은 아이템 복구 상자 (2026-12-02 재현 요청)
//  - 죽으면 그때 아이템을 기록하고, 부활했을 때 남아 있는 아이템(사망 페널티에서 안 잃은 것)은 빼서 "잃은 것"만 남김
//    확장팩(Death's Due)이 먼저 지워 버리는 경우를 대비해, 30초마다 찍어 둔 직전 기록이 더 많으면 그걸 씀
//  - 사람마다 최근 5번. 플레이어에게는 아무 문구도 안 띄움
//  - 관리자(OP)만 /복구 → 상자가 열림
//      첫 화면: 기록이 있는 플레이어 머리 → 누르면 그 사람의 최근 죽음 5개 → 누르면 그때 잃은 아이템
//      아이템을 누르면(꺼내면) 똑같은 아이템이 내 인벤토리로 옴 (상자 안 아이템은 다시 채워짐, 여러 번 가능)
//      맨 아래 줄: ◀ 뒤로 / 내구도 선택(원래대로·100%·75%·50%·25%·1%) / 다음 쪽 ▶
//  - 상자에 내 아이템을 넣으면 바로 돌려줌. 메뉴 버튼·머리는 꺼내도 내 인벤토리에 안 남음
// 저장: 서버 persistentData "tvDeath_<uuid>" (JSON 문자열, 아이템은 NBT 문자열)
// 주의: 이 Rhino는 블록({ }) 안의 const를 오류로 처리함. let만.

const TV_DB = { keep: 5, snapEveryTicks: 600, snapFreshMs: 45000, settleMs: 600000 };
const $TvCompoundTag = Java.loadClass("net.minecraft.nbt.CompoundTag");
const $TvTagParser = Java.loadClass("net.minecraft.nbt.TagParser");
const $TvItemStack = Java.loadClass("net.minecraft.world.item.ItemStack");
const $TvSimpleContainer = Java.loadClass("net.minecraft.world.SimpleContainer");
const $TvChestMenu = Java.loadClass("net.minecraft.world.inventory.ChestMenu");
const $TvSimpleMenuProvider = Java.loadClass("net.minecraft.world.SimpleMenuProvider");
let $TvCurios = null;
try {
  $TvCurios = Java.loadClass("top.theillusivec4.curios.api.CuriosApi");
} catch (err) {
  $TvCurios = null;
}

let tvDbLast = {}; // uuid → {at, items} 30초마다 찍는 직전 기록 (메모리)
let tvDbUi = {}; // 관리자 uuid → 열린 복구 상자 상태

// ───────────── 기록 ─────────────
function tvDbStack(st, out) {
  if (!st || st.isEmpty()) return;
  out.push(String(st.save(new $TvCompoundTag()).toString()));
}

function tvDbSnapshot(p) {
  let out = [];
  let inv = p.inventory;
  for (let i = 0; i < inv.getContainerSize(); i++) tvDbStack(inv.getItem(i), out);
  if ($TvCurios) {
    try {
      $TvCurios.getCuriosInventory(p).ifPresent((h) => {
        let eq = h.getEquippedCurios();
        for (let j = 0; j < eq.getSlots(); j++) tvDbStack(eq.getStackInSlot(j), out);
      });
    } catch (err) {}
  }
  return out;
}

function tvDbKey(uuid) {
  return "tvDeath_" + String(uuid);
}

function tvDbList(server, uuid) {
  try {
    let raw = String(server.persistentData.getString(tvDbKey(uuid)) || "");
    let v = raw ? JSON.parse(raw) : [];
    return Array.isArray(v) ? v : [];
  } catch (err) {
    return [];
  }
}

function tvDbSave(server, uuid, list) {
  server.persistentData.putString(tvDbKey(uuid), JSON.stringify(list));
}

function tvDbJst(ms) {
  let d = new Date(ms + 9 * 3600000);
  let pad = (n) => (n < 10 ? "0" : "") + n;
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

function tvDbParse(s) {
  try {
    return $TvItemStack.of($TvTagParser.parseTag(s));
  } catch (err) {
    return null;
  }
}

PlayerEvents.tick((e) => {
  let p = e.player;
  if (p.age % TV_DB.snapEveryTicks != 77 || p.isFake() || !p.isAlive()) return;
  try {
    tvDbLast[String(p.uuid)] = { at: Date.now(), items: tvDbSnapshot(p) };
  } catch (err) {}
});

EntityEvents.death((e) => {
  let p = e.entity;
  if (!p || !p.isPlayer() || (p.isFake && p.isFake())) return;
  try {
    let id = String(p.uuid);
    let items = tvDbSnapshot(p);
    let last = tvDbLast[id];
    if (last && Date.now() - last.at < TV_DB.snapFreshMs && last.items.length > items.length) items = last.items;
    if (!items.length) return;
    let cause = "";
    try {
      cause = String(e.source.getType());
    } catch (err) {
      cause = "";
    }
    let list = tvDbList(p.server, id);
    list.unshift({ at: Date.now(), name: String(p.username), x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z), cause: cause, items: items, settled: false });
    while (list.length > TV_DB.keep) list.pop();
    tvDbSave(p.server, id, list);
    console.info(`[TheValley] 사망 아이템 기록: ${p.username} ${items.length}칸 (${cause})`);
  } catch (err) {
    console.error(`[TheValley] death backup error: ${err}`);
  }
});

// 부활했을 때 아직 갖고 있는 아이템(사망 페널티에서 안 잃은 것)은 "잃은 것"에서 뺌
PlayerEvents.respawned((e) => {
  let p = e.player;
  if (!p || p.isFake()) return;
  p.server.scheduleInTicks(5, () => {
    try {
      let list = tvDbList(p.server, p.uuid);
      let d = list[0];
      if (!d || d.settled || Date.now() - d.at > TV_DB.settleMs) return;
      let kept = tvDbSnapshot(p);
      kept.forEach((s) => {
        let i = d.items.indexOf(s);
        if (i >= 0) d.items.splice(i, 1);
      });
      d.settled = true;
      if (!d.items.length) list.shift();
      tvDbSave(p.server, p.uuid, list);
    } catch (err) {
      console.error(`[TheValley] death backup respawn error: ${err}`);
    }
  });
});

// ───────────── 복구 상자 ─────────────
const TV_DB_DUR = [
  { label: "원래대로", pct: -1 },
  { label: "100%", pct: 1 },
  { label: "75%", pct: 0.75 },
  { label: "50%", pct: 0.5 },
  { label: "25%", pct: 0.25 },
  { label: "1%", pct: 0.01 },
];

function tvDbButton(id, name) {
  let st = Item.of(id).withName(Text.of(name).italic(false));
  st.getOrCreateTag().putBoolean("tvDbUi", true);
  return st;
}

function tvDbIsUi(st) {
  if (!st || st.isEmpty()) return false;
  let t = st.nbt; // getTag()는 이 서버 KubeJS에서 안 보여서 nbt로 읽음
  return !!(t && t.getBoolean("tvDbUi"));
}

// 열린 상자 화면 그리기: ui.page = heads | deaths | items
function tvDbRender(ui) {
  let server = ui.player.server;
  let slots = []; // 54칸 기대값: {stack, act}
  for (let i = 0; i < 54; i++) slots.push(null);
  if (ui.page == "heads") {
    let entries = [];
    server.persistentData.getAllKeys().forEach((k) => {
      k = String(k);
      if (k.indexOf("tvDeath_") != 0) return;
      let list = tvDbList(server, k.slice(8));
      if (list.length) entries.push({ uuid: k.slice(8), name: list[0].name || "?", at: list[0].at, n: list.length });
    });
    entries.sort((a, b) => b.at - a.at);
    entries.slice(0, 45).forEach((en, i) => {
      let st = Item.of("minecraft:player_head", `{SkullOwner:"${en.name}"}`).withName(Text.of(`${en.name} · 죽음 ${en.n}번 (최근 ${tvDbJst(en.at)})`).yellow().italic(false));
      st.getOrCreateTag().putBoolean("tvDbUi", true);
      slots[i] = { stack: st, act: { go: "deaths", uuid: en.uuid } };
    });
    if (!entries.length) slots[22] = { stack: tvDbButton("minecraft:barrier", "기록된 죽음이 없어요"), act: {} };
  } else if (ui.page == "deaths") {
    let list = tvDbList(server, ui.uuid);
    list.forEach((d, i) => {
      let st = tvDbButton(d.settled ? "minecraft:paper" : "minecraft:map", `${i + 1}. ${tvDbJst(d.at)} · 잃은 것 ${d.items.length}칸 · (${d.x}, ${d.y}, ${d.z}) ${d.cause}`);
      slots[i] = { stack: st, act: { go: "items", death: i } };
    });
    slots[45] = { stack: tvDbButton("minecraft:arrow", "◀ 뒤로"), act: { go: "heads" } };
  } else {
    let list = tvDbList(server, ui.uuid);
    let d = list[ui.death];
    let items = d ? d.items : [];
    let start = ui.pageNo * 45;
    items.slice(start, start + 45).forEach((s, i) => {
      let st = tvDbParse(s);
      if (!st || st.isEmpty()) return;
      let mode = TV_DB_DUR[ui.dur];
      if (mode.pct >= 0 && st.isDamageableItem()) {
        let max = st.getMaxDamage();
        st.setDamageValue(Math.min(max - 1, Math.max(0, Math.round(max * (1 - mode.pct)))));
      }
      slots[i] = { stack: st, act: { give: true } };
    });
    slots[45] = { stack: tvDbButton("minecraft:arrow", "◀ 뒤로"), act: { go: "deaths" } };
    TV_DB_DUR.forEach((m, i) => {
      let on = i == ui.dur;
      slots[46 + i] = { stack: tvDbButton(on ? "minecraft:lime_dye" : "minecraft:gray_dye", `내구도: ${m.label}${on ? "  ✔" : ""}`), act: { dur: i } };
    });
    if (start + 45 < items.length) slots[53] = { stack: tvDbButton("minecraft:spectral_arrow", "다음 쪽 ▶"), act: { next: 1 } };
    if (ui.pageNo > 0) slots[52] = { stack: tvDbButton("minecraft:spectral_arrow", "◀ 이전 쪽"), act: { next: -1 } };
  }
  ui.slots = slots;
  ui.busy = true;
  for (let i = 0; i < 54; i++) ui.box.setItem(i, slots[i] ? slots[i].stack.copy() : $TvItemStack.EMPTY);
  ui.busy = false;
}

// 내 인벤토리·커서에 들어온 메뉴 버튼·머리 지우기
function tvDbSweep(p) {
  try {
    let inv = p.inventory;
    for (let i = 0; i < inv.getContainerSize(); i++) if (tvDbIsUi(inv.getItem(i))) inv.setItem(i, $TvItemStack.EMPTY);
    let menu = p.containerMenu;
    if (menu && tvDbIsUi(menu.getCarried())) menu.setCarried($TvItemStack.EMPTY);
  } catch (err) {}
}

// 상자 안이 바뀌면 (아이템을 꺼내거나 넣거나 버튼을 누르면) 다음 틱에 처리
function tvDbCheck(ui) {
  ui.pending = false;
  let p = ui.player;
  if (tvDbUi[String(p.uuid)] != ui) return;
  let action = null;
  for (let i = 0; i < 54; i++) {
    let exp = ui.slots[i];
    let cur = ui.box.getItem(i);
    let expSt = exp ? exp.stack : $TvItemStack.EMPTY;
    if (tvDbSame(cur, expSt)) continue;
    // 내가 넣은 아이템은 돌려줌
    if (!cur.isEmpty() && !tvDbIsUi(cur) && !(exp && $TvItemStack.isSameItemSameTags(cur, expSt))) p.give(cur.copy());
    else if (!cur.isEmpty() && exp && $TvItemStack.isSameItemSameTags(cur, expSt) && cur.getCount() > expSt.getCount()) {
      let extra = cur.copy();
      extra.setCount(cur.getCount() - expSt.getCount());
      p.give(extra);
    }
    if (exp && exp.act && !exp.act.give && !action) action = exp.act;
  }
  tvDbSweep(p);
  if (action) {
    if (action.go == "heads") ui.page = "heads";
    else if (action.go == "deaths") {
      ui.page = "deaths";
      if (action.uuid) ui.uuid = action.uuid;
    } else if (action.go == "items") {
      ui.page = "items";
      ui.death = action.death;
      ui.pageNo = 0;
    } else if (action.dur != null) ui.dur = action.dur;
    else if (action.next) ui.pageNo = Math.max(0, ui.pageNo + action.next);
  }
  tvDbRender(ui); // 꺼낸 아이템 다시 채우기 + 화면 갱신
}

// 같은 칸으로 볼지: 완전히 같거나, 메뉴 버튼·머리가 같은 종류·같은 개수로 그대로 있으면 같음
// (플레이어 머리는 서버가 나중에 스킨 정보를 덧붙여 NBT가 달라질 수 있어서 느슨하게 비교)
function tvDbSame(cur, expSt) {
  if ($TvItemStack.matches(cur, expSt)) return true;
  return !cur.isEmpty() && !expSt.isEmpty() && tvDbIsUi(cur) && cur.getItem() == expSt.getItem() && cur.getCount() == expSt.getCount();
}

// 상자 안이 기대한 모습과 다른지만 확인 (바꾸지는 않음)
function tvDbChanged(ui) {
  for (let i = 0; i < 54; i++) {
    let exp = ui.slots[i];
    let expSt = exp ? exp.stack : $TvItemStack.EMPTY;
    if (!tvDbSame(ui.box.getItem(i), expSt)) return true;
  }
  return false;
}

function tvDbOpen(p) {
  // new SimpleContainer(54)는 KubeJS가 54를 아이템으로 바꿔 1칸짜리가 됨 → 상자 메뉴가 만드는 54칸 보관함을 빌려 씀
  let box = $TvChestMenu.sixRows(0, p.inventory).getContainer();
  let ui = { player: p, box: box, page: "heads", uuid: null, death: 0, pageNo: 0, dur: 0, slots: [], busy: false, pending: false };
  tvDbUi[String(p.uuid)] = ui;
  try {
    box.addListener((c) => {
      if (ui.busy || ui.pending) return;
      ui.pending = true;
      p.server.scheduleInTicks(1, () => tvDbCheck(ui));
    });
  } catch (err) {
    console.warn("[TheValley] 복구 상자 리스너 등록 실패: " + err);
  }
  tvDbRender(ui);
  // 리스너가 안 불리는 경우를 대비해 2틱마다 상자 내용을 직접 비교 (2026-12-07: 머리를 눌러도 화면이 안 바뀐다는 제보)
  let poll = () => {
    if (tvDbUi[String(p.uuid)] != ui) return;
    try {
      if (!ui.busy && !ui.pending && tvDbChanged(ui)) tvDbCheck(ui);
    } catch (err) {
      console.warn("[TheValley] 복구 상자 확인 오류: " + err);
    }
    p.server.scheduleInTicks(2, poll);
  };
  p.server.scheduleInTicks(2, poll);
  p.openMenu(new $TvSimpleMenuProvider((id, inv, pl) => $TvChestMenu.sixRows(id, inv, box), Text.of("죽음 복구")));
  return 1;
}

PlayerEvents.inventoryClosed((e) => {
  let p = e.player;
  let ui = tvDbUi[String(p.uuid)];
  if (!ui) return;
  delete tvDbUi[String(p.uuid)];
  p.server.scheduleInTicks(1, () => tvDbSweep(p));
});

PlayerEvents.loggedIn((e) => {
  let p = e.player;
  if (p && !p.isFake()) p.server.scheduleInTicks(20, () => tvDbSweep(p));
});

ServerEvents.commandRegistry((event) => {
  let { commands: Commands } = event;
  event.register(
    Commands.literal("복구")
      .requires((src) => src.hasPermission(2))
      .executes((ctx) => {
        let p = ctx.source.player;
        if (!p) return 0;
        return tvDbOpen(p);
      })
  );
});
