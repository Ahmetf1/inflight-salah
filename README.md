# Salah in flight

Prayer times and qibla for the place below your plane. Set up a flight while you are online, then use it in the air without internet. Turkish and English.

Times follow Diyanet's method and are worked out minute by minute along the route, because the plane moves faster than a timetable can follow. See [PLAN.md](PLAN.md) for the reasons and sources.

```sh
bun install
bun run dev        # development (no offline support)
bun run build && bun run preview   # the real site, with offline support
bun run test       # compares every day of 2027 with Diyanet's tables, and flies the hard routes
bun run check      # types
```

| Folder | What is in it |
|---|---|
| `src/engine` | Sun, Diyanet's rules, the timeline along a route, qibla. No browser code. |
| `src/flight` | Airports, flight lookup, the saved flight. |
| `src/text/religious.ts` | Every sentence about religious practice, in both languages, for review. |
| `src/globe` | The 3D view. It reads the same engine as the text. |
| `scripts` | Builds the bundled data. |

## Keeping data current

| Command | When | What it does |
|---|---|---|
| `bun run data:tracks` | daily | Adds the flights of Turkish airlines from adsb.lol for every day since the last run, at most three. Streams about 2.3 GB per day, stores about 2 MB. |
| `bun run data:diyanet` | daily | Downloads Diyanet's tables again and fails if our calculation no longer matches. |
| `bun run data:places` | now and then | Airports and airline codes. City names and time zones that the sources get wrong are listed in the script. |

`scripts/track-check.mjs` decides which tracks can be real. `scripts/clean-tracks.mjs` checks the saved ones again before every build.

## Visitor numbers

`src/ui/count.ts` counts visits and a few actions with GoatCounter, without cookies. Results: https://ahmetf1.goatcounter.com. Never add flights, positions or prayers to it.

## Publishing

The site is static and runs on Netlify:

```sh
bun run build
netlify deploy --prod --no-build --dir dist
```

`.github/workflows/site.yml` runs the first two jobs every day and publishes the result to Netlify every Monday. Each publish costs 15 of the 300 credits a month in Netlify's free plan, and all sites of the account are paused when they run out. It uses two repository secrets, `NETLIFY_AUTH_TOKEN` and `NETLIFY_SITE_ID`. The job stops working when the token expires. It also publishes every push to `main`.
