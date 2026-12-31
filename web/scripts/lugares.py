"""Arma public/lugares.json: cada distrito del Perú y las ciudades de la costa pacífica de América, con el tramo de mar que les toca.

Se corre a mano solo si cambian las listas:
  python scripts/lugares.py <ubigeo-peru-aumentado> <ciudades.json> <una capa .png>
Fuentes: ubigeo-peru-aumentado (MIT, con códigos INEI) y GeoNames (CC BY 4.0, paquete all-the-cities).
"""
import csv, json, sys, unicodedata
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
from PIL import Image

LATS, LONS = 29.875 - 0.25 * np.arange(240), 120.125 + 0.25 * np.arange(680) - 360
PORTS = {"tumbes": (-3.5, -80.6), "paita": (-5.09, -81.2), "chimbote": (-9.08, -78.65), "callao": (-12.06, -77.2), "pisco": (-13.71, -76.3), "ilo": (-17.64, -71.4)}
COUNTRIES = {"EC": "Ecuador", "CO": "Colombia", "PA": "Panamá", "CR": "Costa Rica", "NI": "Nicaragua", "HN": "Honduras", "SV": "El Salvador", "GT": "Guatemala", "MX": "México", "CL": "Chile"}
SMALL = {"DE", "DEL", "LA", "LAS", "LOS", "EL", "Y", "EN", "AL"}


def km(lat, lon, lats, lons):
    p, q, a, o = map(np.radians, (lat, lon, lats, lons))
    h = np.sin((a - p) / 2) ** 2 + np.cos(a) * np.cos(p) * np.sin((o - q) / 2) ** 2
    return 2 * 6371 * np.arcsin(np.sqrt(h))


def plain(s):
    # la eñe es otra letra: se conserva
    return "".join(c for c in unicodedata.normalize("NFD", s.replace("ñ", "\0").replace("Ñ", "\1")) if not unicodedata.combining(c)).replace("\0", "ñ").replace("\1", "Ñ").upper()


def pacific(layer):
    """Celdas de mar unidas al Pacífico central: deja fuera el Caribe y el golfo de México."""
    sea = np.asarray(Image.open(layer)) > 0
    seen, stack = np.zeros_like(sea), [(120, 400)]
    while stack:
        j, i = stack.pop()
        if 0 <= j < 240 and 0 <= i < 680 and sea[j, i] and not seen[j, i]:
            seen[j, i] = True
            stack += [(j + 1, i), (j - 1, i), (j, i + 1), (j, i - 1)]
    return sea, seen


def main(ubigeo, cities, layer):
    sea, ocean = pacific(layer)
    land = np.pad(~sea, 1)
    beside = land[:-2, 1:-1] | land[2:, 1:-1] | land[1:-1, :-2] | land[1:-1, 2:]
    jj, ii = np.nonzero(ocean & beside & (LONS > -119)[None, :])
    edge_lat, edge_lon = LATS[jj], LONS[ii]

    rows = list(csv.DictReader(open(Path(ubigeo) / "ubigeo_distrito.csv", encoding="utf8")))
    towns = json.load(open(cities))
    accents = defaultdict(Counter)
    for text in [r["capital"] for r in rows] + [r["capital"] for r in csv.DictReader(open(Path(ubigeo) / "ubigeo_provincia.csv", encoding="utf8"))] + [t[0] for t in towns if t[1] == "PE"]:
        for w in text.replace("-", " ").split():
            accents[plain(w)][w] += 1

    def nice(name):
        out = []
        for i, w in enumerate(name.split()):
            best = next((x for x, _ in accents[plain(w)].most_common() if x.lower() != plain(x).lower()), None)
            total = sum(accents[plain(w)].values())
            word = best if best and sum(n for x, n in accents[plain(w)].items() if x.lower() == best.lower()) * 2 >= total else w.capitalize()
            word = word[0].upper() + word[1:].lower()
            out.append(word.lower() if i and plain(w) in SMALL else word)
        return " ".join(out)

    points, parents, places = [], [], []

    def point(lat, lon):
        """Punto de costa del lugar. Si un puerto con historia está cerca, se usa ese."""
        d = km(lat, lon, edge_lat, edge_lon)
        k = int(d.argmin())
        a, o = float(edge_lat[k]), float(edge_lon[k])
        port = min(PORTS, key=lambda p: km(a, o, *PORTS[p]))
        if km(a, o, *PORTS[port]) <= 60:
            return port, float(d[k])
        for n, (la, lo) in enumerate(points):
            if km(a, o, la, lo) < 30:
                return n, float(d[k])
        points.append((a, o))
        return len(points) - 1, float(d[k])

    def parent(text):
        if text not in parents:
            parents.append(text)
        return parents.index(text)

    known = [r for r in rows if r["latitude"] not in ("", "NA")]
    for r in rows:
        ref = r
        if r["latitude"] in ("", "NA"):  # distritos nuevos sin ubicación: la de la capital de su provincia
            ref = next(x for x in known if (x["departamento"], x["provincia"]) == (r["departamento"], r["provincia"]))
        lat, lon, alt = float(ref["latitude"]), float(ref["longitude"]), float(ref["altitude"])
        to, away = point(lat, lon) if km(lat, lon, edge_lat, edge_lon).min() < 130 and alt < 1000 else (None, 999)
        dept, prov = r["departamento"], r["provincia"]
        if to is None:
            zone = "S" if dept in ("PUNO", "CUSCO") else "I"
        else:
            zone = "N" if dept in ("TUMBES", "PIURA", "LAMBAYEQUE") else "L" if prov in ("LIMA", "CALLAO") else "C"
        places.append([r["inei"] if r["inei"] != "NA" else f"pe-{plain(r['distrito']).lower().replace(' ', '-')}-{plain(prov).lower().replace(' ', '-')}", nice(r["distrito"]), parent(f"{nice(prov)}, {nice(dept)}" if prov != dept else nice(prov)), zone, to, round(lat, 2), round(lon, 2)])
        if r["capital"] not in ("", "NA") and plain(r["capital"]) != plain(r["distrito"]):
            places[-1].append(r["capital"])  # Talara, Chosica, Vitarte: así los conoce la gente

    best = {}
    for name, code, _, people, lat, lon, _ in sorted(towns, key=lambda t: -t[3]):
        if code not in COUNTRIES or people < 3000 or abs(lat) > 29.5 or (code, plain(name)) in best:
            continue
        if km(lat, lon, edge_lat, edge_lon).min() < 80:
            best[code, plain(name)] = (name, lat, lon)
    for (code, _), (name, lat, lon) in best.items():
        to, _ = point(lat, lon)
        places.append([f"{code.lower()}-{plain(name).lower().replace(' ', '-')}", name, parent(COUNTRIES[code]), code, to, round(lat, 2), round(lon, 2)])

    out = {"points": [[round(a, 3), round(o, 3)] for a, o in points], "parents": parents, "places": places}
    target = Path(__file__).parents[1] / "public/lugares.json"
    target.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf8")
    print(target.stat().st_size, "bytes;", len(points), "puntos;", Counter(p[3] for p in places))


if __name__ == "__main__":
    main(*sys.argv[1:])
