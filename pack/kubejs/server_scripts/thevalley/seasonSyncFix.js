// priority: 0
// 계절 길이 동기화 보강 (2026-12-01)
// 원래 팩 seasonSync.js는 서버가 켜질 때(ServerEvents.loaded) 한 번만 계절 길이를 읽어 두고, 접속할 때 그 값을 보냄.
// 그런데 스크립트만 다시 불러오면(kubejs reload) 그 값이 기본값 10으로 돌아가서,
// 접속한 사람 화면(계절 표시·마트 계절 씨앗)이 10일 기준으로 계산돼 계절이 어긋났음 (서버는 한봄인데 화면은 초여름).
// → 접속할 때마다 지금 설정값을 직접 읽어서 1초 뒤에 한 번 더 보냄.
const $TvSeasonsModConfig = Java.loadClass("sereneseasons.init.ModConfig");

PlayerEvents.loggedIn((e) => {
  let p = e.player;
  if (!p || p.isFake()) return;
  p.server.scheduleInTicks(20, () => {
    try {
      if (p.isRemoved()) return;
      p.sendData("society.synchronize_season_duration", { subSeasonDuration: Number($TvSeasonsModConfig.seasons.subSeasonDuration) });
    } catch (err) {
      console.error(`[TheValley] season sync error: ${err}`);
    }
  });
});
