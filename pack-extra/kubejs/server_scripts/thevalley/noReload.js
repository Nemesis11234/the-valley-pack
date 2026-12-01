// priority: 0
// 게임 중 리로드 막기 (2026-12-02 재현 요청 "개선사항 다 집어넣자")
// 이 팩에서 /reload나 kubejs reload를 하면 서버가 몇십 초 얼고(사람들 튕김),
// 방송 스크립트 기억(미션·사연·계절 동기화 값)이 어긋나서 여러 문제가 생겼음 (12/1 밤 실제로 3번).
// → 명령을 막고 "재시작으로 적용하세요" 안내. 콘솔에서 쳐도 막힘.
const TV_NO_RELOAD = /^(reload|kubejs reload|tvnoreloadtest)(\s|$)/;

ServerEvents.command((e) => {
  let input = "";
  try {
    input = String(e.getInput()).trim().replace(/^\//, "").toLowerCase();
  } catch (err) {
    return;
  }
  if (!TV_NO_RELOAD.test(input)) return;
  e.cancel();
  let msg = "[서버] 리로드는 막아 뒀어요 (서버가 얼고 방송 기능이 꼬여요). 바꾼 건 서버 재시작으로 적용해 주세요.";
  try {
    e.getParseResults().getContext().getSource().sendFailure(Text.of(msg));
  } catch (err) {}
  console.warn(`[TheValley] 리로드 막음: "${input}"`);
});
