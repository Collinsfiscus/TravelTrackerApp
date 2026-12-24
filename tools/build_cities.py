import io, os
PROJ = r"C:/Users/colli/Desktop/Travel App"
admin1 = {}
for line in io.open("admin1CodesASCII.txt", encoding="utf-8"):
    p = line.rstrip("\n").split("\t")
    if len(p) >= 2: admin1[p[0]] = p[1]

rows = []
for line in io.open("cities15000.txt", encoding="utf-8"):
    p = line.rstrip("\n").split("\t")
    if len(p) < 15: continue
    name, lat, lon, cc, a1, pop = p[1], p[4], p[5], p[8], p[10], p[14]
    region = admin1.get(cc + "." + a1, "")
    try: pop = int(pop)
    except: pop = 0
    rows.append((pop, name, region, a1, cc, round(float(lat),3), round(float(lon),3)))

rows.sort(key=lambda r: -r[0])
num = lambda v: ("%.3f" % v).rstrip("0").rstrip(".")
txt = "\n".join("\t".join([n, reg, a1, cc, num(la), num(lo)]) for _, n, reg, a1, cc, la, lo in rows)
path = os.path.join(PROJ, "data", "cities.txt")
io.open(path, "w", encoding="utf-8", newline="\n").write(txt)
print("rows:", len(rows), "| bytes:", os.path.getsize(path))
for want in ("Austin", "Denver", "Honolulu", "Paris"):
    for _, n, reg, a1, cc, la, lo in rows:
        if n == want:
            print(" ", n, "|", reg, "|", a1, "|", cc); break
