import {
	historySearch,
	historyMetadata,
	search,
	bookDescription,
	episodes,
	schedule,
	televisionDetails,
	televisionArt,
} from "../providers.mjs";
import { filmToken, tmdbLogo } from "../tmdb.mjs";
// Only populated by the staged server module using real discovery results.
const initialPages = new Map();
let count = 0,
	start = Date.now();
export default async function handler(req, res) {
	res.setHeader("Cache-Control", "no-store");
	const send = (data, status = 200) => res.status(status).json(data);
	if (req.method !== "GET") return send("Read only", 405);
	const { route, cat, q = "", page = "1", id, show, country, date } = req.query;
	if (route === "me") return send(null);
	if (route === "options") return send({ google: false, tmdb: !!filmToken(), tmdbLogo });
	if (Date.now() - start > 60000) {
		start = Date.now();
		count = 0;
	}
	if (++count > 100) return send("Please wait a minute", 429);
	try {
		if (
			route === "search" &&
			typeof q === "string" &&
			q.length <= 120 &&
			[
				"movies",
				"albums",
				"songs",
				"games",
				"books",
				"comics",
				"manga",
				"anime",
				"tv",
			].includes(cat)
		) {
			if (typeof page !== "string" || !/^[1-9]\d{0,4}$/.test(page))
				return send("Invalid page", 400);
			const initial =
				q === "" && page === "1" && (cat !== "manga" || !req.query.genre)
					? initialPages.get(cat)
					: undefined;
			const age = initial ? Date.now() - initial.time : Infinity;
			let rows;
			if (age >= 0 && age < 6 * 3600000) rows = initial.rows;
			else {
				try {
					rows = await search(cat, q, Number(page), req.query.genre);
				} catch (error) {
					if (age < 0 || age >= 48 * 3600000) throw error;
					// Never replace a live page with stale content in the edge cache.
					return send(initial.rows);
				}
			}
			// Only anonymous, unfiltered provider pages can use the shared edge cache.
			if (!req.query.genre && q === "" && rows.length && !rows.skip) {
				const shelf =
					page === "1" && ["books", "albums", "songs", "manga"].includes(cat);
				res.setHeader(
					"Cache-Control",
					shelf
						? "public, max-age=300, stale-while-revalidate=3600"
						: "public, max-age=300",
				);
				res.setHeader(
					"Vercel-CDN-Cache-Control",
					shelf
						? "public, s-maxage=1800, stale-while-revalidate=43200"
						: "public, s-maxage=1800, stale-while-revalidate=300",
				);
			}
			return send(rows.skip ? { skip: true } : rows);
		}
		if (
			route === "history" &&
			typeof id === "string" &&
			/^(?:art:(?:anime|manga):[1-9]\d{0,9}(?:,[1-9]\d{0,9}){0,9}|tvmaze:\d{1,9}|tmdb:movie:\d{1,10}|mal:(?:anime|manga):\d{1,10}|OL\d{1,12}[MW])$/.test(
				id,
			)
		) {
			const data = await historyMetadata(id);
			if (
				!data.partial &&
				(data.runtime || data.pages || data.episodes?.length || data.total)
			) {
				res.setHeader("Cache-Control", "public, max-age=1800");
				res.setHeader(
					"Vercel-CDN-Cache-Control",
					"public, s-maxage=21600, stale-while-revalidate=3600",
				);
			}
			return send(data);
		}
		if (route === "history")
			return send(
				await (id !== undefined
					? historyMetadata(id)
					: historySearch(q, req.query.year)),
			);
		if (route === "book" && /^OL[0-9]+W$/.test(id))
			return send(await bookDescription(id));
		if (
			route === "television" &&
			typeof show === "string" &&
			/^[1-9]\d{0,8}$/.test(show)
		) {
			if (req.query.art === "1") {
				const poster = await televisionArt(show);
				if (poster)
					res.setHeader(
						"Cache-Control",
						"public, max-age=86400, s-maxage=604800",
					);
				return send(poster);
			}
			return send(await televisionDetails(show));
		}
		if (route === "episodes" && /^[1-9]\d{0,8}$/.test(show))
			return send(await episodes(show));
		if (
			route === "schedule" &&
			/^[A-Z]{2}$/.test(country) &&
			/^\d{4}-\d\d-\d\d$/.test(date)
		)
			return send(await schedule(country, date));
		return send("Unavailable", 404);
	} catch {
		return send("Catalogue unavailable. Retry shortly.", 503);
	}
}
