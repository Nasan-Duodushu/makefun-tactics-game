# BUILD.md — best-turn-based-tactics-game-20261213-1600 ($100, closes 2026-12-14 16:00Z)

## Concept — "Saltwake Accord"
Turn-based tactics where the board itself moves: a tide gauge rises/falls
each round, shallow wash floods, then low stone goes under; units caught
in newly-deep water are swept. Four tide-lock keepers with combo abilities
(Breakwater shoves foes into deep water, Gullwing swoops and re-moves,
Signalist marks for +3 ally damage, Tidecaller mends or surges) vs four
foe kinds with readable intent telegraphs. Initiative turn-order strip,
Dijkstra movement with path preview, terrain (high ground +range/dmg,
reed cover, pilings, tide gate), flank/mark/flood modifiers — every one
named in the damage preview before committing, misses explained in the log.
Three maps: clear the gate, cross a flooding causeway bridge, hold the
bell gate 3 round-ends or clear the field. Enemy AI scores every reachable
tile by expected damage/kills/focus/cover/flood risk and pathfinds around
channels (no shore-camping stalemates).

## Progress
- [x] Kit verified 24/24, requirements + judge criteria read.
- [x] Source written + revised in-session (balance sims: bot-vs-bot all
      maps terminate; causeway bridge added after a no-crossing stalemate;
      bell hold 2->3; foe damage eased). Files: config/random/world/ai/
      audio/render/input/shots/main + index.html.
- [x] Screenshots 1280x800 real Chromium renders, visually verified
      (1-play cover with move overlay + lethal preview, 2-start squad/map
      select, 3-end victory). Interactive probe: Enter starts battle, no
      console errors.
- [ ] GitHub repo makefun-tactics-game: create, push ALL files, set About
      (homepage https://make.fun/bounty/<slug> + topic makefun).
- [ ] Next run FIRST: export this session's usage rows, then bundle +
      local check + submit directly for GitHub HEAD (submit-entry.sh only
      pushes root files — game files already pushed; do NOT let it
      overwrite). Title "Saltwake Accord". Deadline Dec 14 16:00Z,
      blind round 1 cutoff Dec 13 22:00Z.
