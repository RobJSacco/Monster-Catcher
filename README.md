# Monster Catcher

Original monster-catching RPG (personal project). HTML5 canvas game wrapped in a minimal Android WebView app.

| Folder | Contents |
|---|---|
| `source/` | Main game: `web/` (game code), `data/` (master data: monsters, moves, abilities, items, trainers), `tools/` (data build, map/shop/UI tests, art pipeline), `art/`, `res/`, `src/` (Java WebView shell) |
| `battle-sim/` | Separate battle-only APK; pulls web code + data from `../source` at build time |
| `design/` | Design notes, region maps, sync notes. `design/specs/` = build specs for every unbuilt area (contains spoilers) |

## Build (Android APK)

Requirements (Debian/Ubuntu): `aapt`, `dalvik-exchange`, `android-sdk-platform-23`, `zipalign`, `apksigner`, JDK (`javac`, `keytool`), Python 3, Node + Playwright with Chromium (for map/shop tests).

```bash
bash source/build.sh          # -> source/build/MonsterCatcher.apk, copied to apk/game/MonsterCatcher-v<version>.apk
bash battle-sim/build.sh      # -> apk/battle-sim/MonsterCatcher-BattleSim-v<version>.apk (run source build first)
```

`build.sh` regenerates `web/data.js` from `data/`, runs `uicheck.py` and then these tests in headless Chromium, and fails on any error. Set `NODE_PATH` to your Playwright `node_modules` if not at `/opt/node-tools/node_modules`.
- `maptest.js`: every warp, edge and spawn is walkable and reachable, walked in the real engine (report: `build/maptest-report.txt`).
- `shoptest.js`: every shop item at $0 and at one item's price, and every back-out tab, without a freeze.
- `worldtest.js`: replays overworld situations that once froze the game (a TRAILSCOPE patch carried into a new game, the SCOPE list as day turns to night).
- `mechtest.js`: battle mechanics played through the real engine, plus battle-sim rollouts.
- `savetest.js`: current, older and edge-state saves load through CONTINUE, every pause-menu screen and the PC work with them, and saving again loses nothing; odd saves the loader recovers still load; unreadable or broken saves leave CONTINUE greyed out (or bring you back to the title) with the stored text untouched, and the next SAVE brings CONTINUE back.
- `talktest.js`: every NPC, sign, door, item, PC, region map and sim terminal in every area answers A and B always gets you back to walking; every quest can be started, finished and pays its reward exactly once.
- `texttest.js`: draws the game's dialog pages, menus and screens (mostly one representative state each, filled with names and descriptions from the data); text must stay on screen and inside its box, not overlap, and not be cut short, measured with Courier New's metrics on every machine. Known layout problems are listed in the file; text the game shortens itself before drawing is not checked.
- `teamtest.js`: what happens to the monsters you own, played with key presses: catch chances as shown on screen, EXP and the level cap, learning moves, every evolution, medicine, held items and Skill Seeds against their descriptions, every shop's prices, the PC, the Inn and the battle sim, and what every trainer pays and when they battle again. After a deliberate rebalance, change the numbers in the test too.

After adding monster art: `python3 -I source/tools/build_atlas.py source` (regenerates `web/assets.js`; not run by build.sh).

### Signing key — not in this repo

`source/debug.keystore` is deliberately **not committed**. If missing, `build.sh` generates a fresh local debug keystore automatically. Consequence: an APK signed with your local key cannot install over one signed with a different key (uninstall first). Builds for Rob's phone are signed with his own key. Never commit keystores.

### Play in a browser

Open `source/web/index.html` (or serve `source/web/` with any static server).

See [CONTRIBUTING.md](CONTRIBUTING.md) and [source/CREDITS.txt](source/CREDITS.txt).
