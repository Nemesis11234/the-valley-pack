// priority: 10
// 주민(에이스 같은 NPC)은 서버에 종류별로 1명만 (2026-11-30 재현 요청)
//  - 원래는 주민 거주지 블록을 놓을 때마다 그 종류 NPC가 하나씩 생겨서, 여러 사람이 부르면 에이스가 여러 명이 됨
//  - 이미 그 종류가 서버에 있으면 거주지를 못 놓게 막고, 어디에 누가 불렀는지 알려줌
//  - 기록: 서버 저장 데이터 tvNpcHomes[종류] = {x, y, z, dim, name}. 거주지를 부수면 지워짐
// 주의: 원래 모드팩 스크립트(npcs/villagerHomeMechanics.js)보다 먼저 돌아야 해서 priority 10.
// 주의: 이 Rhino는 블록({ }) 안의 const를 오류로 처리함. let만.

// 서버 저장 데이터에 JSON 문자열로 보관
function tvNpcHomes(server) {
  try {
    let s = String(server.persistentData.getString("tvNpcHomes") || "");
    return s ? JSON.parse(s) : {};
  } catch (err) {
    return {};
  }
}
function tvNpcHomesSave(server, homes) {
  server.persistentData.putString("tvNpcHomes", JSON.stringify(homes));
}

// 지금 불러와진 지역에 그 종류 NPC가 있는지 (이름표 번역 키로 구분: dialog.npc.<종류>.name)
function tvFindLoadedNpc(server, type) {
  let key = `dialog.npc.${type}.name`;
  let found = null;
  server.getEntities().forEach((ent) => {
    if (found) return;
    let t = String(ent.type);
    if (t != "easy_npc:humanoid" && t != "easy_npc:humanoid_slim") return;
    try {
      let n = ent.getCustomName();
      if (n && String(n).indexOf(key) >= 0) found = ent;
    } catch (err) {
      // 이름 확인 실패하면 건너뜀
    }
  });
  return found;
}

BlockEvents.placed("society:villager_home", (e) => {
  let { player, block, level, server } = e;
  if (!player || player.isFake()) return;
  let held = player.getHeldItem("main_hand");
  let nbt = held ? held.getNbt() : null;
  if (!nbt) return;
  let type = String(nbt.getString("type"));
  if (!type) return;
  let homes = tvNpcHomes(server);
  let name = Text.translatable(`dialog.npc.${type}.name`).gold();
  if (homes[type]) {
    let h = homes[type];
    player.tell(Text.red("").append(name).append(Text.red(` 은(는) 이미 서버에 있어요 (${h.name}님이 부름, 좌표 ${h.x} ${h.y} ${h.z}). 한 종류에 한 명만 있을 수 있어요.`)));
    player.inventoryMenu.broadcastFullState();
    e.cancel();
  }
  let npc = tvFindLoadedNpc(server, type);
  if (npc) {
    player.tell(Text.red("").append(name).append(Text.red(` 은(는) 이미 서버에 있어요 (좌표 ${Math.floor(npc.x)} ${Math.floor(npc.y)} ${Math.floor(npc.z)}). 한 종류에 한 명만 있을 수 있어요.`)));
    player.inventoryMenu.broadcastFullState();
    e.cancel();
  }
  // 원래 스크립트가 실제로 NPC를 불렀는지 잠깐 뒤에 확인하고 기록
  let x = block.x, y = block.y, z = block.z;
  let dim = String(level.dimension);
  let pname = String(player.username);
  server.scheduleInTicks(3, () => {
    let b = level.getBlock(x, y, z);
    if (String(b.id) != "society:villager_home") return;
    let data = b.getEntityData();
    if (!data || !data.data || String(data.data.type) != type) return;
    let hs = tvNpcHomes(server);
    hs[type] = { x: x, y: y, z: z, dim: dim, name: pname };
    tvNpcHomesSave(server, hs);
    console.info(`[uniqueNpc] ${type} 거주지 기록: ${pname} (${x}, ${y}, ${z})`);
  });
});

BlockEvents.broken("society:villager_home", (e) => {
  let { block, level, server } = e;
  let x = block.x, y = block.y, z = block.z;
  server.scheduleInTicks(3, () => {
    if (String(level.getBlock(x, y, z).id) == "society:villager_home") return; // 부수기가 막힘
    let hs = tvNpcHomes(server);
    Object.keys(hs).forEach((type) => {
      let h = hs[type];
      if (h.x == x && h.y == y && h.z == z) {
        delete hs[type];
        console.info(`[uniqueNpc] ${type} 거주지 기록 지움 (${x}, ${y}, ${z})`);
      }
    });
    tvNpcHomesSave(server, hs);
  });
});
