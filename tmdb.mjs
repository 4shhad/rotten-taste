// Optional, server-only movie provider. No token is sent to the image host.
export let tmdbLogo = true;
export function disableTMDB() {
	tmdbLogo = false;
}
export const filmToken = () => {
	if (!tmdbLogo) return "";
	const value = process.env.TMDB_READ_ACCESS_TOKEN?.trim() || "";
	return /^[A-Za-z0-9._-]{16,4096}$/.test(value) ? value : "";
};
// English genre IDs from TMDB /genre/movie/list. Unknown IDs stay unlabelled.
const movieGenres = new Map([
	[12, "Adventure"],
	[14, "Fantasy"],
	[16, "Animation"],
	[18, "Drama"],
	[27, "Horror"],
	[28, "Action"],
	[35, "Comedy"],
	[36, "History"],
	[37, "Western"],
	[53, "Thriller"],
	[80, "Crime"],
	[99, "Documentary"],
	[878, "Science Fiction"],
	[9648, "Mystery"],
	[10402, "Music"],
	[10749, "Romance"],
	[10751, "Family"],
	[10752, "War"],
	[10770, "TV Movie"],
]);
export async function movieSearch(lookup, q, page, genre = "", year = "") {
	if (page > 500) return [];
	const result = await lookup(
		"TMDB",
		q
			? "https://api.themoviedb.org/3/search/movie"
			: "https://api.themoviedb.org/3/discover/movie",
		{
			...(q && typeof year === "string" && /^\d{4}$/.test(year)
				? { primary_release_year: year }
				: {}),
			...(q ? { query: q } : { sort_by: "popularity.desc" }),
			...(!q && movieGenres.has(Number(genre))
				? { with_genres: String(Number(genre)) }
				: {}),
			page: String(page),
			language: "en-US",
			include_adult: "false",
		},
	);
	if (!Array.isArray(result.results))
		throw Error("TMDB returned an invalid result");
	return result.results
		.filter(
			(m) =>
				m &&
				Number.isSafeInteger(m.id) &&
				m.id > 0 &&
				typeof m.title === "string" &&
				m.title.trim() &&
				!m.adult,
		)
		.map((m) => ({
			id: "tmdb:movie:" + m.id,
			category: "movies",
			title: m.title,
			overview: typeof m.overview === "string" ? m.overview.slice(0, 800) : "",
			year: m.release_date?.slice(0, 4) || "",
			release: m.release_date || "",
			aliases:
				m.original_title && m.title !== m.original_title
					? [m.original_title]
					: [],
			cover: /^\/[a-zA-Z0-9_-]+\.jpg$/.test(m.poster_path || "")
				? "https://image.tmdb.org/t/p/w342" + m.poster_path
				: "",
			source: "TMDB",
			url: "https://www.themoviedb.org/movie/" + m.id,
			creator: "",
			genres: (m.genre_ids || [])
				.map((id) => movieGenres.get(id))
				.filter(Boolean)
				.join(", "),
		}));
}
