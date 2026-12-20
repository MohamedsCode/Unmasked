"""
Builds  ~/Downloads/Characters/<Franchise>/  with a CSV + PNG per character.

Setup (once):   pip install requests pillow
Run:            python build.py
HxH roster:     python build.py --hxh  (CSV only, checks local PNGs)

Popularity rank = curated prominence order (Fandom exposes no public
popularity ranking). Edit the lists below to reorder or swap characters.
"""
import argparse, csv, io, re, sys, time
from pathlib import Path
from urllib.parse import quote

import requests
from PIL import Image

ROOT = Path.home() / "Downloads" / "Characters"
UA = {"User-Agent": "CharacterCollector/1.0 (personal use)"}

# folder name: (wiki subdomain, expected count, title suffix, [names in popularity order])
FRANCHISES = {
    "Bleach": ("bleach", 30, "", [
        "Ichigo Kurosaki", "Rukia Kuchiki", "Byakuya Kuchiki", "Kisuke Urahara", "Renji Abarai",
        "Orihime Inoue", "Yasutora Sado", "Uryū Ishida", "Tōshirō Hitsugaya", "Kenpachi Zaraki",
        "Yoruichi Shihōin", "Sōsuke Aizen", "Gin Ichimaru", "Kaname Tōsen", "Ulquiorra Cifer",
        "Grimmjow Jaegerjaquez", "Genryūsai Shigekuni Yamamoto", "Shunsui Kyōraku", "Jūshirō Ukitake",
        "Mayuri Kurotsuchi", "Sajin Komamura", "Soifon", "Rangiku Matsumoto", "Isshin Kurosaki",
        "Coyote Starrk", "Nelliel Tu Odelschwanck", "Yhwach", "Retsu Unohana", "Shūhei Hisagi",
        "Ikkaku Madarame"]),
    "Demon Slayer": ("kimetsu-no-yaiba", 30, "", [
        "Tanjiro Kamado", "Nezuko Kamado", "Zenitsu Agatsuma", "Inosuke Hashibira", "Kyojuro Rengoku",
        "Giyu Tomioka", "Shinobu Kocho", "Tengen Uzui", "Muzan Kibutsuji", "Gyomei Himejima",
        "Mitsuri Kanroji", "Sanemi Shinazugawa", "Obanai Iguro", "Muichiro Tokito", "Akaza",
        "Kokushibo", "Doma", "Kanao Tsuyuri", "Genya Shinazugawa", "Sakonji Urokodaki", "Daki",
        "Gyutaro", "Kagaya Ubuyashiki", "Yoriichi Tsugikuni", "Hantengu", "Gyokko", "Kaigaku",
        "Enmu", "Rui", "Tamayo"]),
    "One Piece": ("onepiece", 30, "", [
        "Monkey D. Luffy", "Roronoa Zoro", "Nami", "Usopp", "Sanji", "Tony Tony Chopper",
        "Nico Robin", "Franky", "Brook", "Jinbe", "Portgas D. Ace", "Sabo",
        "Trafalgar D. Water Law", "Shanks", "Edward Newgate", "Gol D. Roger", "Dracule Mihawk",
        "Boa Hancock", "Monkey D. Garp", "Kaido", "Charlotte Linlin", "Marshall D. Teach",
        "Sakazuki", "Borsalino", "Kuzan", "Eustass Kid", "Donquixote Doflamingo", "Crocodile",
        "Nefertari Vivi", "Buggy"]),
    "Frieren": ("frieren", 25, "", [
        "Frieren", "Fern", "Stark", "Himmel", "Heiter", "Eisen", "Sein", "Flamme", "Serie", "Aura",
        "Lügner", "Linie", "Draht", "Übel", "Land", "Denken", "Lawine", "Methode", "Wirbel",
        "Sense", "Qual", "Genau", "Ehre", "Edel", "Kanne"]),
    "Marvel": ("marvel", 50, " (Earth-616)", [
        "Peter Parker", "Anthony Stark", "Steven Rogers", "Thor Odinson", "Bruce Banner",
        "Natalia Romanova", "Clinton Barton", "T'Challa", "Stephen Strange", "Carol Danvers",
        "James Howlett", "Wade Wilson", "Wanda Maximoff", "Vision", "Scott Lang", "Janet Van Dyne",
        "Samuel Wilson", "James Barnes", "Peter Quill", "Gamora", "Groot", "Rocket Raccoon",
        "Reed Richards", "Susan Storm", "Ororo Munroe", "Scott Summers", "Jean Grey",
        "Henry McCoy", "Anna Marie", "Remy LeBeau", "Kurt Wagner", "Charles Xavier",
        "Piotr Rasputin", "Robert Drake", "Matthew Murdock", "Frank Castle", "Jonathan Storm",
        "Luke Cage", "Jessica Jones", "Daniel Rand", "Marc Spector", "Miles Morales (Earth-1610)",
        "Jennifer Walters", "Kamala Khan", "Norrin Radd", "Nicholas Fury", "Benjamin Grimm",
        "Shang-Chi", "Johnny Blaze", "Hank Pym"]),
}

