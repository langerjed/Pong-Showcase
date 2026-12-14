# Deploying Pong Showcase

The game is a standard Next.js 16 app. The page is prerendered as static content, and the only server code is the optional `/api/announcer` route. It runs free with no environment variables.

## Before you deploy

Run these from the repo root. All three should pass:

```bash
npm ci
npm test
npm run build
```

`npm run lint` should report no errors. One existing font warning in `src/app/layout.tsx` is expected.

## Option 1: Vercel (recommended, free Hobby plan)

1. Sign in at vercel.com with GitHub and choose **Add New → Project**.
2. Import the `Pong-Showcase` repository. Vercel detects Next.js; keep the default build command (`next build`) and output settings.
3. Set the production branch to `main` (Project Settings → Git).
4. Leave environment variables empty and deploy.

Every push to `main` then redeploys production, and pushes to other branches get preview URLs.

## Option 2: any Node host

```bash
npm ci
npm run build
npm start -- -p 3000
```

This needs Node.js 20.9 or newer. Put it behind HTTPS (the browser voice and gamepad APIs work best on a secure origin).

## Environment variables

None are needed. The British commentator uses the browser's built-in speech voice and costs nothing.

`OPENAI_API_KEY` and `OPENAI_ANNOUNCER_MODEL` (see `.env.example`) turn on an optional AI play-by-play route. **Setting the key makes each commentary call a paid OpenAI request**, so leave it unset to keep the game free. Never commit `.env.local`: `.gitignore` already excludes `.env*` files.

## After deploying

Open the site, start a match, and check that the court draws, the ball moves, and the commentary panel shows "LOCAL CALLS". Try it once on a phone to check the touch controls.

## Notes

- `Showcase-main/` and `.claude/` are local-only folders and are not in the repository, so they never reach a deploy.
- `index.html` at the repo root is an old single-file version; Next.js does not serve it.
