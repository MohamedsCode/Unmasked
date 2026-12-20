"""
Top 50 per franchise -> ~/Downloads/Characters/<Franchise>/   (CSV + PNGs)

Setup (once):  py -m pip install requests pillow
Run:           py build_characters_top50.py

RESUMES: any rank that already has a PNG (and a row in the existing CSV) is
skipped, so re-running only fetches what's missing. Your earlier top-25/30
results keep their ranks; new characters are appended as ranks 26/31-50.

Rank = curated prominence order (Fandom has no public popularity ranking).
Frieren's curated list is shorter than 50, so ranks 26-50 are auto-filled from
the wiki's most-linked character pages (a popularity proxy) - check those.
"""
import csv, io, re, sys, time
from pathlib import Path
from urllib.parse import quote

import requests
from PIL import Image

ROOT = Path.home() / "Downloads" / "Characters"
TARGET = 50
API_UA = {"User-Agent": "CharacterCollector/1.0 (personal use)"}
BROWSER_UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
              "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36")

# folder: (wiki, title suffix, curated names in rank order, autofill_if_short)
FRANCHISES = {
    "Bleach": ("bleach", "", [
        "Ichigo Kurosaki", "Rukia Kuchiki", "Byakuya Kuchiki", "Kisuke Urahara", "Renji Abarai",
        "Orihime Inoue", "Yasutora Sado", "Uryū Ishida", "Tōshirō Hitsugaya", "Kenpachi Zaraki",
        "Yoruichi Shihōin", "Sōsuke Aizen", "Gin Ichimaru", "Kaname Tōsen", "Ulquiorra Cifer",
        "Grimmjow Jaegerjaquez", "Genryūsai Shigekuni Yamamoto", "Shunsui Kyōraku", "Jūshirō Ukitake",
        "Mayuri Kurotsuchi", "Sajin Komamura", "Soifon", "Rangiku Matsumoto", "Isshin Kurosaki",
        "Coyote Starrk", "Nelliel Tu Odelschwanck", "Yhwach", "Retsu Unohana", "Shūhei Hisagi",
        "Ikkaku Madarame",
        # 31-50
        "Yumichika Ayasegawa", "Nanao Ise", "Shinji Hirako", "Tier Harribel", "Baraggan Louisenbairn",
        "Nnoitra Gilga", "Szayelaporro Granz", "Zommari Rureaux", "Yammy Llargo", "Kon",
        "Jinta Hanakari", "Ururu Tsumugiya", "Tessai Tsukabishi", "Hiyori Sarugaki", "Kensei Muguruma",
        "Lisa Yadōmaru", "Rose Ōtoribashi", "Love Aikawa", "Ichibē Hyōsube", "Kūkaku Shiba"], False),
    "Demon Slayer": ("kimetsu-no-yaiba", "", [
        "Tanjiro Kamado", "Nezuko Kamado", "Zenitsu Agatsuma", "Inosuke Hashibira", "Kyojuro Rengoku",
        "Giyu Tomioka", "Shinobu Kocho", "Tengen Uzui", "Muzan Kibutsuji", "Gyomei Himejima",
        "Mitsuri Kanroji", "Sanemi Shinazugawa", "Obanai Iguro", "Muichiro Tokito", "Akaza",
        "Kokushibo", "Doma", "Kanao Tsuyuri", "Genya Shinazugawa", "Sakonji Urokodaki", "Daki",
        "Gyutaro", "Kagaya Ubuyashiki", "Yoriichi Tsugikuni", "Hantengu", "Gyokko", "Kaigaku",
        "Enmu", "Rui", "Tamayo",
        # 31-50
        "Yushiro", "Sabito", "Makomo", "Kanae Kocho", "Kyogai", "Susamaru", "Yahaba",
        "Aoi Kanzaki", "Hotaru Haganezuka", "Tanjuro Kamado", "Murata", "Kotetsu",
        "Sumi Nakahara", "Kiyo Terauchi", "Naho Takada", "Nichika Ubuyashiki",
        "Hinaki Ubuyashiki", "Kiriya Ubuyashiki", "Kie Kamado", "Zohakuten"], False),
    "One Piece": ("onepiece", "", [
        "Monkey D. Luffy", "Roronoa Zoro", "Nami", "Usopp", "Sanji", "Tony Tony Chopper",
        "Nico Robin", "Franky", "Brook", "Jinbe", "Portgas D. Ace", "Sabo",
        "Trafalgar D. Water Law", "Shanks", "Edward Newgate", "Gol D. Roger", "Dracule Mihawk",
        "Boa Hancock", "Monkey D. Garp", "Kaido", "Charlotte Linlin", "Marshall D. Teach",
        "Sakazuki", "Borsalino", "Kuzan", "Eustass Kid", "Donquixote Doflamingo", "Crocodile",
        "Nefertari Vivi", "Buggy",
        # 31-50
        "Smoker", "Silvers Rayleigh", "Monkey D. Dragon", "Yamato", "Kozuki Oden", "Enel",
        "Rob Lucci", "Bartholomew Kuma", "Koby", "Perona", "Gecko Moria", "Arlong", "Tashigi",
        "Carrot", "Bepo", "Vegapunk", "X Drake", "Basil Hawkins", "Jewelry Bonney",
        "Kozuki Momonosuke"], False),
    "Frieren": ("frieren", "", [
        "Frieren", "Fern", "Stark", "Himmel", "Heiter", "Eisen", "Sein", "Flamme", "Serie", "Aura",
        "Lügner", "Linie", "Draht", "Übel", "Land", "Denken", "Lawine", "Methode", "Wirbel",
        "Sense", "Qual", "Genau", "Ehre", "Edel", "Kanne"], True),   # 26-50 auto-filled
    "Marvel": ("marvel", " (Earth-616)", [
        "Peter Parker", "Anthony Stark", "Steven Rogers", "Thor Odinson", "Bruce Banner",
        "Natalia Romanova", "Clinton Barton", "T'Challa", "Stephen Strange", "Carol Danvers",
        "James Howlett", "Wade Wilson", "Wanda Maximoff", "Vision", "Scott Lang", "Janet Van Dyne",
        "Samuel Wilson", "James Barnes", "Peter Quill", "Gamora", "Groot", "Rocket Raccoon",
        "Reed Richards", "Susan Storm", "Ororo Munroe", "Scott Summers", "Jean Grey",
        "Henry McCoy", "Anna Marie", "Remy LeBeau", "Kurt Wagner", "Charles Xavier",
        "Piotr Rasputin", "Robert Drake", "Matthew Murdock", "Frank Castle", "Jonathan Storm",
        "Luke Cage", "Jessica Jones", "Daniel Rand", "Marc Spector", "Miles Morales (Earth-1610)",
        "Jennifer Walters", "Kamala Khan", "Norrin Radd", "Nicholas Fury", "Benjamin Grimm",
        "Shang-Chi", "Johnny Blaze", "Hank Pym"], False),
}


