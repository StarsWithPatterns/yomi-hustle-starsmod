# Workshop

The web loader's **Workshop** tab lists the mods in `mods.json` and installs
one with a click (the zip is downloaded and added to the player's mods list).

Only list mods you made or that the author has said you may share.

## Add a mod

```sh
python3 workshop/add_mod.py path/to/Mod.zip --description "What it does"
```

The zip can be either:

- **A Workshop zip** (recommended): holds a `Preview.png` and the mod's own
  zip, like a Steam Workshop download folder. The card shows `Preview.png`
  (read straight from inside the zip, so no separate image file), and
  Install adds the inner mod zip. The script writes a lean copy to
  `workshop/mods/<Name>.zip` with only `Preview.png`, `workshop_data.json` and
  the mod zip(s), dropping any unpacked folders.
- **A plain mod zip**: copied as is. The card shows the first letter of the
  name instead of a picture.

A mod over 95 MB is split into numbered parts (`<Name>.zip.001`, `.002`,
...) because GitHub refuses files over 100 MB; the loader joins them again.

New mods get a gold **NEW** tag on their card for 14 days after their
`added` date (today, unless you pass `--added YYYY-MM-DD`; `--not-new` leaves
it off). `"new": true` in `mods.json` keeps the tag on with no time limit.

Commit `mods.json` and the zip (or its parts), and push. Run it again to update a mod (it
keeps its place in the list). Reorder or remove mods by editing `mods.json`
(delete the zip too when removing).

## Entry format

```json
{
  "id": "Vixen",
  "name": "Vixen",
  "description": "\"It's time to fight a literal nuclear blast...!\" (Character)",
  "url": "mods/Vixen.zip",
  "size": 32333496,
  "files": ["zVixen.zip"]
}
```

A split mod has `"parts": ["mods/Name.zip.001", ...]` and `"partSize"`
(bytes in each part but the last) in place of `url`. `"added": "YYYY-MM-DD"`
turns on the NEW tag.

`url` is either relative to `mods.json` or a full link. `files` names the mod
zip(s) inside the Workshop zip to install. A plain mod zip has `"file":
"Name.zip"` instead (the name it is saved under). `size` lets the card read
`Preview.png` without downloading the whole zip.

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

## Mod.io Workshop

The **Mod.io Workshop** tab browses mods on [mod.io](https://mod.io) through
its REST API, and Download adds the chosen mod to the player's mods list. A
mod zip (one with `_metadata` at its top) is added as is; a zip that only
wraps other zips, like a Steam Workshop folder, has the inner zips added.

It needs a mod.io API key (free, read-only, the 32-character "API Key" from
https://mod.io/me/access, not an OAuth token) and
the game to browse: a game ID, a mod.io game link (`https://mod.io/g/<name>`),
or its name. Players enter these in the tab's Settings, and they're saved in
their browser. To set them for everyone, fill in `workshop/modio.json`:

```json
{ "apiKey": "", "game": "", "apiBase": "https://api.mod.io/v1" }
```

If mod.io won't let the page download a file directly, the download opens in
a new tab instead, and the player adds the saved zip with "Or add from zip".