def api(wiki, **params):
    params.update(format="json", formatversion=2)
    for attempt in range(3):
        try:
            r = requests.get(f"https://{wiki}.fandom.com/api.php", params=params, headers=UA, timeout=30)
            r.raise_for_status()
            return r.json()
        except Exception:
            time.sleep(1.5 * (attempt + 1))
    return {}

def resolve(wiki, name, suffix):
    """Return (canonical_title, image_url or None)."""
    candidates = [name + suffix if suffix and "(" not in name else name]
    for title in candidates:
        d = api(wiki, action="query", titles=title, redirects=1,
                prop="pageimages", piprop="original", pilicense="any")
        pages = d.get("query", {}).get("pages", [])
        if pages and not pages[0].get("missing"):
            p = pages[0]
            return p["title"], p.get("original", {}).get("source")
    # fallback: search
    d = api(wiki, action="query", list="search", srsearch=name, srlimit=1, srnamespace=0)
    hits = d.get("query", {}).get("search", [])
    if hits:
        title = hits[0]["title"]
        d = api(wiki, action="query", titles=title, redirects=1,
                prop="pageimages", piprop="original", pilicense="any")
        pages = d.get("query", {}).get("pages", [])
        if pages:
            return pages[0]["title"], pages[0].get("original", {}).get("source")
    return None, None

def infobox_image(wiki, title):
    d = api(wiki, action="parse", page=title, prop="text", redirects=1)
    html = d.get("parse", {}).get("text", "")
    m = re.search(r'<(?:img|a)[^>]+(?:data-src|src|href)="(https://static\.wikia\.nocookie\.net/[^"]+?\.(?:png|jpe?g|webp|gif)[^"]*)"', html, re.I)
    if not m:
        return None
    return re.sub(r"/revision/latest/.*?(\?cb=|$)", r"/revision/latest\1", m.group(1))

BROWSER_UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
              "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36")

def save_png(url, dest, wiki):
    headers = {
        "User-Agent": BROWSER_UA,
        "Referer": f"https://{wiki}.fandom.com/",
        "Accept": "image/avif,image/webp,image/png,image/*,*/*;q=0.8",
    }
    last = None
    for attempt in range(4):
        try:
            r = requests.get(url, headers=headers, timeout=60)
            if r.status_code in (403, 429):
                time.sleep(3 * (attempt + 1))
                last = requests.HTTPError(f"{r.status_code} for {url}")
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
    s = re.sub(r"\(.*?\)", "", s).strip()
    return re.sub(r"[^A-Za-z0-9]+", "_", s).strip("_").lower()

# Weekly Shonen Jump poll 3, https://hunter.noihjp.com/Popularity-Vote/Character/03.php
# Exclude author Yoshihiro Togashi and take Morel from the tie at 41.
# Positions are sequential so every portrait has its own file number.
HXH_NAMES = (
    "Killua Zoldyck", "Kurapika", "Gon Freecss", "Kite", "Leorio Paradinight",
    "Neferpitou", "Hisoka Morow", "Chrollo Lucilfer", "Biscuit Krueger", "Feitan Portor",
    "Pokkle", "Machi Komacine", "Illumi Zoldyck", "Phinks Magcub", "Shalnark",
    "Ging Freecss", "Shizuku Murasaki", "Shaiapouf", "Knuckle Bine", "Ponzu",
    "Nobunaga Hazama", "Hanzo", "Pakunoda", "Isaac Netero", "Uvogin",
    "Zeno Zoldyck", "Razor", "Motaricke", "Melody", "Silva Zoldyck",
    "Genthru", "Bonolenov Ndongo", "Goreinu", "Palm Siberia", "Neon Nostrade",
    "Knov", "Wing", "Izunavi", "Kalluto Zoldyck", "Morel Mackernasey",
)

