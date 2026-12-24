import json, io, os
PROJ = r"C:/Users/colli/Desktop/Travel App"

# ---- complete ISO 3166-1 name map (independent of the map shapes) ----
names = {}
with io.open("countryInfo.txt", encoding="utf-8") as f:
    for line in f:
        if line.startswith("#"): continue
        p = line.rstrip("\n").split("\t")
        if len(p) > 4 and len(p[0]) == 2:
            names[p[0]] = p[4]
with io.open(os.path.join(PROJ, "data", "country-names.json"), "w", encoding="utf-8") as f:
    json.dump(names, f, ensure_ascii=False, separators=(",", ":"))
print("iso names:", len(names), "| SG =", names.get("SG"))

# ---- 50m shapes, slimmed ----
gj = json.load(io.open("ne50.geojson", encoding="utf-8"))

def rnd(c, nd):
    if isinstance(c[0], (int, float)):
        return [round(c[0], nd), round(c[1], nd)]
    return [rnd(x, nd) for x in c]

feats, seen = [], set()
for ft in gj["features"]:
    pr = ft["properties"]
    iso = pr.get("ISO_A2_EH") or pr.get("ISO_A2") or ""
    if iso in ("-99", "", None): continue
    nm = names.get(iso) or pr.get("NAME") or pr.get("ADMIN")
    feats.append({"type": "Feature",
                  "properties": {"iso": iso, "name": nm},
                  "geometry": {"type": ft["geometry"]["type"],
                               "coordinates": rnd(ft["geometry"]["coordinates"], 2)}})
    seen.add(iso)

out = {"type": "FeatureCollection", "features": feats}
path = os.path.join(PROJ, "data", "countries.geojson")
with io.open(path, "w", encoding="utf-8") as f:
    json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
print("features:", len(feats), "| bytes:", os.path.getsize(path))
print("has SG shape:", "SG" in seen, "| has MT:", "MT" in seen, "| has BH:", "BH" in seen)
