"""모드 jar 안에서 문자열을 찾아 어느 파일에 있는지 출력 (번역 조사용). 사용: python scripts/search_jars.py <폴더> <찾을 문자열>"""
import os, sys, zipfile
pat = sys.argv[2].encode()
sys.argv = [sys.argv[0], sys.argv[1]]
import boot_test  # noqa: E402
boot_test.install_mods()
d = os.path.join(boot_test.SERVER, "mods")
for jar in sorted(os.listdir(d)):
    if not jar.endswith(".jar"): continue
    try: z = zipfile.ZipFile(os.path.join(d, jar))
    except Exception: continue
    for n in z.namelist():
        try: b = z.read(n)
        except Exception: continue
        i = b.find(pat)
        if i >= 0:
            print(f"{jar} :: {n} :: {b[max(0,i-300):i+300]!r}")
