# Workshop

The web loader's **Workshop** tab lists the mods in `mods.json` and installs
one with a click (the zip is downloaded and added to the player's mods list).

Only list mods you made or that the author has said you may share.

## Add a mod

```sh
python3 workshop/add_mod.py path/to/MyMod.zip
```

That copies the zip into `workshop/mods/` and adds an entry to `mods.json`,
reading the name, author, version and description from the mod's `_metadata`.
Commit both and push; the mod shows up in the Workshop once the site updates.
Run it again with a newer zip to update a mod. To remove one, delete its
entry in `mods.json` and its zip.

Optional: `--image pics/MyMod.png` (put the picture under `workshop/`),
and `--name`, `--author`, `--version`, `--description` to override `_metadata`.

## Entry format

```json
{
  "id": "MyMod",
  "name": "My Mod",
  "author": "Someone",
  "version": "1.0.0",
  "description": "What it does.",
  "file": "MyMod.zip",
  "url": "mods/MyMod.zip",
  "size": 12345,
  "image": "pics/MyMod.png"
}
```

`url` is either relative to `mods.json` or a full link. `file` is the name the
zip is saved under in the player's mods list.

## Where the zips live

- **This repo (`workshop/mods/`)**: the default. Free, nothing to set up, and
  served from the same site, so downloads always work. GitHub refuses files
  over 100 MB and asks that repos stay under about 1 GB (5 GB at most), which
  is plenty for most mods.
- **Any other host**, by putting a full link in `url` (or
  `add_mod.py MyMod.zip --url <link>`). The host must allow downloads from
  other sites (CORS). Files in another GitHub repo work through
  `https://raw.githubusercontent.com/<owner>/<repo>/main/<file>`; GitHub
  release downloads, Google Drive and Steam Workshop links do not.
