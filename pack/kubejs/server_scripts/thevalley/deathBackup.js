// priority: 0
// 죽어서 잃은 아이템 복구 (2026-12-02 재현 요청 "죽어서 잃는 아이템은 내가 복구할 수 있게")
//  - 죽는 순간 인벤토리·갑옷·반대 손·장신구(Curios) 아이템을 기록 (사람마다 최근 3번)
//    확장팩(Death's Due)이 먼저 지워 버리는 경우를 대비해, 30초마다 찍어 둔 직전 기록이 더 많으면 그걸 씀
//  - 관리자(OP)만: /복구 <플레이어>          → 최근 죽음 목록
//                 /복구 <플레이어> <번호>   → 그때 아이템을 그 사람에게 돌려줌 (가득 차면 발밑에 떨어짐)
//                 /복구 <플레이어> <번호> 다시 → 이미 복구한 것을 한 번 더
//  - 저장: 서버 persistentData "tvDeath_<uuid>" (JSON 문자열)
// 주의: 이 Rhino는 블록({ }) 안의 const를 오류로 처리함. let만.

const TV_DB = { keep: 3, snapEveryTicks: 600, snapFreshMs: 45000 };
const $TvCompoundTag = Java.loadClass("net.minecraft.nbt.CompoundTag");
const $TvTagParser = Java.loadClass("net.minecraft.nbt.TagParser");
const $TvItemStack = Java.loadClass("net.minecraft.world.item.ItemStack");
let $TvCurios = null;
try {
  $TvCurios = Java.loadClass("top.theillusivec4.curios.api.CuriosApi");
} catch (err) {
  $TvCurios = null;
}

let tvDbLast = {}; // uuid → {at, items} 30초마다 찍는 직전 기록 (메모리)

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
    let from = "죽는 순간";
    let last = tvDbLast[id];
    if (last && Date.now() - last.at < TV_DB.snapFreshMs && last.items.length > items.length) {
      items = last.items;
      from = "죽기 직전";
    }
    if (!items.length) return;
    let cause = "";
    try {
      cause = String(e.source.getType());
    } catch (err) {
      cause = "";
    }
    let list = tvDbList(p.server, id);
    list.unshift({ at: Date.now(), x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z), dim: String(p.level.dimension), cause: cause, from: from, items: items, restored: 0 });
    while (list.length > TV_DB.keep) list.pop();
    tvDbSave(p.server, id, list);
    p.tell(Text.of(`[서버] 죽을 때 갖고 있던 아이템 ${items.length}칸을 기록해 뒀어요. 잃어버렸으면 관리자에게 복구를 요청하세요.`).gray());
    console.info(`[TheValley] 사망 아이템 기록: ${p.username} ${items.length}칸 (${from}, ${cause})`);
  } catch (err) {
    console.error(`[TheValley] death backup error: ${err}`);
  }
});

function tvDbShow(src, target) {
  let list = tvDbList(target.server, target.uuid);
  if (!list.length) {
    src.sendSystemMessage(Text.of(`[복구] ${target.username}: 기록된 죽음이 없어요`).yellow());
    return 1;
  }
  src.sendSystemMessage(Text.of(`[복구] ${target.username} 최근 죽음 (번호로 복구: /복구 ${target.username} <번호>)`).gold());
  list.forEach((d, i) => {
    let names = d.items
      .slice(0, 4)
      .map((s) => {
        try {
          let st = $TvItemStack.of($TvTagParser.parseTag(s));
          return `${st.getHoverName().getString()}×${st.getCount()}`;
        } catch (err) {
          return "?";
        }
      })
      .join(", ");
    src.sendSystemMessage(Text.of(`  ${i + 1}. ${tvDbJst(d.at)} · ${d.items.length}칸 · (${d.x}, ${d.y}, ${d.z}) ${d.cause}${d.restored ? " · 복구함" : ""}\n     ${names}${d.items.length > 4 ? " …" : ""}`).white());
  });
  src.sendSystemMessage(Text.of("  ※ 바닥에 떨어진 아이템을 이미 주웠다면 복구하면 두 배가 돼요").gray());
  return 1;
}

function tvDbRestore(src, target, numStr, again) {
  let n = parseInt(String(numStr), 10);
  let list = tvDbList(target.server, target.uuid);
  if (!(n >= 1 && n <= list.length)) {
    src.sendSystemMessage(Text.of(`[복구] 번호는 1~${list.length}`).red());
    return 0;
  }
  let d = list[n - 1];
  if (d.restored && !again) {
    src.sendSystemMessage(Text.of(`[복구] 이미 복구한 기록이에요. 한 번 더 하려면 /복구 ${target.username} ${n} 다시`).red());
    return 0;
  }
  let ok = 0;
  d.items.forEach((s) => {
    try {
      target.give($TvItemStack.of($TvTagParser.parseTag(s)));
      ok++;
    } catch (err) {
      console.error(`[TheValley] 복구 실패한 아이템: ${s.slice(0, 120)} (${err})`);
    }
  });
  d.restored = (d.restored || 0) + 1;
  tvDbSave(target.server, target.uuid, list);
  target.tell(Text.of(`[서버] 관리자가 ${tvDbJst(d.at)}에 잃은 아이템 ${ok}칸을 돌려줬어요.`).green());
  src.sendSystemMessage(Text.of(`[복구] ${target.username}에게 ${ok}/${d.items.length}칸 돌려줌`).green());
  console.info(`[TheValley] 아이템 복구: ${target.username} ${n}번 ${ok}/${d.items.length}칸`);
  return 1;
}

ServerEvents.commandRegistry((event) => {
  let { commands: Commands, arguments: Arguments } = event;
  event.register(
    Commands.literal("복구")
      .requires((src) => src.hasPermission(2))
      .then(
        Commands.argument("target", Arguments.PLAYER.create(event))
          .executes((ctx) => tvDbShow(ctx.source, Arguments.PLAYER.getResult(ctx, "target")))
          .then(
            Commands.argument("num", Arguments.STRING.create(event))
              .executes((ctx) => tvDbRestore(ctx.source, Arguments.PLAYER.getResult(ctx, "target"), Arguments.STRING.getResult(ctx, "num"), false))
              .then(Commands.literal("다시").executes((ctx) => tvDbRestore(ctx.source, Arguments.PLAYER.getResult(ctx, "target"), Arguments.STRING.getResult(ctx, "num"), true)))
          )
      )
  );
});
