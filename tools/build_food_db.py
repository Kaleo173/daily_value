"""Build the app's offline food database (app/data/foods.json) from USDA FoodData Central.

Sources (public domain, https://fdc.nal.usda.gov):
  * SR Legacy (2018-04)  - ~7,800 generic foods with the most complete micronutrient data
  * FNDDS / Survey foods - ~5,400 "as eaten" foods and mixed dishes (pizza, burritos, ...)

Usage:  python tools/build_food_db.py
The zips are downloaded into tools/.cache/ on first run and reused afterwards.
Only the Python standard library is used.
"""
from __future__ import annotations

import csv
import io
import json
import math
import sys
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "tools" / ".cache"
OUT = ROOT / "app" / "data" / "foods.json"

SOURCES = {
    "sr": ("https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_csv_2018-04.zip",
           CACHE / "sr_legacy" / "sr.zip"),
    "fndds": ("https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_survey_food_csv_2024-10-31.zip",
              CACHE / "survey" / "survey.zip"),
}

# Output nutrient order -> USDA legacy nutrient number. Keep in sync with app/js/nutrients.js (DB_KEYS).
# Amino acids are last so FNDDS rows (which lack them) can drop trailing nulls.
DIRECT = [
    ("kcal", "208"), ("prot", "203"), ("fat", "204"), ("carb", "205"), ("fiber", "291"),
    ("sugar", "269"), ("starch", "209"), ("alc", "221"), ("caf", "262"), ("water", "255"),
    ("sat", "606"), ("mono", "645"), ("poly", "646"), ("trans", "605"), ("cholest", "601"),
    ("o3", None), ("o6", None),
    ("vitA", "320"), ("vitC", "401"), ("vitD", "328"), ("vitE", "323"), ("vitK", "430"),
    ("b1", "404"), ("b2", "405"), ("b3", "406"), ("b5", "410"), ("b6", "415"),
    ("folate", "435"), ("b12", "418"), ("choline", "421"),
    ("ca", "301"), ("cu", "312"), ("fe", "303"), ("mg", "304"), ("mn", "315"),
    ("p", "305"), ("k", "306"), ("se", "317"), ("na", "307"), ("zn", "309"),
    ("trp", "501"), ("thr", "502"), ("ile", "503"), ("leu", "504"), ("lys", "505"),
    ("met", "506"), ("cys", "507"), ("phe", "508"), ("tyr", "509"), ("val", "510"), ("his", "512"),
]
KEYS = [k for k, _ in DIRECT]
NEEDED_NBRS = {n for _, n in DIRECT if n} | {"851", "619", "629", "621", "631", "675", "618", "853", "620"}


def download(url: str, dest: Path) -> None:
    if dest.exists() and dest.stat().st_size > 0:
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    print(f"Downloading {url} ...", flush=True)
    req = urllib.request.Request(url, headers={"User-Agent": "food-db-builder/1.0"})
    with urllib.request.urlopen(req, timeout=300) as r, open(dest, "wb") as f:
        while chunk := r.read(1 << 20):
            f.write(chunk)


def reader(z: zipfile.ZipFile, name: str):
    member = next(i for i in z.namelist() if i.endswith("/" + name))
    return csv.DictReader(io.TextIOWrapper(z.open(member), encoding="utf-8"))


def sig(x: float) -> float | int:
    """Round to 3 significant figures, dropping noise below 0.001."""
    if x is None:
        return None
    if abs(x) < 0.001:
        return 0
    digits = 3 - int(math.floor(math.log10(abs(x)))) - 1
    v = round(x, max(digits, 0))
    return int(v) if v == int(v) else v


def fmt_amount(a: str) -> str:
    try:
        f = float(a)
    except ValueError:
        return a
    return str(int(f)) if f == int(f) else f"{f:g}"


def derive(vals: dict[str, float]) -> list:
    """vals maps legacy nutrient number -> amount per 100 g."""
    row = []
    for key, nbr in DIRECT:
        if nbr:
            row.append(vals.get(nbr))
        elif key == "o3":
            ala = vals.get("851", vals.get("619"))
            parts = [ala, vals.get("629"), vals.get("621"), vals.get("631")]
            row.append(None if all(p is None for p in parts) else sum(p or 0 for p in parts))
        elif key == "o6":
            la = vals.get("675", vals.get("618"))
            aa = vals.get("853", vals.get("620"))
            row.append(None if la is None and aa is None else (la or 0) + (aa or 0))
    row = [sig(v) for v in row]
    while row and row[-1] is None:
        row.pop()
    return row


