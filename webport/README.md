# Web loader

`index.html` runs Your Only Move Is HUSTLE in the browser from the player's own
game file. The repo ships no game data: the player picks their `.pck` (or the
`.exe` if the pack is embedded), it is kept in the browser's IndexedDB, and on
Play the loader:

1. reads the pack index and `project.binary` (`webport/pck.js`),
2. adds the files listed in `webport/patch/manifest.json` and the project
   settings there (for example extra autoloads such as a `Steam` stub),
3. hands the result to the stock Godot 3.5.1 web engine (`index.js`/`index.wasm`)
   as its main pack.

The player's original bytes are not changed. A new header and index go in front
of them and the patch files go after them, so the patching is quick even for a
large pack.

## Version 1.11

Tested with 1.11.0. Two things are patched for it:

- `res://Steam.gd` is registered as a global (`autoload/Steam`). On desktop the
  GodotSteam engine module provides that name; without it nothing that mentions
  `Steam` would compile.
- The game's compiled native library (`tbfg`, used through `res://bin/*.gdns`)
  can't run in a browser. `remaps` in the manifest point those classes at the
  GDScript versions in `webport/patch/native/`. They use floats rather than the
  library's exact math, so online games against desktop players and desktop
  replays can drift.

Mods: `.zip` files added on the page go into the `mods` folder the game
already scans. Steam Workshop and mod.io downloads don't work on the web. The
page's Workshop tab installs mods listed in `workshop/mods.json` (see
`workshop/README.md`).

## Adding a patch

Put the file in `webport/patch/`, map its `res://` path in `manifest.json`
under `files`, and add any settings under `settings` (added last) or
`prependSettings` (put before the game's own autoloads). `remaps` maps a
game resource path to a replacement (`<path>.remap` is generated for it). Replacing a game
script by its `res://...gd` path also drops that script's `.remap`, so the new
source file is the one that loads.

## Testing

Serve the folder (`python3 -m http.server`) and open `index.html`.
