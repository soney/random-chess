# Piece Picker 🎲♞

A tiny, phone-friendly web app for playing "random piece" chess with kids: tap **SPIN!** and it picks which piece you have to move.

**Play it:** https://soney.github.io/random-chess/

## Features

- Big spin button that spins a prize wheel of your pieces, with a ticking pointer, piece confetti, sound effects, and a spoken announcement ("Knight!")
- Light and dark mode, following your phone's setting
- Separate White and Black piece trays: tap a piece to switch it off when they're all gone, and it won't come up anymore (tap again to bring it back)
- Every kind of piece you still have gets the same chance
- Double-tap **SPIN!** for a quick re-spin when the picked piece can't move
- Recent picks, a kid-friendly hint about how each piece moves, and everything is remembered on your phone between visits
- Add it to your Home Screen: it opens full screen like an app and works offline. The page shows how (on iPhone: Share, then Add to Home Screen; on Android: an Add button)

Tip: on iPhone, sounds won't play while the ring/silent switch is set to silent.

## Development

It's plain HTML, CSS, and JavaScript with no build step. Open `index.html` or run a local server:

```sh
python3 -m http.server
```

Deployed with GitHub Pages from the `main` branch.

## Credits

Chess piece images are the "cburnett" set by Colin M.L. Burnett, licensed [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) (as distributed by [lichess](https://github.com/lichess-org/lila)).