def order_survey_portions(portions: list) -> list:
    """Put the USDA 'typical serving' first, under a descriptive name when one has the same weight
    (so a banana defaults to '1 banana', not 'typical serving')."""
    typical = next((p for p in portions if p[0] == "typical serving"), None)
    if not typical:
        return portions
    rest = [p for p in portions if p is not typical]
    same = next((p for p in rest if abs(p[1] - typical[1]) < 0.5 and p[0].startswith("1 ")), None)
    if same:
        return [same] + [p for p in rest if p is not same]
    return [typical] + rest


def build_source(tag: str, zpath: Path, categories: list[str], cat_index: dict[str, int]) -> list:
    z = zipfile.ZipFile(zpath)
    src_code = 0 if tag == "sr" else 1

    # nutrient id -> legacy number (SR uses FDC ids; the survey file already uses numbers)
    id_to_nbr: dict[str, str] = {}
    for r in reader(z, "nutrient.csv"):
        id_to_nbr[r["id"]] = (r.get("nutrient_nbr") or "").split(".")[0]

    cat_names: dict[str, str] = {}
    if tag == "sr":
        for r in reader(z, "food_category.csv"):
            cat_names[r["id"]] = r["description"]
    else:
        for r in reader(z, "wweia_food_category.csv"):
            cat_names[r["wweia_food_category"]] = r["wweia_food_category_description"]

    foods: dict[str, dict] = {}
    for r in reader(z, "food.csv"):
        foods[r["fdc_id"]] = {"name": r["description"].strip(), "cat": r["food_category_id"], "v": {}, "p": []}

    for r in reader(z, "food_nutrient.csv"):
        f = foods.get(r["fdc_id"])
        if f is None or not r["amount"]:
            continue
        nid = r["nutrient_id"]
        nbr = nid if tag == "fndds" else id_to_nbr.get(nid, "")
        if nbr in NEEDED_NBRS:
            f["v"][nbr] = float(r["amount"])

    for r in reader(z, "food_portion.csv"):
        f = foods.get(r["fdc_id"])
        if f is None:
            continue
        try:
            g = float(r["gram_weight"])
        except ValueError:
            continue
        if g <= 0:
            continue
        if tag == "sr":
            mod = r["modifier"].strip() or r["portion_description"].strip()
            if not mod:
                continue
            label = f"{fmt_amount(r['amount'] or '1')} {mod}"
        else:
            label = r["portion_description"].strip()
            if label.lower().startswith("guideline amount"):
                continue  # survey-coding aids, not real servings
            if label.lower() == "quantity not specified":
                label = "typical serving"
        if all(existing[0] != label for existing in f["p"]):
            f["p"].append([label, sig(g)])

    out = []
    for fdc_id, f in foods.items():
        if "208" not in f["v"]:
            continue
        if tag == "fndds":
            f["p"] = order_survey_portions(f["p"])
        cname = cat_names.get(f["cat"], "")
        if cname not in cat_index:
            cat_index[cname] = len(categories)
            categories.append(cname)
        out.append([int(fdc_id), f["name"], src_code, cat_index[cname], derive(f["v"]), f["p"]])
    print(f"  {tag}: {len(out)} foods", flush=True)
    return out


def main() -> int:
    for url, dest in SOURCES.values():
        download(url, dest)
    categories: list[str] = []
    cat_index: dict[str, int] = {}
    foods = []
    for tag, (_, path) in SOURCES.items():
        foods += build_source(tag, path, categories, cat_index)
    foods.sort(key=lambda f: f[1].lower())
    payload = {
        "v": 1,
        "keys": KEYS,
        "sources": ["USDA SR Legacy", "USDA FNDDS"],
        "categories": categories,
        "foods": foods,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print(f"Wrote {OUT} ({OUT.stat().st_size / 1e6:.1f} MB, {len(foods)} foods)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