def write_hxh_roster():
    if len(HXH_NAMES) != 40 or len(set(HXH_NAMES)) != 40:
        raise ValueError("Expected 40 unique Hunter x Hunter characters")
    out = ROOT / "Hunter x Hunter"
    out.mkdir(parents=True, exist_ok=True)
    target = out / "hunter_x_hunter_characters.csv"
    found = 0
    with target.open("w", newline="", encoding="utf-8-sig") as f:
        writer = csv.writer(f)
        writer.writerow(["Popularity rank", "Character name", "Wiki page URL", "Suggested filename"])
        for rank, name in enumerate(HXH_NAMES, 1):
            filename = f"{rank:02d}_{slug(name)}.png"
            url = "https://hunterxhunter.fandom.com/wiki/" + quote(name.replace(" ", "_"))
            writer.writerow([rank, name, url, filename])
            found += (out / filename).is_file()
    print(f"{target}: 40 characters, {found}/40 local portraits found")

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--hxh", action="store_true", help="Write only the Hunter x Hunter top 40 CSV and count local portraits")
    if parser.parse_args().hxh:
        return write_hxh_roster()

    total, problems = 0, []
    for folder, (wiki, expected, suffix, names) in FRANCHISES.items():
        assert len(names) == expected, f"{folder}: {len(names)} listed, expected {expected}"
        assert len(set(names)) == len(names), f"{folder}: duplicate names"
        out = ROOT / folder
        out.mkdir(parents=True, exist_ok=True)
        rows, seen_titles = [], set()
        print(f"\n=== {folder} ({expected}) ===")
        for rank, name in enumerate(names, 1):
            title, img_url = resolve(wiki, name, suffix)
            if not title:
                problems.append(f"{folder} #{rank} {name}: page not found")
                rows.append([rank, name, "", f"{rank:02d}_{slug(name)}.png"])
                print(f"  ✗ {rank:02d} {name} (no page)")
                continue
            if title in seen_titles:
                problems.append(f"{folder} #{rank} {name}: duplicate page {title}")
            seen_titles.add(title)
            slug_title = quote(title.replace(" ", "_"), safe="/:()_,!'.-")
            url = f"https://{wiki}.fandom.com/wiki/{slug_title}"
            fname = f"{rank:02d}_{slug(title) or slug(name)}.png"
            rows.append([rank, re.sub(r' \(Earth-\d+\)$', '', title), url, fname])
            try:
                img_url = img_url or infobox_image(wiki, title)
                if not img_url:
                    raise RuntimeError("no image found")
                save_png(img_url, out / fname, wiki)
                print(f"  ✓ {rank:02d} {title}")
            except Exception as e:
                problems.append(f"{folder} #{rank} {title}: image failed ({e})")
                print(f"  ✗ {rank:02d} {title} (image: {e})")
            time.sleep(1.0)
        with open(out / f"{folder.replace(' ', '_').lower()}_characters.csv", "w", newline="", encoding="utf-8-sig") as f:
            w = csv.writer(f)
            w.writerow(["Popularity rank", "Character name", "Wiki page URL", "Suggested filename"])
            w.writerows(rows)
        total += len(rows)

    print(f"\nCSV rows: {total} (expected 165)")
    for folder in FRANCHISES:
        pngs = len(list((ROOT / folder).glob("*.png")))
        print(f"  {folder}: {pngs}/{len(FRANCHISES[folder][3])} PNGs")
    if problems:
        (ROOT / "_problems.txt").write_text("\n".join(problems), encoding="utf-8")
        print(f"\n{len(problems)} issue(s) logged to {ROOT / '_problems.txt'}")
    else:
        print("\nAll 165 characters resolved and saved.")

if __name__ == "__main__":
    sys.exit(main())
