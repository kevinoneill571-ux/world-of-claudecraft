# The Last Causeway

The Last Causeway is an offline skirmish prototype on the World of ClaudeCraft
`release/v0.46.0` base. It uses the repository's seeded RNG and terrain noise in
`src/sim/rng.ts`. The match runs in a separate 20 Hz simulation with AI teammates
and rivals, and its map and characters are drawn in Canvas.

## Run the playtest

From the repository root, use Node 24 or newer to build the self-contained browser file.

```sh
node skirmish/build.mjs Last-Causeway.html
node --test skirmish/match.test.mjs
```

Open the built HTML in a modern browser. It runs locally, including from a file URL.
Choose a class before starting the match. Mira and Bram fill the other two
roles. The AI tank taunts enemies and the AI healer casts healing and shields
during fights.

Left-click an allied hero to control them, or left-drag on the battlefield to
select multiple heroes. Click the ground or an enemy to give the selected group
a move or attack order. Tab and Shift+Tab switch the lead hero within the group.
Arrow keys and Q/W/E/R control the lead hero. The party cards also let you switch
to a single hero. Each hero has their own talent points, gold, items, and cooldowns.

## Playtest rules

- Reach level 12. Each level after the first grants one talent point. The XP cost
  for the next level is `round(75 + 58 × ln(current level))`. The match continues so
  you can try your build at max level.
- Spend points on four core spells or four passives. You can bank points, and you
  cannot upgrade the same talent on two consecutive spends. Each talent has five
  ranks. All four spells are usable from the start.
- The Causeway Warden uses Cinder Bolt to prime Ashfall, Rift Step to dash and
  damage nearby enemies, and Last Light to heal and protect the team.
- The 560-health Shieldbearer stuns with Rim Strike, draws enemy attacks with
  Hold the Line, reduces incoming damage with Brace, and shields nearby allies
  with Stand Together.
- The 400-health Field Healer uses Sunlit Needle to damage an enemy and heal
  an ally. Bind Wounds heals and Sanctuary Seal shields the nearby teammate
  with the lowest health percentage, including the healer. Daybreak Wave
  heals all nearby allies and damages nearby enemies.
- Effective healing or absorbed shield damage can earn assist XP when a
  supported ally helps defeat an enemy. Supporting an ally during a teamfight
  can also qualify you for sacrifice credit.
- R is the ultimate. Last Light restores 130 health and reduces damage to allies
  in range for 5 seconds. Stand Together grants nearby allies a 210-damage shield.
  Daybreak Wave heals nearby allies for 190 and damages enemies for 95. All three
  ultimates have a 45-second cooldown that continues through death and selection changes.
- Enemy lane creeps award 24 XP and 11 gold to the hero who lands the killing
  blow. They respawn on their lane after 12 seconds.
- A secret shop sits near each lane. Get within range with the hero who will
  equip the item. Iron Edge boosts basic attack damage, Trail Boots boosts
  movement, and Swiftstrike Band boosts attack speed. Traveler's Charm unlocks
  Fleet Step on 1 and Guard Locket unlocks Emergency Ward on 2. Items stay with
  the hero who bought them after death.
- Fortune Edge grants 100 percentage points of basic attack crit chance per rank,
  capped at 500%. Each full 100% adds a guaranteed stack, and the remainder is
  rolled once. Five stacks add 500% damage, for six times a regular hit.
- Every death preserves gold, relics, earned XP, and talents. A defeat by an enemy hero with a living ally nearby has a
  5-second respawn. If an ally finishes a
  recently damaged enemy hero within 12 seconds of your death, you earn 68% of that
  kill's XP in addition to the ally's full award. This can bring your total respawn
  time down to 2 seconds. An isolated death or a death to wild creatures has a
  8-second respawn.

## Build the macOS app

On macOS with Node 24 or later and the Xcode Command Line Tools installed, run:

```sh
sh skirmish/macos/build-app.sh "$HOME/Desktop/Last Causeway.app"
```

The app bundles its web assets and runs offline. Command+R starts a new match.
The packager builds for the current Mac's architecture and signs the app for
local use. It expects a new output path.
