"""모드 jar 안에서 문자열을 찾아 어느 파일에 있는지 출력 (번역 조사용). 사용: python scripts/search_jars.py <폴더> <찾을 문자열>"""
import gzip, os, sys, zipfile
pat = sys.argv[2].encode()
DUMP = sys.argv[2].startswith("DUMPJAR:")  # DUMPJAR:<jar 이름 일부> 이면 그 jar 클래스의 문자열 상수를 전부 출력
sys_dump = sys.argv[2].split(":",1)[1] if sys.argv[2].startswith("DUMPJAR:") else ""
sys_cat = sys.argv[2].split(":",1)[1] if sys.argv[2].startswith("CAT:") else ""
sys.argv = [sys.argv[0], sys.argv[1]]
import boot_test  # noqa: E402
boot_test.install_mods()
d = os.path.join(boot_test.SERVER, "mods")
for jar in sorted(os.listdir(d)):
    if not jar.endswith(".jar"): continue
    try: z = zipfile.ZipFile(os.path.join(d, jar))
    except Exception: continue
    if DUMP:
        if sys_dump not in jar: continue
        print("JAR", jar, "files:", ", ".join(z.namelist()), flush=True)
        import re as _re
        for n in z.namelist():
            if n.endswith(".class") or n.endswith(".json"):
                b = z.read(n)
                strs = sorted(set(x.decode("utf-8","ignore") for x in _re.findall(rb"[ -~]{6,}", b)))
                print(n, "::", [x for x in strs if not x.startswith(("(L","L","()","[L")) ][:400])
        continue
    if sys_cat:
        for n in z.namelist():
            if sys_cat in n:
                print("FILE", jar, n); print(z.read(n).decode("utf-8","ignore")[:6000], flush=True)
        continue
    for n in z.namelist():
        try: b = z.read(n)
        except Exception: continue
        if n.endswith(".nbt"):
            try: b = gzip.decompress(b)
            except Exception: pass
        i = b.find(pat)
        if i >= 0:
            print(f"{jar} :: {n} :: {b[max(0,i-300):i+300]!r}")
