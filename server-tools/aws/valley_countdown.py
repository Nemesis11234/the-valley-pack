#!/usr/bin/env python3
"""매일 정해진 시각에 서버 끄기 (server-control/schedule.json의 stop, 일본 시간).

systemd 타이머(valley-countdown.timer)가 끄기 10분 전에 실행한다.
10분·5분·3분·1분 전에 게임 안에 알리고, 5초 전부터 5·4·3·2·1 카운트(모두 채팅창에만), 정각에 월드를 저장하고 서버와 인스턴스를 끈다.
"""
import datetime
import json
import os
import subprocess
import sys
import time

REPO = "/opt/valley/repo"
JST = datetime.timezone(datetime.timedelta(hours=9))
DRY = os.environ.get("VALLEY_COUNTDOWN_DRY") == "1"  # 시험용: 명령 대신 출력만, 시간 빠르게
SPEED = float(os.environ.get("VALLEY_COUNTDOWN_SPEED", "1"))


def log(msg):
    print(f"[valley-countdown] {msg}", flush=True)


def console(cmd):
    if DRY:
        log(f"콘솔: {cmd}")
        return
    subprocess.run(["sudo", "-u", "minecraft", "tmux", "send-keys", "-t", "mc", cmd, "Enter"], check=False)


def label(sec):
    return f"{sec // 60}분" if sec >= 60 else f"{sec}초"


def say(text):
    console("tellraw @a " + json.dumps([{"text": "[서버] ", "color": "#FF5555"}, {"text": text, "color": "#FFD54F", "bold": True}], ensure_ascii=False))


def end_notice(end_date, evening):
    """운영 마지막 날 안내 (schedule.json의 endDate, 2026-12-25 재현 요청: 매일 끄기 1분 전에 "이 서버는 N일 후에 종료됩니다")."""
    days = (end_date - evening).days
    if days > 0:
        return f"이 서버는 {days}일 후에 종료됩니다"
    if days == 0:
        return "이 서버는 오늘로 종료됩니다"
    return None


def warn(sec, stop_text, notice=None):
    """채팅창에만 알림 (화면 글씨·효과음 없음, 2026-11-30 요청)"""
    if sec <= 5:
        say(str(sec))  # 5초 전부터 카운트: [서버] 5 … [서버] 1
    else:
        say(f"서버 종료 {label(sec)} 전")  # 예: 서버 종료 10분 전 (2026-11-30 요청)
        if sec == 60 and notice:
            say(notice)


FINAL_DIR = "/opt/valley/final-share"  # 마지막 날 월드 백업을 GitHub(backup 작업)이 받아 가는 곳


def start_final_backup(day):
    """마지막 운영일(endDate) 끄기 뒤: 월드를 압축해서 25565 포트로 잠깐 내어 주고, 2시간 뒤 스스로 꺼짐.
    GitHub Actions의 backup 작업이 받아서 아티팩트로 올린 뒤 인스턴스를 끈다 (2026-12-25 재현 요청: "월드 백업해서 내 pc에 남기고 삭제")."""
    import secrets
    token = secrets.token_hex(16)
    name = f"world-{day.strftime('%Y%m%d')}.tar.gz"
    www = f"{FINAL_DIR}/www"
    script = (
        f"set -e; rm -rf {FINAL_DIR}; mkdir -p {www}/{token}; echo '<html></html>' > {www}/index.html; "
        f"echo {token} > {FINAL_DIR}/token; echo {name} > {FINAL_DIR}/name; echo WORKING > {FINAL_DIR}/status; "
        f"if tar -C /opt/valley/server -czf {www}/{token}/{name} world; then echo READY > {FINAL_DIR}/status; "
        f"else echo FAILED > {FINAL_DIR}/status; fi; "
        f"exec python3 -m http.server 25565 --bind 0.0.0.0 --directory {www}"
    )
    if DRY:
        log(f"마지막 날 백업 (시험): {name}")
        return
    subprocess.run(["shutdown", "-h", "+120"], check=False)  # 백업을 아무도 안 받아 가도 2시간 뒤 꺼짐 (요금 멈춤)
    subprocess.run(["systemd-run", "--unit=valley-final-share", "--property=RuntimeMaxSec=7200",
                    "/bin/bash", "-c", script], check=False, timeout=60)
    log(f"마지막 날 백업 시작: {name} (2시간 뒤 자동 종료)")


def target_time(now, stop):
    """다음에 오는 끄는 시각. "25:00"은 새벽 1시로 본다.
    타이머는 끄기 11분 전에 돌므로 25:00이면 이미 자정을 넘긴 00:49에 실행된다.
    그래서 날짜를 하루 더하지 않고 '오늘 01:00'으로 잡고, 이미 지났을 때만 다음 날로 넘긴다
    (예전엔 하루를 더해서 12/7 01:00이 되어 안 꺼졌음, 2026-12-06)."""
    h, m = (int(x) for x in stop.split(":"))
    h %= 24
    day = now.date()
    t = datetime.datetime(day.year, day.month, day.day, h, m, tzinfo=JST)
    if t <= now:
        t += datetime.timedelta(days=1)
    return t


def main():
    cfg = json.load(open(os.environ.get("VALLEY_SCHEDULE", f"{REPO}/server-control/schedule.json"), encoding="utf-8"))
    if not cfg.get("enabled", True):
        log("자동 끄기 꺼져 있음")
        return
    stop = cfg.get("stop", "24:00")
    now = datetime.datetime.fromisoformat(os.environ["VALLEY_COUNTDOWN_NOW"]) if os.environ.get("VALLEY_COUNTDOWN_NOW") else datetime.datetime.now(JST)
    target = target_time(now, stop)
    left = (target - now).total_seconds()
    if left > 15 * 60:
        log(f"끄는 시각까지 {int(left)}초 남아서 아무것도 안 함")
        return
    stop_text = "24시" if stop == "24:00" else stop
    notice = None
    final_day = None
    if cfg.get("endDate"):
        evening = (target - datetime.timedelta(hours=6)).date()  # 24:00·25:00 끄기도 그날 저녁 날짜로 센다
        end_date = datetime.date.fromisoformat(cfg["endDate"])
        notice = end_notice(end_date, evening)
        if evening == end_date:
            final_day = evening
    start_real = time.time()
    for sec in sorted(cfg.get("warnSeconds", [600, 300, 180, 60, 5, 4, 3, 2, 1]), reverse=True):
        wait = (left - sec) / SPEED - (time.time() - start_real)
        if wait < -(0.5 if sec <= 5 else 5) / SPEED:
            continue  # 이미 지난 알림
        if wait > 0:
            time.sleep(wait)
        warn(sec, stop_text, notice)
        log(f"{label(sec)} 전 알림")
    wait = left / SPEED - (time.time() - start_real)
    if wait > 0:
        time.sleep(wait)
    log("서버 끄기")
    if DRY:
        if final_day:
            start_final_backup(final_day)
        return
    time.sleep(2)
    subprocess.run(["systemctl", "stop", "valley-ai"], check=False, timeout=60)
    subprocess.run(["systemctl", "stop", "valley"], check=False, timeout=300)  # stop.sh가 월드 저장
    if final_day:
        start_final_backup(final_day)  # 마지막 날: 바로 끄지 않고 월드 백업을 내어 준 뒤 꺼짐
        return
    subprocess.run(["shutdown", "-h", "now"], check=False)  # 인스턴스 중지 (요금 멈춤)


if __name__ == "__main__":
    sys.exit(main())
