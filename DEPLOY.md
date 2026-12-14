# Deploying Pong Showcase on Railway

The game is a standard Next.js 16 app. The page is prerendered as static content, and the only server code is the optional `/api/announcer` route. It needs no database, no volumes and no environment variables.

Railway builds it with no config file: its Railpack builder detects Node.js from `package-lock.json`, then runs `npm ci`, `npm run build` and `npm start`. The repo is set up for that:

- `npm start` runs `next start -H 0.0.0.0`, so it listens on all interfaces. Next.js reads the `PORT` variable that Railway sets, so there's no port to configure.
- `.nvmrc` (22) and `engines` in `package.json` (Node 20.9+) set the Node version.

## Before you deploy

Run these from the repo root. All four should pass:

```bash
npm ci
npm test
npm run lint
npm run build
```

## First deploy

1. In Railway, choose **New Project → Deploy from GitHub repo** and pick `langerjed/Pong-Showcase`.
2. In the service's **Settings**:
   - **Source → Branch:** `main` (each push to it redeploys).
   - **Networking → Generate Domain**, since new services aren't public until you do. If Railway asks for a port, use the one shown in the deploy logs (`- Local: http://localhost:<port>`).
   - **Deploy → Healthcheck Path:** `/` (optional, but it stops a broken build from replacing a working one).
3. Leave **Variables** empty and deploy.

The build log should end with `next build` listing the `/` route, and the deploy log with `✓ Ready`.

## Environment variables

None are needed. The British commentator uses the browser's built-in speech voice and costs nothing.

`OPENAI_API_KEY` and `OPENAI_ANNOUNCER_MODEL` (see `.env.example`) turn on an optional AI play-by-play route. **Setting the key makes each commentary call a paid OpenAI request**, so leave it unset to keep the game free. If you ever set it, do it in Railway's **Variables** tab, never in a committed file: `.gitignore` already excludes `.env*` files.

## Cost

The app idles at well under one shared vCPU and about 100 MB of memory, since the game itself runs in the player's browser. It fits in Railway's trial or Hobby allowance; check your plan's usage page after the first week.

## After deploying

Open the domain, start a match, and check that:

- the court draws and the ball moves,
- the commentary panel shows "LOCAL CALLS",
- on a phone, the touch buttons appear under the court once you touch the screen.

## Testing a Railway-style build locally

This runs the same steps Railway does, in a clean Linux container with Docker:

```bash
docker run --rm -it -v "$PWD":/src:ro -p 8080:8080 -e PORT=8080 node:22-bookworm-slim \
  sh -c "cp -r /src /app && cd /app && rm -rf node_modules .next Showcase-main && npm ci && npm run build && npm start"
```

Then open http://localhost:8080. Without Docker, `npm ci && npm run build && PORT=8080 npm start` does the same on your Mac.

## Notes

- `Showcase-main/` and `.claude/` are local-only folders and are not in the repository, so they never reach a deploy.
- `index.html` at the repo root is an old single-file version; Next.js does not serve it.
- Security headers (`nosniff`, referrer policy, same-origin framing, no camera, microphone or location access) are set in `next.config.ts`.
