// priority: 0
// 운영 시간 전 입장 막기 (2026-12-01 재현 요청: "18시부터 입장 가능하게")
//  - 서버는 17:45에 켜지지만, 18:00(일본 시간) 전에는 관리자(OP)와 아래 명단만 들어올 수 있음
//  - 그 외 사람은 접속 1초 뒤 "18시부터 입장 가능해요 (지금 17:52)" 안내와 함께 나가짐
//  - 여는 시각은 server-control/schedule.json의 start와 맞춰 둘 것
// 주의: 이 Rhino는 블록({ }) 안의 const를 오류로 처리함. let만.

const TV_OPEN = {
  hour: 18, // 이 시각(일본 시간)부터 입장 가능
  minute: 0,
  early: ["Popoto_"], // 미리 들어갈 수 있는 사람 (OP는 자동 포함)
};

function tvJstNow() {
  let d = new Date(Date.now() + 9 * 3600000);
  return { h: d.getUTCHours(), m: d.getUTCMinutes() };
}

PlayerEvents.loggedIn((e) => {
  let p = e.player;
  if (!p || p.isFake()) return;
  let name = String(p.username);
  let t = tvJstNow();
  // 0시~여는 시각 전만 막음 (서버가 24시에 꺼지니 사실상 17:45~18:00)
  if (t.h * 60 + t.m >= TV_OPEN.hour * 60 + TV_OPEN.minute) return;
  let op = false;
  try {
    op = p.hasPermissions(2);
  } catch (err) {
    op = false;
  }
  if (op || TV_OPEN.early.indexOf(name) >= 0) {
    p.tell(Text.of(`[서버] 운영 시간 전이에요. 다른 사람은 ${TV_OPEN.hour}시부터 들어올 수 있어요.`).gray());
    return;
  }
  let now = `${t.h}:${t.m < 10 ? "0" : ""}${t.m}`;
  let open = `${TV_OPEN.hour}:${TV_OPEN.minute < 10 ? "0" : ""}${TV_OPEN.minute}`;
  p.server.scheduleInTicks(20, () => {
    p.server.runCommandSilent(`kick ${name} ${open}부터 입장 가능해요 (지금 ${now}). 조금만 기다려 주세요!`);
  });
  console.info(`[TheValley] 운영 시간 전 접속 막음: ${name} (${now})`);
});
