"""
Hunter x Hunter top 40 -> ~/Downloads/Characters/Hunter x Hunter/
Setup (once):  py -m pip install requests pillow
Run:           py hxh_top40.py

Rank = curated prominence order (Fandom has no public popularity ranking).
"""
import csv, io, re, sys, time
from pathlib import Path
from urllib.parse import quote

import requests
from PIL import Image

WIKI = "hunterxhunter"
OUT = Path.home() / "Downloads" / "Characters" / "Hunter x Hunter"
API_UA = {"User-Agent": "CharacterCollector/1.0 (personal use)"}
BROWSER_UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
              "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36")

NAMES = [
    "Gon Freecss", "Killua Zoldyck", "Kurapika", "Leorio Paradinight", "Hisoka Morow",
    "Chrollo Lucilfer", "Meruem", "Isaac Netero", "Ging Freecss", "Illumi Zoldyck",
    "Biscuit Krueger", "Kite", "Neferpitou", "Feitan Portor", "Komugi",
    "Silva Zoldyck", "Zeno Zoldyck", "Alluka Zoldyck", "Kalluto Zoldyck", "Pariston Hill",
    "Shaiapouf", "Menthuthuyoupi", "Uvogin", "Nobunaga Hazama", "Machi Komacine",
    "Phinks Magcub", "Shalnark", "Franklin Bordeau", "Pakunoda", "Shizuku Murasaki",
    "Kortopi", "Bonolenov", "Hanzo", "Wing", "Zushi",
    "Knuckle Bine", "Shoot McMahon", "Morel Mackernasey", "Tonpa", "Cheadle Yorkshire",
]
assert len(NAMES) == 40 and len(set(NAMES)) == 40, "list must be 40 unique names"


def api(**params):
    params.update(format="json", formatversion=2)
    for attempt in range(3):
        try:
            r = requests.get(f"https://{WIKI}.fandom.com/api.php", params=params,
                             headers=API_UA, timeout=30)
            r.raise_for_status()
            return r.json()
        except Exception:
            time.sleep(1.5 * (attempt + 1))
    return {}


def page_info(title):
    d = api(action="query", titles=title, redirects=1, prop="pageimages",
            piprop="original", pilicense="any")
    pages = d.get("query", {}).get("pages", [])
    if pages and not pages[0].get("missing"):
        return pages[0]["title"], pages[0].get("original", {}).get("source")
    return None, None


def resolve(name):
    title, img = page_info(name)
    if title:
        return title, img
    d = api(action="query", list="search", srsearch=name, srlimit=1, srnamespace=0)
    hits = d.get("query", {}).get("search", [])
    return page_info(hits[0]["title"]) if hits else (None, None)


def infobox_image(title):
    d = api(action="parse", page=title, prop="text", redirects=1)
    html = d.get("parse", {}).get("text", "")
    m = re.search(r'(https://static\.wikia\.nocookie\.net/[^"\s]+?\.(?:png|jpe?g|webp|gif)[^"\s]*)',
                  html, re.I)
    return re.sub(r"/revision/latest/.*?(\?cb=|$)", r"/revision/latest\1", m.group(1)) if m else None


def save_png(url, dest):
    headers = {"User-Agent": BROWSER_UA, "Referer": f"https://{WIKI}.fandom.com/",
               "Accept": "image/avif,image/webp,image/png,image/*,*/*;q=0.8"}
    last = None
    for attempt in range(4):
        try:
            r = requests.get(url, headers=headers, timeout=60)
            if r.status_code in (403, 429):
                last = requests.HTTPError(f"{r.status_code} for {url}")
                time.sleep(3 * (attempt + 1))
                continue
            r.raise_for_status()
            break
        except requests.RequestException as e:
            last = e
            time.sleep(2 * (attempt + 1))
    else:
        raise last
    img = Image.open(io.BytesIO(r.content))
    if img.mode not in ("RGB", "RGBA"):
        img = img.convert("RGBA")
    img.save(dest, "PNG", optimize=True)


def slug(s):
    return re.sub(r"[^A-Za-z0-9]+", "_", re.sub(r"\(.*?\)", "", s)).strip("_").lower()


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    rows, problems, seen = [], [], set()
    for rank, name in enumerate(NAMES, 1):
        title, img_url = resolve(name)
        fname = f"{rank:02d}_{slug(title or name)}.png"
        if not title:
            problems.append(f"#{rank} {name}: page not found")
            rows.append([rank, name, "", fname])
            print(f"  x {rank:02d} {name} (no page)")
            continue
        if title in seen:
            problems.append(f"#{rank} {name}: duplicate page {title}")
        seen.add(title)
        slug_title = quote(title.replace(" ", "_"), safe="/:()_,!'.-")
        rows.append([rank, title, f"https://{WIKI}.fandom.com/wiki/{slug_title}", fname])
        try:
            img_url = img_url or infobox_image(title)
            if not img_url:
                raise RuntimeError("no image found")
            save_png(img_url, OUT / fname)
            print(f"  ok {rank:02d} {title}")
        except Exception as e:
            problems.append(f"#{rank} {title}: image failed ({e})")
            print(f"  x {rank:02d} {title} ({e})")
        time.sleep(1.0)

    with open(OUT / "hunter_x_hunter_characters.csv", "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(["Popularity rank", "Character name", "Wiki page URL", "Suggested filename"])
        w.writerows(rows)

    pngs = len(list(OUT.glob("*.png")))
    print(f"\nCSV rows: {len(rows)}/40   PNGs: {pngs}/40   Folder: {OUT}")
    if problems:
        (OUT / "_problems.txt").write_text("\n".join(problems), encoding="utf-8")
        print(f"{len(problems)} issue(s) logged to _problems.txt")
    else:
        print("All 40 characters resolved and saved.")


if __name__ == "__main__":
    sys.exit(main())
