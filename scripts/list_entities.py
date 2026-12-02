"""팩의 모드 jar를 받아서 몹(entity) 목록과 보스바를 쓰는 클래스를 출력한다 (공략집 보스 조사용).
사용: python scripts/list_entities.py <폴더>
"""
import json, os, re, sys, zipfile
sys.argv = [sys.argv[0], sys.argv[1] if len(sys.argv) > 1 else "server"]
import boot_test  # noqa: E402

boot_test.install_mods()
mods = os.path.join(boot_test.SERVER, "mods")
LANG = re.compile(r"assets/[^/]+/lang/(en_us|ko_kr)\.json$")
for jar in sorted(os.listdir(mods)):
    if not jar.endswith(".jar"):
        continue
    try:
        z = zipfile.ZipFile(os.path.join(mods, jar))
    except Exception:
        continue
    en, ko, boss = {}, {}, []
    for n in z.namelist():
        m = LANG.search(n)
        if m:
            try:
                d = json.loads(z.read(n).decode("utf-8", "ignore"))
            except Exception:
                continue
            (en if m.group(1) == "en_us" else ko).update({k: v for k, v in d.items() if k.startswith("entity.") and isinstance(v, str)})
        elif n.endswith(".class"):
            b = z.read(n)
            if b"net/minecraft/server/level/ServerBossEvent" in b:
                boss.append(n)
    if en or boss:
        print(f"\n### {jar}")
        for k in sorted(en):
            print(f"  {k} = {en[k]} / {ko.get(k, '')}")
        for c in boss:
            print(f"  [BOSSBAR] {c}")
