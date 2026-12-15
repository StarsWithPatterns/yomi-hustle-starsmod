#!/usr/bin/env python3
"""Add or update a mod in the web loader's Workshop list (workshop/mods.json).

A Workshop zip can be a plain mod zip, or a Steam-Workshop-style zip that
holds a Preview.png (shown on the Workshop card) and the mod zip(s) to
install. For the second kind, a lean copy with just Preview.png, the mod
zip(s) and workshop_data.json is written to workshop/mods/<Name>.zip, so
extra unpacked folders don't bloat the repo.

Usage:
  python3 workshop/add_mod.py path/to/Mod.zip
      Copies the zip into workshop/mods/ and lists it.
  python3 workshop/add_mod.py path/to/Mod.zip --url https://huggingface.co/datasets/<you>/<repo>/resolve/main/Mod.zip
      Lists a zip that is stored somewhere else (the local copy is only read
      for its name, author, version and size).

Name and description come from workshop_data.json or the mod's _metadata.
Override them with --name and --description.
"""
import argparse
import datetime
import glob
import json
import os
import shutil
import sys
import zipfile

LIMIT = 95 * 1024 * 1024  # GitHub refuses files over 100 MB
PART_SIZE = 50 * 1024 * 1024
HERE = os.path.dirname(os.path.abspath(__file__))
INDEX = os.path.join(HERE, "mods.json")


def read_metadata(zip_path):
    with zipfile.ZipFile(zip_path) as z:
        return metadata_in(z)


def metadata_in(z):
        for n in z.namelist():
            if n.rstrip("/").split("/")[-1] == "_metadata":
                try:
                    return json.loads(z.read(n).decode("utf-8-sig"))
                except ValueError:
                    pass
        return {}


def inner_zips(z):
    return [n for n in z.namelist() if n.lower().endswith(".zip") and "__MACOSX" not in n]


def find(z, base):
    hits = [n for n in z.namelist() if n.split("/")[-1].lower() == base.lower()]
    return min(hits, key=lambda n: n.count("/")) if hits else None


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("zip")
    ap.add_argument("--url", help="where the zip is hosted, if not in workshop/mods/")
    for k in ("name", "description"):
        ap.add_argument("--" + k)
    ap.add_argument("--added", help="date it was added (YYYY-MM-DD) for the NEW tag; defaults to today for a new mod")
    ap.add_argument("--not-new", action="store_true", help="don't show a NEW tag")
    a = ap.parse_args()

    if not zipfile.is_zipfile(a.zip):
        sys.exit(f"{a.zip} is not a zip file")
    with zipfile.ZipFile(a.zip) as z:
        inner = inner_zips(z)
        if inner:
            # Workshop-style zip: read _metadata from the first mod zip.
            import io
            meta = metadata_in(zipfile.ZipFile(io.BytesIO(z.read(inner[0]))))
            wd_name = find(z, "workshop_data.json")
            wd = json.loads(z.read(wd_name).decode("utf-8-sig")) if wd_name else {}
        else:
            meta, wd = metadata_in(z), {}

    name = a.name or wd.get("name") or meta.get("friendly_name") or meta.get("name") or os.path.splitext(os.path.basename(a.zip))[0]
    files = [n.split("/")[-1] for n in inner]
    if inner:
        file = "".join(c for c in name if c.isalnum() or c in "-_ ").strip().replace(" ", "") + ".zip"
    else:
        file = os.path.basename(a.zip)

    parts = None
    if a.url:
        url = a.url
        size = os.path.getsize(a.zip)
    else:
        dest = os.path.join(HERE, "mods", file)
        if inner:
            preview = None
            with zipfile.ZipFile(a.zip) as src, zipfile.ZipFile(dest + ".tmp", "w", zipfile.ZIP_STORED) as out:
                preview = find(src, "Preview.png")
                if preview:
                    out.writestr("Preview.png", src.read(preview))
                else:
                    print("warning: no Preview.png in the zip, the card will show a letter instead")
                if wd_name:
                    out.writestr("workshop_data.json", src.read(wd_name))
                for n in inner:
                    out.writestr(n.split("/")[-1], src.read(n))
            os.replace(dest + ".tmp", dest)
        elif os.path.abspath(a.zip) != os.path.abspath(dest):
            shutil.copyfile(a.zip, dest)
        url = "mods/" + file
        size = os.path.getsize(dest)
        for old in glob.glob(glob.escape(dest) + ".[0-9][0-9][0-9]"):
            os.remove(old)
        if size > LIMIT:
            # Too big for GitHub: split into numbered parts the loader joins.
            parts = []
            with open(dest, "rb") as f:
                while True:
                    chunk = f.read(PART_SIZE)
                    if not chunk:
                        break
                    name_n = f"{file}.{len(parts) + 1:03d}"
                    with open(os.path.join(HERE, "mods", name_n), "wb") as out:
                        out.write(chunk)
                    parts.append("mods/" + name_n)
            os.remove(dest)
            print(f"split into {len(parts)} parts (over GitHub's 100 MB limit)")

    entry = {
        "id": meta.get("name") or os.path.splitext(file)[0],
        "name": name,
        "description": a.description or meta.get("description", ""),
        "url": url,
        "size": size,
    }
    if not a.url and parts:
        del entry["url"]
        entry["parts"] = parts
        entry["partSize"] = PART_SIZE
    if files:
        entry["files"] = files
    else:
        entry["file"] = file

    with open(INDEX, encoding="utf-8") as f:
        index = json.load(f)
    mods = index.get("mods", [])
    old = [i for i, m in enumerate(mods) if m.get("id") == entry["id"]]
    added = a.added or (mods[old[0]].get("added") if old else datetime.date.today().isoformat())
    if added and not a.not_new:
        entry["added"] = added
    if old:
        mods[old[0]] = entry  # update in place, keeping its spot in the list
    else:
        mods.append(entry)
    index["mods"] = mods
    with open(INDEX, "w", encoding="utf-8") as f:
        json.dump(index, f, indent=2, ensure_ascii=False)
        f.write("\n")
    print(f"Listed {entry['name']} ({entry.get('url') or ', '.join(entry['parts'])})")


if __name__ == "__main__":
    main()
