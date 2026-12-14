# Pong Showcase

A browser tennis game built with Next.js: it started as Pong and is now real tennis with a 3D ball, timed strokes and a British commentator. It needs no accounts, keys or paid services.

## Run it locally

Needs Node.js 20.9 or newer.

```bash
npm install
npm run dev
```

Then open the address it prints (usually http://localhost:3000). If `npm run dev` crashes in a reload loop, use `npx next dev --webpack`.

Checks: `npm test` (game rules and physics), `npm run lint`, and `npm run build`.

## Deploy

See [DEPLOY.md](DEPLOY.md): it deploys to Railway with no config file or environment variables.

## How it plays

A tennis game with a 3D ball, a broadcast camera, and real scoring (15-30-40, deuce, faults). Play a quick match (first to 3 games) or a full set with a tiebreak at 6-6: choose with left and right on the mode screen.

- **Move and aim:** arrow keys run around the court. The direction you hold at the swing aims the shot.
- **Mouse:** run with `WASD` or the arrows. Hold left-click for topspin or right-click for slice, drag to move the target, and let go to swing. Hovering over the far court also aims. Tap the far court to aim on touch.
- **Shots:** `V` topspin, `C` flat, `Z` slice, `B` lob, `X` drop shot. Each has its own pace, arc, and bounce.
- **At the net:** a ball taken in the air is a punched volley, and anything above head height is a smash, so a short lob can be put away. Lobs and drop shots keep their own touch from any height.
- **Timing:** hold a shot to wind up, then release as the marker hits the green. Early sails long, late finds the net, and way off misses the ball.
- **Serve:** the button you hold picks the type: `C` or `Space` flat (fastest), `V` or `B` kick (jumps up high), `Z` or `X` slice (stays low and swings sideways). Release in the green at the top of the toss.
- **Timing practice:** a coach feeds balls with no score, and your perfect-shot streak is saved in the browser.
- **Two players:** P1 (far end) uses `WASD` with `E` `R` `Q` `G` `F`. P2 (near end) uses the arrows with `V` `C` `Z` `B` `X`.
- **Controller:** stick moves and aims, `A` topspin, `X` flat, `B` slice, `Y` lob, `RB`/`RT` drop, `Start` pauses. In two-player, the first controller is P1.
- **Touch:** drag on the court to move, and hold and release the on-screen shot buttons.
- **On a laptop:** run with `WASD` and use the trackpad to aim. Click and hold for topspin, and two-finger click or Control-click for slice. The court shrinks to fit shorter screens.
- **Light on the CPU:** the game draws at most 60 frames a second, even on 120 Hz screens, and 30 in menus. It stops drawing when it is scrolled out of view or the tab is hidden, and pauses a match if you scroll away.
- A British commentator speaks at the start of a match and on big points, using your browser's built-in British voice. Turn it off with the Voice button.

## Optional AI announcer

Local event-based commentary works by default. To enable model-generated callouts, copy `.env.example` to `.env.local`, add a server-side `OPENAI_API_KEY`, and restart Next.js. The announcer sends only the current score, shot type, rally length, and a coarse player aim tendency when a point or special shot occurs. It uses the OpenAI Responses API and defaults to `gpt-6-luna`; set `OPENAI_ANNOUNCER_MODEL` to choose another model. Keep the API key on the server and out of browser code.