def api(wiki, **params):
    params.update(format="json", formatversion=2)
    for attempt in range(3):
        try:
            r = requests.get(f"https://{wiki}.fandom.com/api.php", params=params,
                             headers=API_UA, timeout=30)
            r.raise_for_status()
            return r.json()
        except Exception:
            time.sleep(1.5 * (attempt + 1))
    return {}


def page_info(wiki, title):
    d = api(wiki, action="query", titles=title, redirects=1, prop="pageimages",
            piprop="original", pilicense="any")
    pages = d.get("query", {}).get("pages", [])
    if pages and not pages[0].get("missing"):
        return pages[0]["title"], pages[0].get("original", {}).get("source")
    return None, None


def resolve(wiki, name, suffix):
    first = name + suffix if suffix and "(" not in name else name
    title, img = page_info(wiki, first)
    if title:
        return title, img
    d = api(wiki, action="query", list="search", srsearch=name, srlimit=1, srnamespace=0)
    hits = d.get("query", {}).get("search", [])
    return page_info(wiki, hits[0]["title"]) if hits else (None, None)


def infobox_image(wiki, title):
    d = api(wiki, action="parse", page=title, prop="text", redirects=1)
    html = d.get("parse", {}).get("text", "")
    m = re.search(r'(https://static\.wikia\.nocookie\.net/[^"\s]+?\.(?:png|jpe?g|webp|gif)[^"\s]*)',
                  html, re.I)
    return re.sub(r"/revision/latest/.*?(\?cb=|$)", r"/revision/latest\1", m.group(1)) if m else None


