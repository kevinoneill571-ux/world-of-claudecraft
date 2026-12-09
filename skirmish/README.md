# The Last Causeway

The Last Causeway is an offline, third-person fantasy playtest. This branch
builds from the World of ClaudeCraft prototype on `release/v0.46.0` and uses its
seeded RNG and terrain noise. The match runs at 20 Hz with local AI allies
and opponents. The maps, characters, and assets are original.

## Run the playtest

From the repository root with Node 24 or newer:

```sh
node skirmish/build.mjs Last-Causeway.html
node --test skirmish/*.test.mjs
```

Open the HTML file in a modern browser. Choose a class and enter Riftwood.

- W / Up steps forward. S / Down backs up. A / Left and D / Right turn the
  character and the camera.
- Left-click an enemy, friendly hero, tower, or landmark to target it.
  The target frame shows its portrait, health, and experience or XP reward.
  Tab cycles nearby targets. Shift+Tab cycles backward.
- Right-click the ground to move. Right-click an attackable target to approach
  and auto-attack, then right-click the ground to disengage. Moving with the
  mouse keeps the camera facing the same direction.
- 1, 2, 3, and 4 cast the existing class abilities in order. Key 4 is the
  ultimate. 5 and 6 use equipped item abilities.
- F interacts with a selected landmark or the nearest one in range.
- Use [ or ] or the party cards to switch heroes in a skirmish. Escape pauses.

## Hero roles

- The **Shieldbearer** uses Strength for passive damage mitigation. An area
  taunt draws enemy attacks, Brace heals the tank and reduces damage further,
  and Stand Together shields the party.
- The **Causeway Warden** can choose Intellect for stronger spell damage or
  Agility for stronger basic attacks and more critical hits. Both builds gain
  critical chance as they level. Cinder Bolt hits one target, Ashfall and
  Firebreak hit groups, and Rift Step lets the Warden dash out of danger.
- The **Field Healer** uses Intellect. Sunlit Needle deals light damage.
  Bind Wounds offers a large instant heal with a 14-second cooldown. Grove
  Circle heals allies who stand inside it once a second for six seconds and
  has a 10-second cooldown. Last Light raises one ally where they fell with
  55% base health and has a 100-second cooldown. Click a fallen ally or their
  party card to choose who to raise. With no ally selected, the spell looks
  for the closest eligible body.

## Specializations

Try paths at the Training Yard beside the outpost before spending any points.
A practice session uses an isolated hero and targets. Leave Training to return
to your original hero. The first talent at level 4 commits you to one path,
with follow-up talents at levels 7 and 10.

- **Dark Magic** uses ranged hexes and shadow spells. **Riftblade** fights in
  melee and stacks burns with Ember Cut and faster basic attacks.
- **Bulwark** gains health and regeneration. **Vanguard** times the first
  1.5 seconds of Brace to mitigate incoming hits and taunts groups.
- **Lifebinder** focuses on single-target healing. **Grovekeeper** specializes
  in area healing over time. **Twilight Penitent** spends its own health
  on stronger damage and single-target healing for allies.

## Frontier and skirmishes

Talk to Marshal Rowan at the starting outpost to accept both quests. Defeat
three Thorn Wolves, or inspect the Pine and River Watchstones and return to
Rowan. Green creatures are friendly. Yellow creatures retaliate only against
heroes that attack them. Red creatures engage nearby enemies. Quest rewards
grant gold and XP. Each new level grants a talent point
for the existing upgrade system.

Approach the Causeway Gate and interact to join the Ember Guard. Mira and
Bram fill the other two roles. The match map has southwest and northeast
bases, three lanes with respawning creeps and defensive towers, a jungle, and
one secret shop beside each lane. A lane creep kill pays 11 gold and 24 XP.

Destroy all three enemy towers in any one lane, then stand in the exposed base
for five uninterrupted seconds. A living defender inside contests the capture.
If the Ember Guard wins, the campaign hero earns 280 gold, 360 XP, three relics,
and Trail Boots. Leave via the result screen or the Return to Frontier button.
Your campaign hero carries earned progress and equipment back to Riftwood.
Each new instance starts with fresh towers, bases, and enemy teams.

Shops sell passive gear and items with active abilities. Traveler's Charm
unlocks Fleet Step on 5, and Guard Locket unlocks Emergency Ward on 6.
Shopping requires standing near the shop. Death preserves earned loot and XP.
In a teamfight, an ally can finish one of your targets to give you sacrifice
XP and a faster respawn. The campaign lasts for the current app or browser
session.

## Build the macOS app

On macOS with Node 24 or later and the Xcode Command Line Tools installed:

```sh
sh skirmish/macos/build-app.sh "$HOME/Desktop/Last Causeway.app"
```

The app bundles its web assets and runs offline. Command+R starts a new
campaign. The packager builds for the current Mac's architecture and signs
the app for local use. It expects a new output path.
