# Rotten Taste

[Open the live beta](https://trash-taste.vercel.app/) · [Release notes](CHANGELOG.md) · [Credits](CREDITS.md) · [Security](SECURITY.md)

![Night at the desk. The lamp lights a charcoal CRT and Margaery asleep beside the controller.](docs/room-night.jpg)

Pick a case off the video shelf, turn on the television or open a book on the desk. Rotten Taste keeps a personal journal across **movies, TV shows, anime, manga, books, songs, albums, video games and comics**.

## Inside the room

- Choose a desk object or use the Library menu. The television opens an office, films have a video store, and the manga and game shops have their own shelves.
- Follow local time or choose Day or Night for the desk, movie shop and TV office. Home music and manga ambience have separate controls.
- Save titles, mark favourites, keep a watchlist, rate out of ten, write reviews and log repeat visits in the diary.
- Import Letterboxd and MyAnimeList history in Settings. Review skipped duplicates and unresolved matches. A journal backup is separate and can replace current data.
- Record watched episodes and reading progress. Profile and Stats show lifetime totals based on recorded or estimated time. Missing metadata can leave totals incomplete.

![Daylight on the desk, with books, game consoles and records](docs/room.jpg)

![The Movies shelves in daylight with the illuminated video sign](docs/movies.jpg)

*Guest views from the running beta. Covers and availability depend on catalogue providers.*

## Run locally

Use Node.js 24 and npm. React and TypeScript drive the interface, Three.js renders the desk, and Vite builds the client. The loopback server uses Node SQLite. The hosted app uses Supabase Auth and Postgres.

```sh
npm ci
npm run build
npm start
```

Open [the local room](http://127.0.0.1:4173/). Guests save to this browser and origin. Export a backup before clearing site data. Local accounts stay on this machine.

A guest run needs no secrets. For optional services copy [.env.example](.env.example) to `.env.local`, fill only the required entries and rebuild. TMDB, RAWG and MyAnimeList keys enable additional lookups. Use test accounts and a test backend for cloud work. Hosted Google and email login require Supabase configuration. Never run migrations against a live journal for setup.

## Optional TMDB setup

The default build needs no logo or TMDB credentials. It uses the existing alternative catalogues and supports manual entries. The TMDB API stays disabled without the approved local mark, even if a server token is present. Saved TMDB references retain the text attribution.

1. Review the [TMDB API terms](https://www.themoviedb.org/api-terms-of-use), [branding requirements](https://developer.themoviedb.org/docs/faq) and [official logos](https://www.themoviedb.org/about/logos-attribution). Obtain your own permission and credentials before enabling the provider.
2. Save the [official blue short SVG](https://files.readme.io/29c6fee-blue_short.svg) unchanged as `public/tmdb.svg`. Its SHA-256 must match `4698ff4b3cf7244ae04c08866c59bf86602cbe21bffe7ac72a4ddfe44552fcb9`. If it differs, stop and review the new file. Keep it out of Git and source archives.
3. Set `TMDB_READ_ACCESS_TOKEN` on the server only. Rebuild with `npm run build`, restart with `npm start` and confirm the official mark and notice in Credits. For hosted builds supply the SVG before staging. Never include a branded build directory in a source release.

The build performs no logo download. The attribution mark is served locally in authorised builds. Keep it unmodified and less prominent than Rotten Taste. See [Credits](CREDITS.md) for the applicable notice.

## Verify

Run `npm test`, `npm run lint` and `npm run build`. Install a browser with `npx playwright install chromium --only-shell`. With the local server running, use `npm run test:browser`. Some scenarios depend on external catalogues. If Open Library is slow or unavailable, retry after a pause, browse saved titles or add a title manually. See [the beta notes](CHANGELOG.md).

## Manual releases and rollback

A commit does not publish the site. Keep the current Vercel project disconnected from automatic Git deployments. The checkout contains local server code and is unsuitable for direct deployment.

1. From a clean, reviewed commit run `node --env-file-if-exists=.env.local scripts/stage.mjs`. The hosted build needs the two public Supabase settings.
2. Use the printed path for `node scripts/check-stage.mjs .tools/preview-NUMBER` and `node tests/preview.mjs .tools/preview-NUMBER --history`. Review the bundle and credits separately.
3. Only for an authorised preview, link that staged directory to the existing project. Deploy to Preview only, verify access protection and check the production URL is unchanged. Test with isolated data.
4. After explicit approval promote the verified deployment ID, record the commit and previous production ID, and smoke-test the stable URL. Roll back to that previous deployment if needed. A code rollback leaves database changes in place.

## Status and rights

[Rotten Taste v0.1.0-beta](https://github.com/4shhad/rotten-taste/releases/tag/v0.1.0-beta) is the first public beta. The live website is deployed separately. The repository includes runtime derivatives. Original references, private authoring inputs and user data stay outside it.

The original code is [all rights reserved](LICENSE) during beta. See [credits and third-party terms](CREDITS.md) before reusing media. Keep the hosted project personal and noncommercial.