def autofill(wiki, exclude, need):
    """Most-linked pages that are in Category:Characters (popularity proxy)."""
    members = set()
    cont = {}
    while True:
        d = api(wiki, action="query", list="categorymembers", cmtitle="Category:Characters",
                cmlimit=500, cmnamespace=0, **cont)
        members.update(m["title"] for m in d.get("query", {}).get("categorymembers", []))
        if "continue" in d:
            cont = d["continue"]
        else:
            break
    d = api(wiki, action="query", list="querypage", qppage="Mostlinked", qplimit=500)
    ranked = [r["title"] for r in d.get("query", {}).get("querypage", {}).get("results", [])]
    out = [t for t in ranked if t in members and t not in exclude]
    return out[:need]


def save_png(url, dest, wiki):
    headers = {"User-Agent": BROWSER_UA, "Referer": f"https://{wiki}.fandom.com/",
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


def load_old(csv_path):
    rows = {}
    if csv_path.exists():
        with open(csv_path, newline="", encoding="utf-8-sig") as f:
            for r in csv.reader(f):
                if r and r[0].isdigit():
                    rows[int(r[0])] = r
    return rows


def main():
    problems = []
    grand_rows = grand_png = 0
    for folder, (wiki, suffix, names, fill) in FRANCHISES.items():
        out = ROOT / folder
        out.mkdir(parents=True, exist_ok=True)
        csv_path = out / f"{folder.replace(' ', '_').lower()}_characters.csv"
        old = load_old(csv_path)

        names = list(names)
        if fill and len(names) < TARGET:
            used = {r[1] for r in old.values()} | set(names)
            names += autofill(wiki, used, TARGET - len(names))
        if len(names) != TARGET:
            problems.append(f"{folder}: only {len(names)} names available, wanted {TARGET}")
        assert len(set(names)) == len(names), f"{folder}: duplicate names"

        print(f"\n=== {folder} ({len(names)}) ===")
        rows, seen = [], set()
        for rank, name in enumerate(names, 1):
            have_png = next(iter(out.glob(f"{rank:02d}_*.png")), None)
            if have_png and rank in old and old[rank][2]:
                rows.append(old[rank])
                seen.add(old[rank][1])
                print(f"  = {rank:02d} {old[rank][1]} (already done)")
                continue

            title, img_url = resolve(wiki, name, suffix)
            fname = f"{rank:02d}_{slug(title or name)}.png"
            if not title:
                problems.append(f"{folder} #{rank} {name}: page not found")
                rows.append([rank, name, "", fname])
                print(f"  x {rank:02d} {name} (no page)")
                continue
            if title in seen:
                problems.append(f"{folder} #{rank} {name}: duplicate page {title}")
            seen.add(title)
            slug_title = quote(title.replace(" ", "_"), safe="/:()_,!'.-")
            clean = re.sub(r" \(Earth-\d+\)$", "", title)
            rows.append([rank, clean, f"https://{wiki}.fandom.com/wiki/{slug_title}", fname])
            if have_png:
                print(f"  = {rank:02d} {title} (image already saved)")
                continue
            try:
                img_url = img_url or infobox_image(wiki, title)
                if not img_url:
                    raise RuntimeError("no image found")
                save_png(img_url, out / fname, wiki)
                print(f"  ok {rank:02d} {title}")
            except Exception as e:
                problems.append(f"{folder} #{rank} {title}: image failed ({e})")
                print(f"  x {rank:02d} {title} ({e})")
            time.sleep(1.0)

        with open(csv_path, "w", newline="", encoding="utf-8-sig") as f:
            w = csv.writer(f)
            w.writerow(["Popularity rank", "Character name", "Wiki page URL", "Suggested filename"])
            w.writerows(rows)
        pngs = len(list(out.glob("*.png")))
        grand_rows += len(rows)
        grand_png += pngs
        print(f"  -> {folder}: {len(rows)} CSV rows, {pngs} PNGs")

    total = TARGET * len(FRANCHISES)
    print(f"\nTOTAL: {grand_rows}/{total} CSV rows, {grand_png}/{total} PNGs")
    if problems:
        (ROOT / "_problems.txt").write_text("\n".join(problems), encoding="utf-8")
        print(f"{len(problems)} issue(s) logged to {ROOT / '_problems.txt'}  (re-run to retry)")
    else:
        print("All characters resolved and saved.")


if __name__ == "__main__":
    sys.exit(main())
