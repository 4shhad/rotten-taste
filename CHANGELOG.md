# Release notes

## [Rotten Taste v0.1.0-beta](https://github.com/4shhad/rotten-taste/releases/tag/v0.1.0-beta) · 31 December 2026 (IST)

The first beta brings movies, TV shows, anime, manga, books, songs, albums, video games and comics into one journal. Navigate from the interactive desk, browse physical shelves and switch the desk, TV office and video shop between daylight and night.

- At night the desk lamp casts a warm pool of light across the worn charcoal television and sleeping cat.
- Record ratings, likes, reviews, watchlist entries, diary activity and partial episode progress.
- Bring over Letterboxd and MyAnimeList history, resume interrupted imports and review unmatched records.
- Compare estimates and recorded time in Profile and Stats. Export backups from Settings.
- Use the browser as a guest or sign into the hosted journal by email or Google.

### Reliability

The app validates journal data without probing dynamic code execution. The room waits for interest in Books before requesting its catalogue.

### Installation

Use Node.js 24, then run `npm ci`, `npm run build` and `npm start`. A guest journal works without credentials. The TMDB logo is excluded from source distribution. Follow the [optional setup](README.md#optional-tmdb-setup) for an authorised TMDB build.

### Known limitations

Provider limits can interrupt searches, cover loading and runtime lookups. Some entries need manual matching. Time estimates depend on available progress and metadata. Guest history is local to a browser. Original production artwork inputs are private. Open Library can time out on busy searches. An unavailable catalogue does not mean there are no matches. Retry later or add an entry manually.

### Rights

The original source is [all rights reserved](LICENSE) during beta. Third-party terms remain in effect.

### Acknowledgements

Thanks to the artists, photographers, field recordists and model creators listed in [Credits](CREDITS.md), including Alben Tan for Margaery’s source scan and Laurens Goedhart for the Debussy performance.
