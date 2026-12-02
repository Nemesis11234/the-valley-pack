"""모드 아이템 클래스에 코드로 박힌 설명 문구(Component.literal)를 뽑아 json으로 저장 (한글 패치용).
사용: python scripts/hover_literals.py <폴더> <출력 json>"""
import json, os, re, struct, sys, zipfile
out = sys.argv[2]
sys.argv = [sys.argv[0], sys.argv[1]]
import boot_test  # noqa: E402
boot_test.install_mods()

def strings(b):
    if b[:4] != b"\xca\xfe\xba\xbe": return [], []
    n = struct.unpack(">H", b[8:10])[0]; i = 10; utf = {}; sref = []; k = 1
    while k < n:
        t = b[i]
        if t == 1:
            l = struct.unpack(">H", b[i+1:i+3])[0]; utf[k] = b[i+3:i+3+l].decode("utf-8", "replace"); i += 3 + l
        elif t in (3, 4, 9, 10, 11, 12, 17, 18): i += 5
        elif t in (5, 6): i += 9; k += 1
        elif t in (7, 16, 19, 20): i += 3
        elif t == 8: sref.append(struct.unpack(">H", b[i+1:i+3])[0]); i += 3
        elif t == 15: i += 4
        else: return [], []
        k += 1
    return [utf.get(x, "") for x in sref], list(utf.values())

res = {}
d = os.path.join(boot_test.SERVER, "mods")
for jar in sorted(os.listdir(d)):
    if not jar.endswith(".jar"): continue
    try: z = zipfile.ZipFile(os.path.join(d, jar))
    except Exception: continue
    for n in z.namelist():
        if not n.endswith(".class"): continue
        b = z.read(n)
        if b"m_237113_" not in b or b"m_7373_" not in b: continue  # Component.literal + appendHoverText
        lits, _ = strings(b)
        lits = [s for s in lits if re.search(r"[A-Za-z]{2,}", s) and " " in s and not re.search(r"[/.][a-z_]+[/.]|^[a-z_]+:[a-z_]", s)]
        if lits: res[f"{jar}::{n}"] = lits
json.dump(res, open(out, "w"), ensure_ascii=False, indent=0)
print("classes", len(res), "strings", sum(len(v) for v in res.values()))
