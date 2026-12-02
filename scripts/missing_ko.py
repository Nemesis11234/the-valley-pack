"""모드 jar의 영어 이름 중 한국어가 없는 것(아이템·블록·몹·효과·인챈트)을 모아 json으로 저장 (한글 패치용).
사용: python scripts/missing_ko.py <폴더> <출력 json>
"""
import glob, json, os, re, sys, zipfile
out_path = sys.argv[2]
sys.argv = [sys.argv[0], sys.argv[1]]
import boot_test  # noqa: E402

boot_test.install_mods()
ROOT = boot_test.ROOT
KEEP = ("item.", "block.", "entity.", "effect.", "enchantment.", "biome.", "fluid", "itemGroup.", "creativetab")
LANG = re.compile(r"assets/([^/]+)/lang/(en_us|ko_kr)\.json$")
en, ko = {}, {}
def load(b):
    try: return json.loads(b.decode("utf-8-sig", "ignore"))
    except Exception: return {}
for jar in glob.glob(os.path.join(boot_test.SERVER, "mods", "*.jar")):
    try: z = zipfile.ZipFile(jar)
    except Exception: continue
    for n in z.namelist():
        m = LANG.search(n)
        if not m: continue
        d = load(z.read(n))
        tgt = en if m.group(2) == "en_us" else ko
        for k, v in d.items():
            if isinstance(v, str) and (k.startswith(KEEP) or re.search(r"tooltip|desc|lore|info|hint|subtitle|tab|group", k, re.I)):
                tgt.setdefault(k, (v, os.path.basename(jar)) if tgt is en else v)
for f in glob.glob(os.path.join(ROOT, "pack", "kubejs", "assets", "*", "lang", "ko_kr.json")) + glob.glob(os.path.join(ROOT, "pack-extra", "kubejs", "assets", "*", "lang", "ko_kr.json")):
    for k, v in load(open(f, "rb").read()).items():
        ko[k] = v
for rp in glob.glob(os.path.join(ROOT, "pack", "resourcepacks", "*.zip")):
    try: z = zipfile.ZipFile(rp)
    except Exception: continue
    for n in z.namelist():
        m = LANG.search(n)
        if m and m.group(2) == "ko_kr":
            for k, v in load(z.read(n)).items(): ko[k] = v
TAB = re.compile(r"itemGroup|creativetab|creative_tab|(^|\.)tab(\.|$)|_tab$|\.group$", re.I)
missing = {k: {"en": v[0], "jar": v[1]} for k, v in en.items() if k not in ko or (TAB.search(k) and ko[k].strip() == v[0].strip())}
json.dump(missing, open(out_path, "w"), ensure_ascii=False, indent=0)
json.dump({k: v for k, v in ko.items() if isinstance(v, str)}, open(os.path.join(os.path.dirname(out_path), "ko_all.json"), "w"), ensure_ascii=False, indent=0)
json.dump({k: v[0] for k, v in en.items()}, open(os.path.join(os.path.dirname(out_path), "en_all.json"), "w"), ensure_ascii=False, indent=0)
from collections import Counter
c = Counter(v["jar"] for v in missing.values())
print("총", len(missing))
for j, n in c.most_common(): print(f"  {n:5d} {j}")
