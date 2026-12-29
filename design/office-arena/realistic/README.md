# Office Arena, realistic version (mock-up)

One page that opens straight from the disk: `office-arena-realistic.html`. It isn't in git because it only repeats what is in `src` and `public/office-arena`. To make it:

```bash
cd design/office-arena/realistic/src
npm ci
npm run build
```

- Playing fills the screen and holds the keyboard, so Ctrl+W and similar can't close the tab. Esc gives everything back and pauses.
- `src`: the game. `map.js` is the street, `game.js` the rules, `people.js` the bodies, `guns-view.js` how each gun is held.
- `public/office-arena` (in the site): the shrunken models, pictures and sounds, shared with the real game. Sources and licences are in its `CREDITS.md`.
- `tools`: how the originals were cut down (Blender's Python module, ffmpeg and sharp).

The game the team plays is separate: `app/admin/(office)/office/engine/arena` and `lib/office-live/arena`. A change here doesn't change it.

The stylised version is one folder up and isn't touched by this one.
