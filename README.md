# When the Mountain Calls: The ASCII Roguelike

![Bounty](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890.svg)
![Rank](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/shinobu00013/mountain-calls-360c3890/rank.svg)
![Reward](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/shinobu00013/mountain-calls-360c3890/reward.svg)

A complete ASCII roguelike in a single TypeScript file. Climb five procedurally
generated floors of the mountain, fight goblins, wolves and stone spirits,
gather potions, torches, climbing picks and summit charms, defeat the Mountain
Warden, and plant your flag on the summit.

Bounty: [Bounty page](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)

## Play

```sh
node main.ts            # watch the autoplay climber (seeded, deterministic)
node main.ts --play     # play it yourself: WASD / arrow keys to move, . to wait, q to quit
node main.ts --seed 42  # a different mountain
node main.ts --svg map.svg   # export the final map as an SVG screenshot
```

Requires Node 22+ (TypeScript type stripping, no build step, no dependencies).

## The climb

| Floor | Name            | Denizens                    |
| ----- | --------------- | --------------------------- |
| 1     | the Pine Trail  | cave goblins                |
| 2     | the Scree Slopes| goblins, mountain wolves    |
| 3     | the Mist Caves  | wolves, stone spirits       |
| 4     | the Frozen Ridge| wolves, stone spirits       |
| 5     | the Summit      | spirits — and the Warden `B`|

- `@` you — bump into a monster to attack it.
- `g` goblin, `w` wolf, `s` stone spirit, `B` the Mountain Warden.
- `!` healing draught, `*` pine torch (wider sight), `/` climbing pick (+attack),
  `?` summit charm (+max HP).
- `>` stairs down, `^` the summit. The Warden bars the peak: defeat it first,
  then step onto `^` to plant your flag and win.
- Fog of war: you only see what your torchlight reaches; explored ground stays
  on the map. XP and levels, a deterministic seeded dungeon, and an autoplay
  climber that plays the whole game by itself.

## Screenshot

![Final map of a winning climb](screenshot.svg)

## License

MIT
