#!/usr/bin/env python3
"""Add or update a mod in the web loader's Workshop list (workshop/mods.json).

Usage:
  python3 workshop/add_mod.py path/to/Mod.zip
      Copies the zip into workshop/mods/ and lists it.
  python3 workshop/add_mod.py path/to/Mod.zip --url https://huggingface.co/datasets/<you>/<repo>/resolve/main/Mod.zip
      Lists a zip that is stored somewhere else (the local copy is only read
      for its name, author, version and size).

Name, author, version and description come from the mod's _metadata file.
Override any of them with --name, --author, --version, --description, and add
a picture with --image (a path relative to workshop/ or a full link).
"""
import argparse
import json
import os
import shutil
import sys
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
INDEX = os.path.join(HERE, "mods.json")


def read_metadata(zip_path):
    with zipfile.ZipFile(zip_path) as z:
        for n in z.namelist():
            if n.rstrip("/").split("/")[-1] == "_metadata":
                try:
                    return json.loads(z.read(n).decode("utf-8-sig"))
                except ValueError:
                    pass
    return {}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("zip")
    ap.add_argument("--url", help="where the zip is hosted, if not in workshop/mods/")
    for k in ("name", "author", "version", "description", "image"):
        ap.add_argument("--" + k)
    a = ap.parse_args()

    if not zipfile.is_zipfile(a.zip):
        sys.exit(f"{a.zip} is not a zip file")
    meta = read_metadata(a.zip)
    file = os.path.basename(a.zip)
    if a.url:
        url = a.url
    else:
        dest = os.path.join(HERE, "mods", file)
        if os.path.abspath(a.zip) != os.path.abspath(dest):
            shutil.copyfile(a.zip, dest)
        url = "mods/" + file

    entry = {
        "id": meta.get("name") or os.path.splitext(file)[0],
        "name": a.name or meta.get("friendly_name") or meta.get("name") or os.path.splitext(file)[0],
        "author": a.author or meta.get("author", ""),
        "version": a.version or meta.get("version", ""),
        "description": a.description or meta.get("description", ""),
        "file": file,
        "url": url,
        "size": os.path.getsize(a.zip),
    }
    if a.image:
        entry["image"] = a.image

    with open(INDEX, encoding="utf-8") as f:
        index = json.load(f)
    mods = [m for m in index.get("mods", []) if m.get("id") != entry["id"]]
    mods.append(entry)
    mods.sort(key=lambda m: m["name"].lower())
    index["mods"] = mods
    with open(INDEX, "w", encoding="utf-8") as f:
        json.dump(index, f, indent=2, ensure_ascii=False)
        f.write("\n")
    print(f"Listed {entry['name']} ({entry['url']})")


if __name__ == "__main__":
    main()
