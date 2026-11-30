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


# 사람이 치는 느낌으로 (2026-11-30 요청)
TALK = {
    600: "10분 뒤에 서버 꺼요~ 슬슬 마무리하세요",
    300: "5분 남았어요",
    180: "3분! 하던 거 정리하고 안전한 데로 ㄱㄱ",
    60: "1분 뒤에 끕니다~ 오늘도 수고했어요",
}


def say(text):
    console("tellraw @a " + json.dumps([{"text": "[서버] ", "color": "#FF5555"}, {"text": text, "color": "#FFD54F", "bold": True}], ensure_ascii=False))


def warn(sec, stop_text):
    """채팅창에만 알림 (화면 글씨·효과음 없음, 2026-11-30 요청)"""
    if sec <= 5:
        say(str(sec))  # 5초 전부터 카운트: [서버] 5 … [서버] 1
    else:
        say(TALK.get(sec, f"{label(sec)} 뒤에 서버 꺼요"))


def target_time(now, stop):
    h, m = (int(x) for x in stop.split(":"))
    day = now.date()
    if h >= 24:
        h -= 24
        day = day + datetime.timedelta(days=1)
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
    start_real = time.time()
    for sec in sorted(cfg.get("warnSeconds", [600, 300, 180, 60, 5, 4, 3, 2, 1]), reverse=True):
        wait = (left - sec) / SPEED - (time.time() - start_real)
        if wait < -(0.5 if sec <= 5 else 5) / SPEED:
            continue  # 이미 지난 알림
        if wait > 0:
            time.sleep(wait)
        warn(sec, stop_text)
        log(f"{label(sec)} 전 알림")
    wait = left / SPEED - (time.time() - start_real)
    if wait > 0:
        time.sleep(wait)
    log("서버 끄기")
    if DRY:
        return
    time.sleep(2)
    subprocess.run(["systemctl", "stop", "valley-ai"], check=False, timeout=60)
    subprocess.run(["systemctl", "stop", "valley"], check=False, timeout=300)  # stop.sh가 월드 저장
    subprocess.run(["shutdown", "-h", "now"], check=False)  # 인스턴스 중지 (요금 멈춤)


if __name__ == "__main__":
    sys.exit(main())
