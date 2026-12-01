# The Valley 서버 작업 규칙 (Claude용)

이 저장소로 서버를 다루는 모든 Claude 대화가 지켜야 하는 규칙이에요. (2026-12-02, 재현 요청)

## 서버를 만지는 대화는 하나만
- 12/1 밤에 두 대화가 동시에 서버를 고치면서 서버가 얼고(리로드), 24시 종료 예약이 꺼지고, 미션이 멈췄어요.
- 다른 대화가 서버 작업 중인지 `gh run list -w aws-server.yml -L 10`으로 최근 명령을 먼저 확인하고, 겹치면 재현에게 물어보세요.

## 리로드 금지
- `/reload`, `kubejs reload ...`는 쓰지 마세요. 이 팩에선 서버가 몇십 초 얼고 방송 스크립트 기억이 어긋나요.
- `pack-extra/kubejs/server_scripts/thevalley/noReload.js`가 막아 둠. 바꾼 건 **서버 재시작**(`systemctl restart valley`)으로 적용 — 재시작하면 main 최신 버전을 받아요.

## 서버가 켜져 있을 땐 패치 바로 적용하지 않기
- 수정은 main(또는 대기 브랜치)에 올려 두기만 하고, 서버가 꺼진 뒤나 재현이 허락할 때 재시작으로 적용.

## 켜기·끄기 시각은 schedule.json으로만
- `server-control/schedule.json`의 `start`/`stop`을 바꾸고 push. 서버 파일을 직접 고치면 재부팅 때 되돌아가고 기록도 안 남아요.
- 매일 17:45 자동 켜기(예약 작업), 24:00 자동 끄기(서버의 valley-countdown.timer), 18:00 전엔 OP만 입장(openHours.js).

## 기타
- 게임 시간은 `/time add`로만 (`/time set`은 날짜 수가 초기화됨).
- 비밀 값(API 키, AWS 키)은 읽거나 출력하지 않기. GitHub Secrets에만.
- 월드 초기화, AWS 켜기·끄기는 재현이 요청할 때만 (매일 일정은 승인됨).
