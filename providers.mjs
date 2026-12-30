import { filmToken, movieSearch } from "./tmdb.mjs";
// Server-only, dependency-free catalogue adapters. Never store account data here.
import { setTimeout as wait } from "node:timers/promises";

/** @typedef {{id:string,category:string,title:string,year:string,creator:string,cover:string,source:string,url:string,genres:string,release?:string,runtime?:number,tracks?:string,aliases?:string[]}} Result */
const contact = /^[^\s@()]+@[^\s@()]+\.[^\s@()]+$/.test(
	process.env.CATALOGUE_CONTACT ?? "",
)
	? process.env.CATALOGUE_CONTACT
	: "";
const agent =
	"TrashTaste/1.0 (" +
	(contact || "local interactive entertainment journal") +
	")";
const mbAgent =
	/^[-\w.]+\/[\w.]+ \((?:https:\/\/[^\s()]+|[^\s()@]+@[^\s()@]+\.[^\s()@]+)\)$/.test(
		process.env.MUSICBRAINZ_USER_AGENT ?? "",
	)
		? process.env.MUSICBRAINZ_USER_AGENT
		: "";
const limits = {
	MAL: 1200,
	Kitsu: 1400,
	RAWG: 1100,
	TMDB: 550,
	TVmaze: 550,
	"Open Library": 1050,
	MusicBrainz: 1100,
	Wikidata: 400,
};
const slots = new Map(),
	cache = new Map(),
	pending = new Map();
const wikiTimes = [];
const size = 16;

async function reserve(source) {
	const now = Date.now();
	const at = Math.max(now, slots.get(source) || 0);
	if (at - now > 4500) throw new Error(`${source} is busy. Try again shortly.`);
	if (source === "Wikidata" && !contact) {
		while (wikiTimes.length && wikiTimes[0] <= at - 60000) wikiTimes.shift();
		if (wikiTimes.length >= 10)
			throw new Error("Wikidata search limit reached. Please wait a minute.");
		wikiTimes.push(at);
	}
	slots.set(source, at + limits[source]);
	if (at > now) await wait(at - now);
}

async function fetchJson(source, url) {
	for (let attempt = 0; attempt < 2; attempt++) {
		await reserve(source);
		let response;
		try {
			response = await fetch(url, {
				signal: AbortSignal.timeout(10000),
				redirect: "error",
				headers: {
					"User-Agent": source === "MusicBrainz" ? mbAgent : agent,
					Accept: "application/json",
					...(source === "MAL"
						? { "X-MAL-CLIENT-ID": process.env.MAL_CLIENT_ID }
						: {}),
					...(source === "TMDB"
						? { Authorization: "Bearer " + filmToken() }
						: {}),
				},
			});
		} catch {
			throw new Error(`${source} did not respond. Try again or add manually.`);
		}
		if (response.status === 404 && source === "TVmaze") return [];
		if ([429, 502, 503, 504].includes(response.status)) {
			const retry = response.headers.get("retry-after");
			const ms = /^\d+$/.test(retry || "")
				? Number(retry) * 1000
				: Date.parse(retry || "") - Date.now();
			const delay = Math.max(5000, ms || 0);
			slots.set(source, Math.max(slots.get(source), Date.now() + delay));
			await response.body?.cancel();
			if (!attempt && delay <= 5000) {
				await wait(delay);
				continue;
			}
			throw new Error(`${source} is busy. Please retry later.`);
		}
		if (!response.ok)
			throw new Error(
				`${source} is unavailable (${response.status}). Try manual entry.`,
			);
		const data = await response.json().catch(() => null);
		if (!data || data.error)
			throw new Error(`${source} returned an invalid result.`);
		return data;
	}
}

function lookup(source, endpoint, params) {
	const url = `${endpoint}?${new URLSearchParams(params)}`;
	const hit = cache.get(url);
	if (hit?.expires > Date.now()) return hit.data;
	if (pending.has(url)) return pending.get(url);
	const task = fetchJson(source, url)
		.then((data) => {
			if (cache.size >= 80) cache.delete(cache.keys().next().value);
			cache.set(url, { data, expires: Date.now() + 15 * 60 * 1000 });
			return data;
		})
		.finally(() => pending.delete(url));
	pending.set(url, task);
	return task;
}

async function shows(category, q, page) {
	if (q && page > 1) return [];
	const rows = q
		? await lookup("TVmaze", "https://api.tvmaze.com/search/shows", { q })
		: await lookup("TVmaze", "https://api.tvmaze.com/shows", {
				page: String(page - 1),
			});
	const results = rows
		.map((row) => rememberLink(row.show || row))
		.filter((s) => {
			const anime =
				s.genres?.includes("Anime") ||
				(s.type === "Animation" && s.language === "Japanese");
			return !!anime === (category === "anime") && s.name && s.id;
		})

		.map((s) => ({
			id: `tvmaze:${s.id}`,
			category,
			title: s.name,
			year: s.premiered?.slice(0, 4) || "",
			release: s.premiered || "",
			cover: s.image?.medium || "",
			creator: "",
			genres: s.genres?.join(", ") || "",
			source: "TVmaze",
			url: s.url,
		}));
	// Validate an exact localized result against the identity already in the journal.
	if (
		category === "tv" &&
		results.length &&
		q &&
		filmToken() &&
		!results.some((r) => sameName(r.title, q))
	) {
		try {
			const data = await lookup(
				"TMDB",
				"https://api.themoviedb.org/3/search/tv",
				{ query: q },
			);
			const exact = data.results.filter((t) => !t.adult && sameName(t.name, q));
			if (exact.length === 1) {
				const hit = exact[0];
				const original = results.filter(
					(r) =>
						hit.first_air_date &&
						r.release === hit.first_air_date &&
						sameName(r.title, hit.original_name),
				);
				if (original.length === 1) {
					const target = original[0];
					target.aliases = [target.title];
					target.title = hit.name;
					results.splice(results.indexOf(target), 1);
					results.unshift(target);
					return results;
				}
				const info = await lookup("TMDB", tmRoot + hit.id, {
					append_to_response: "external_ids",
				});
				const imdb = info.external_ids?.imdb_id;
				const row = imdb && rows.find((r) => r.show?.externals?.imdb === imdb);
				const target =
					row && results.find((r) => r.id === "tvmaze:" + row.show.id);
				if (target) {
					target.aliases = [target.title];
					target.title = hit.name;
					results.splice(results.indexOf(target), 1);
					results.unshift(target);
				}
			}
		} catch {
			/* Preserve TVmaze results on provider outage. */
		}
	}
	// A translated search may rank a spin-off ahead of the original when TMDB
	// is unavailable. Limit alternate-name lookups to this ambiguous case.
	if (
		category === "tv" &&
		q &&
		results.length > 1 &&
		results[0].title.toLowerCase().startsWith(q.toLowerCase() + ":")
	) {
		const candidate = results[1];
		try {
			const names = await lookup(
				"TVmaze",
				"https://api.tvmaze.com/shows/" + candidate.id.slice(7) + "/akas",
				{},
			);
			if (names.some((a) => sameName(a.name, q))) {
				candidate.aliases = [candidate.title];
				candidate.title = q;
				results.unshift(...results.splice(1, 1));
			}
		} catch {
			/* The candidate is still accessible under its original name. */
		}
	}
	return results;
}

async function print(category, q, page) {
	const isbn = q.replace(/[ -]/g, "");
	const term = !q
		? "subject:" +
			(category === "books" ? "fiction" : category) +
			" language:eng"
		: /^(?:\d{9}[\dXx]|\d{13})$/.test(isbn)
			? `isbn:${isbn}`
			: q;
	const subject = { manga: "manga", comics: "comics" }[category];
	const result = await lookup(
		"Open Library",
		"https://openlibrary.org/search.json",
		{
			q: term,
			...(subject ? { subject } : {}),
			page: String(page),
			limit: String(q ? size : 60),
			fields:
				"key,title,author_name,first_publish_year,cover_i,subject,cover_edition_key",
		},
	);
	const matches = result.docs
		.filter((d) => {
			if (!/^\/works\/OL\d+W$/.test(d.key) || !d.title) return false;
			const tags = d.subject || [];
			const manga = tags.some((t) =>
				/(?:^(?:form:)?manga(?: volume| series)?$|^comics & graphic novels, (?:east asian style, )?manga(?:,|$))/i.test(
					t,
				),
			);
			const drawn = tags.some((t) =>
				/^(?:form:)?(?:comic books, strips, etc\.?|comics?|graphic novels?)$/i.test(
					t,
				),
			);
			if (category === "manga") return manga;
			if (category === "comics") return !manga && drawn;
			return !manga && !drawn;
		})
		.map((d) => ({
			id: `ol:${d.key.split("/").pop()}`,
			category,
			title: d.title,
			year: String(d.first_publish_year || ""),
			creator: (d.author_name || []).slice(0, 5).join(", "),
			cover: d.cover_i
				? "https://covers.openlibrary.org/b/id/" +
					d.cover_i +
					"-M.jpg?default=false"
				: /^OL[0-9]+M$/.test(d.cover_edition_key || "")
					? "https://covers.openlibrary.org/b/olid/" +
						d.cover_edition_key +
						"-M.jpg?default=false"
					: "",
			genres: (d.subject || [])
				.filter((t) => /^genre:/i.test(t))
				.slice(0, 5)
				.map((t) => t.slice(6))
				.join(", "),
			source: "Open Library",
			url: `https://openlibrary.org${d.key}`,
			edition: d.cover_edition_key || "",
		}));
	if (!q && result.docs.length && !matches.length)
		Object.defineProperty(matches, "skip", { value: true });
	return matches;
}

const types = {
	movies: ["Q11424", "Q24869", "Q202866"],
	games: ["Q7889"],
	songs: ["Q7366", "Q134556"],
	albums: ["Q482994", "Q208569", "Q209939", "Q222910"],
};
async function wiki(category, q, page) {
	const clean = q.replace(/[^\p{L}\p{N}\s'’.-]/gu, " ").trim();
	if (q && !clean) return [];
	const data = await lookup("Wikidata", "https://www.wikidata.org/w/api.php", {
		action: "query",
		generator: "search",
		gsrnamespace: "0",
		gsrlimit: String(q ? size : 40),
		gsroffset: String((page - 1) * (q ? size : 40)),
		gsrsearch:
			(clean ? '"' + clean + '" ' : "") +
			"haswbstatement:" +
			types[category].map((id) => `P31=${id}`).join("|"),
		prop: "entityterms",
		wbetlanguage: "en",
		format: "json",
		formatversion: "2",
	});
	const records = (data.query?.pages || [])
		.sort((a, b) => a.index - b.index)
		.filter((p) => p.entityterms?.label?.[0] && /^Q\d+$/.test(p.title))
		.map((p) => {
			const description = p.entityterms.description?.[0] || "";
			return {
				id: `wd:${p.title}`,
				category,
				title: p.entityterms.label[0],
				aliases: p.entityterms.alias?.slice(0, 5) || [],
				year: description.match(/^\d{4}\b/)?.[0] || "",
				creator: description.match(/\bby (.{1,100})$/)?.[1] || "",
				cover: "",
				genres: "",
				source: "Wikidata",
				url: `https://www.wikidata.org/wiki/${p.title}`,
			};
		});
	if (!q && data.continue && !records.length)
		Object.defineProperty(records, "skip", { value: true });
	if (category === "songs" && records.length)
		await songInfo(records).catch(() => {});
	if (category === "albums" && records.length) {
		// A failed enrichment must never hide the actual matches.
		await enrichAlbums(records).catch(() => {});
	}
	return records;
}

function publication(record, claims) {
	// P577 may specify just a year or month. Never guess the missing day.
	const dates = (claims?.P577 || []).filter((x) => x.rank !== "deprecated");
	const preferred = dates.filter((x) => x.rank === "preferred");
	const candidates = (preferred.length ? preferred : dates)
		.map((x) => x.mainsnak?.datavalue?.value)
		.filter((x) => x?.precision >= 9 && /^\+\d{4}-\d{2}-\d{2}T/.test(x.time))
		.sort((a, b) => a.time.localeCompare(b.time));
	const first = candidates[0];
	if (!first) return;
	const iso = first.time.slice(1, 11);
	record.year = iso.slice(0, 4);
	if (
		first.precision >= 11 &&
		Number.isFinite(Date.parse(iso)) &&
		new Date(iso).toISOString().slice(0, 10) === iso
	)
		record.release = iso;
}

async function enrichAlbums(records) {
	const ids = records.map((r) => r.id.slice(3)).join("|");
	const base = "https://www.wikidata.org/w/api.php";
	const result = await lookup("Wikidata", base, {
		action: "wbgetentities",
		ids,
		props: "claims",
		format: "json",
	});
	const tracks = new Map(),
		selected = new Set();
	for (const r of records) {
		const claims = result.entities?.[r.id.slice(3)]?.claims || {};
		publication(r, claims);
		const mbid = claims.P436?.find((s) => s.rank !== "deprecated")?.mainsnak
			.datavalue?.value;
		if (/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(mbid)) {
			r.cover = `https://coverartarchive.org/release-group/${mbid}/front-250`;
		}
		const sequence = (claims.P658 || [])
			.map((t) => ({
				id: t.mainsnak.datavalue?.value?.id,
				n: Number(t.qualifiers?.P1545?.[0]?.datavalue?.value),
			}))
			.filter((t) => /^Q[0-9]+$/.test(t.id) && Number.isInteger(t.n) && t.n > 0)
			.sort((a, b) => a.n - b.n);
		if (
			sequence.length &&
			sequence.length + selected.size <= 50 &&
			sequence.every((t, i) => t.n === i + 1)
		) {
			tracks.set(r, sequence);
			for (const t of sequence) selected.add(t.id);
		}
	}
	if (!selected.size) return;
	const labels = await lookup("Wikidata", base, {
		action: "wbgetentities",
		ids: [...selected].join("|"),
		props: "labels",
		languages: "en",
		format: "json",
	});
	for (const [record, sequence] of tracks) {
		const names = sequence.map(
			(t) => labels.entities?.[t.id]?.labels?.en?.value,
		);
		if (names.every(Boolean)) record.tracks = names.join("\n");
	}
}

async function music(category, q, page) {
	const album = category === "albums";
	const kind = album ? "release" : "recording";
	const term = q.replace(/["\\]/g, " ").trim();
	if (q && !term) return [];
	const data = await lookup(
		"MusicBrainz",
		`https://musicbrainz.org/ws/2/${kind}`,
		{
			query: !term
				? album
					? "primarytype:album AND status:official"
					: "primarytype:album AND video:false"
				: `${kind}:"${term}"${album ? " AND primarytype:album" : ""}`,
			fmt: "json",
			limit: String(size),
			offset: String((page - 1) * size),
		},
	);
	return (data[`${kind}s`] || [])
		.filter((r) => r.id && r.title)
		.map((r) => {
			const date = album ? r.date : r["first-release-date"];
			return {
				id: `mb:${kind}:${r.id}`,
				category,
				title: r.title,
				year: date?.slice(0, 4) || "",
				release: /^\d{4}-\d{2}-\d{2}$/.test(date || "") ? date : "",
				creator: (r["artist-credit"] || [])
					.map((a) => (a.name || a.artist?.name || "") + (a.joinphrase || ""))
					.join(""),
				genres: (r.tags || [])
					.slice(0, 5)
					.map((t) => t.name)
					.join(", "),
				detail: r.releases?.[0]?.title || "",
				source: "MusicBrainz",
				url: `https://musicbrainz.org/${kind}/${r.id}`,
				cover: album
					? `https://coverartarchive.org/release/${r.id}/front-250`
					: r.releases?.[0]?.id
						? `https://coverartarchive.org/release/${r.releases[0].id}/front-250`
						: "",
				...(!album && r.length > 0 ? { runtime: r.length / 60000 } : {}),
			};
		});
}

/** @param {string} category @param {string} query @param {number} [page] @param {string} [genre] @returns {Promise<Result[]>} */
export async function search(category, query, page = 1, genre = "") {
	const q = String(query ?? "")
		.normalize("NFC")
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, 100);
	if (!Number.isSafeInteger(page) || page < 1 || page > 100000)
		throw new Error("Choose a page from 1 to 100000.");
	if (q.length === 1) return [];
	let rows;
	if (category === "tv" || category === "anime")
		rows = await shows(category, q, page);
	else if (
		category === "games" &&
		/^[a-fA-F0-9]{32}$/.test(process.env.RAWG_API_KEY || "")
	) {
		try {
			rows = await games(q, page);
		} catch {
			rows = await wiki(category, q, page);
		}
	} else if (["books", "comics", "manga"].includes(category))
		rows = await print(category, q, page);
	else if (mbAgent && ["songs", "albums"].includes(category))
		rows = await music(category, q, page);
	else if (category === "movies" && filmToken()) {
		try {
			rows = await movieSearch(lookup, q, page, genre);
		} catch {
			rows = await wiki(category, q, page);
		}
	} else if (Object.hasOwn(types, category))
		rows = await wiki(category, q, page);
	else return [];
	const out = [...new Map(rows.map((r) => [r.id, r])).values()];
	if (rows.skip) Object.defineProperty(out, "skip", { value: true });
	if (
		!q &&
		category === "anime" &&
		!out.length &&
		(
			await lookup("TVmaze", "https://api.tvmaze.com/shows", {
				page: String(page - 1),
			})
		).length
	)
		Object.defineProperty(out, "skip", { value: true });
	return out;
}

export async function schedule(country, date) {
	if (!/^[A-Z]{2}$/.test(country) || !/^\d{4}-\d{2}-\d{2}$/.test(date))
		throw Error("Invalid region or date");
	const episodes = await lookup("TVmaze", "https://api.tvmaze.com/schedule", {
		country,
		date,
	});
	return episodes
		.filter(
			(e) =>
				e?.show?.id &&
				e.id &&
				e.show.name &&
				e.show.url?.startsWith("https://"),
		)
		.map((e) => {
			const s = e.show;
			const anime =
				s.genres?.includes("Anime") ||
				(s.type === "Animation" && s.language === "Japanese");
			return {
				episode: e.id,
				air: e.airstamp || "",
				name: e.name || "",
				season: e.season,
				number: e.number,
				minutes: e.runtime ?? null,
				network: s.network?.name || s.webChannel?.name || "",
				show: {
					id: "tvmaze:" + s.id,
					category: anime ? "anime" : "tv",
					title: s.name,
					year: s.premiered?.slice(0, 4) || "",
					release: s.premiered || "",
					cover: s.image?.medium || "",
					creator: "",
					genres: s.genres?.join(", ") || "",
					source: "TVmaze",
					url: s.url,
				},
			};
		});
}

export async function bookDescription(work) {
	if (!/^OL[0-9]+W$/.test(work)) throw Error("Invalid book");
	const data = await lookup(
		"Open Library",
		"https://openlibrary.org/works/" + work + ".json",
		{},
	);
	const raw =
		typeof data.description === "string"
			? data.description
			: data.description?.value;
	return { description: typeof raw === "string" ? raw.slice(0, 600) : "" };
}

// A series average is never used for individual episode logs.
export async function episodes(show) {
	if (!/^[1-9]\d{0,8}$/.test(show)) throw Error("Invalid series");
	const rows = await lookup(
		"TVmaze",
		"https://api.tvmaze.com/shows/" + show + "/episodes",
		{ specials: "1" },
	);
	if (!Array.isArray(rows)) throw Error("Invalid response");
	return rows
		.filter((e) => Number.isSafeInteger(e?.id) && e.id > 0)
		.map((e) => ({
			id: e.id,
			season: Number.isInteger(e.season) ? e.season : null,
			...(e.type && e.type !== "regular" ? { special: true } : {}),
			number: Number.isInteger(e.number) ? e.number : null,
			title: String(e.name || "").slice(0, 220),
			date: e.airdate || "",
			url:
				typeof e.url === "string" &&
				e.url.startsWith("https://www.tvmaze.com/episodes/")
					? e.url
					: "",
			minutes: Number.isFinite(e.runtime) && e.runtime > 0 ? e.runtime : null,
		}));
}

async function songInfo(rows) {
	const base = "https://www.wikidata.org/w/api.php";
	const get = async (ids, props) =>
		(
			await lookup("Wikidata", base, {
				action: "wbgetentities",
				ids: ids.join("|"),
				props,
				languages: "en",
				format: "json",
			})
		).entities;
	const songs = await get(
		rows.map((r) => r.id.slice(3)),
		"claims",
	);
	const links = rows.map((r) => {
		const c = songs[r.id.slice(3)]?.claims;
		publication(r, c);
		const group = c?.P436?.find((x) => x.rank !== "deprecated")?.mainsnak
			?.datavalue?.value;
		if (/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(group))
			r.cover =
				"https://coverartarchive.org/release-group/" + group + "/front-250";
		const id = (p) =>
			c?.[p]?.find((v) => v.rank !== "deprecated")?.mainsnak.datavalue?.value
				?.id;
		return [id("P1433") || id("P361"), id("P175"), id("P136")];
	});
	const ids = [
		...new Set(
			[0, 1, 2]
				.flatMap((n) => links.map((v) => v[n]))
				.filter((x) => /^Q[0-9]+$/.test(x)),
		),
	].slice(0, 50);
	if (!ids.length) return;
	const entities = await get(ids, "labels|claims");
	const name = (id) => entities[id]?.labels?.en?.value || "";
	rows.forEach((r, j) => {
		const [album, artist, genre] = links[j];
		r.creator = name(artist) || r.creator;
		r.genres = name(genre);
		const claims = entities[album]?.claims;
		const mbid = claims?.P436?.find((x) => x.rank !== "deprecated")?.mainsnak
			.datavalue?.value;
		if (
			claims?.P31?.some((x) =>
				types.albums.includes(x.mainsnak.datavalue?.value?.id),
			) ||
			mbid
		)
			r.detail = name(album);
		if (/^[a-f0-9-]{36}$/i.test(mbid))
			r.cover =
				"https://coverartarchive.org/release-group/" + mbid + "/front-250";
	});
}

async function games(q, page) {
	const result = await lookup("RAWG", "https://api.rawg.io/api/games", {
		key: process.env.RAWG_API_KEY,
		page: String(page),
		page_size: "32",
		...(q ? { search: q } : { ordering: "-added" }),
	});
	if (!Array.isArray(result.results)) throw Error("Invalid games response");
	return result.results
		.filter(
			(g) =>
				Number.isSafeInteger(g.id) && g.name && /^[a-z0-9-]+$/.test(g.slug),
		)
		.map((g) => ({
			id: "rawg:" + g.id,
			category: "games",
			title: g.name,
			source: "RAWG",
			detail: (g.platforms || [])
				.map((p) => p.platform?.name)
				.filter(Boolean)
				.join(", ")
				.slice(0, 500),
			url: "https://rawg.io/games/" + g.slug,
			year: g.released?.slice(0, 4) || "",
			release: g.released || "",
			creator: "",
			genres: (g.genres || []).map((t) => t.name).join(", "),
			cover: /^https:\/\/media\.rawg\.io\/media\//.test(g.background_image)
				? g.background_image.replace(
						"/media/games/",
						"/media/crop/600/400/games/",
					)
				: "",
		}));
}

// Public catalogue links only. Avoid fetching the show again after a live search.
const showLinks = new Map();
function rememberLink(show, id = show?.id) {
	const imdb = show?.externals?.imdb;
	if (/^tt[0-9]{7,12}$/.test(imdb)) {
		if (showLinks.size >= 750) showLinks.delete(showLinks.keys().next().value);
		showLinks.set(String(id), { imdb, until: Date.now() + 900000 });
	}
	return show;
}

export function seriesPoster(index) {
	const regular = (index.seasons || []).filter((s) => s.season_number > 0);
	const first = regular.find((s) => s.season_number === 1)?.poster_path;
	const later = new Set(
		regular.filter((s) => s.season_number > 1).map((s) => s.poster_path),
	);
	const options = later.size
		? [first, index.poster_path]
		: [index.poster_path, first];
	const file = options.find(
		(p) =>
			typeof p === "string" &&
			/^\/[a-zA-Z0-9_-]+\.jpg$/.test(p) &&
			!later.has(p),
	);
	return file ? "https://image.tmdb.org/t/p/w500" + file : "";
}

export async function televisionArt(show) {
	const detail = await resolveSeries(show, true);
	if (!detail) return null;
	const id = detail.tv.id;
	const index = await lookup("TMDB", tmRoot + id, {
		append_to_response: "external_ids",
	});
	if (index.id !== Number(id) || index.external_ids?.imdb_id !== detail.imdb)
		return null;
	return seriesPoster(index) || null;
}

async function resolveSeries(show, useSearchLink) {
	if (!filmToken() || !/^[1-9]\d{0,8}$/.test(show)) return null;
	const link = useSearchLink ? showLinks.get(String(show)) : undefined;
	const imdb =
		link?.until > Date.now()
			? link.imdb
			: rememberLink(
					await lookup("TVmaze", "https://api.tvmaze.com/shows/" + show, {}),
					show,
				)?.externals?.imdb;
	if (!/^tt\d{7,12}$/.test(imdb)) return null;
	const matches = await lookup(
		"TMDB",
		"https://api.themoviedb.org/3/find/" + imdb,
		{ external_source: "imdb_id", language: "en-US" },
	);
	const rows = matches.tv_results;
	if (!Array.isArray(rows) || rows.length !== 1) return null;
	const tv = rows[0];
	if (!Number.isSafeInteger(tv?.id) || tv.id <= 0 || tv.adult) return null;
	return { tv, imdb };
}
export async function televisionDetails(show) {
	const result = await resolveSeries(show, false);
	if (!result) return null;
	const { tv } = result;
	return {
		url: "https://www.themoviedb.org/tv/" + tv.id,
		overview: typeof tv.overview === "string" ? tv.overview.slice(0, 800) : "",
		cover: /^\/[a-zA-Z0-9_-]+\.jpg$/.test(tv.poster_path || "")
			? "https://image.tmdb.org/t/p/w500" + tv.poster_path
			: "",
	};
}

// Fixed provider endpoints only. Reuse the catalogue's throttling and cache.
// Preserve TVmaze episode IDs (used by diary entries). Cross-check broadcast
// slots through an unambiguous IMDb link, never a title-only TMDB lookup.
const tmRoot = "https://api.themoviedb.org/3/tv/";
const validMinutes = (n) => Number.isFinite(n) && n > 0 && n <= 600;
const coordinate = (e) => e.season + ":" + e.number;
const sameName = (a, b) =>
	a && b && a.trim().toLowerCase() === b.trim().toLowerCase();

// Keep the journal's TVmaze episode IDs. A shifted season boundary is safe
// only when the complete ordered release-date vectors agree.
export function reconcileGuide(rows, index, parts, today, broadcast = false) {
	const unique = new Map();
	for (const e of rows) {
		if (unique.has(e.id)) continue;
		unique.set(e.id, e);
	}
	rows = [...unique.values()];
	const regular = rows.filter(
		(e) =>
			!e.special && e.number > 0 && e.season > 0 && e.date && e.date <= today,
	);
	const extras = rows.filter((e) => e.special || !e.number || !e.season);
	const expected = index.seasons
		.filter((s) => s.season_number > 0 && s.air_date && s.air_date <= today)
		.sort((a, b) => a.season_number - b.season_number);
	if (
		!expected.length ||
		expected.some((s, j) => s.season_number !== j + 1) ||
		(index.number_of_seasons &&
			index.number_of_seasons !==
				index.seasons.filter((s) => s.season_number > 0).length) ||
		new Set(expected.map((s) => s.season_number)).size !== expected.length
	)
		throw Error("Invalid seasons");
	const guide = [];
	for (const s of expected) {
		const n = s.season_number,
			list = parts.get(n);
		if (!list?.length || list.length !== s.episode_count)
			throw Error("Incomplete season");
		for (const [j, e] of list.entries()) {
			if (
				e.season_number !== n ||
				e.episode_number !== j + 1 ||
				!Number.isSafeInteger(e.id) ||
				e.id <= 0
			)
				throw Error("Invalid episode");
			if (
				!e.air_date ||
				e.air_date > today ||
				/^(official )?(trailer|promo|teaser)( |$)/i.test(e.name)
			)
				continue;
			guide.push({
				season: n,
				number: j + 1,
				date: e.air_date,
				title: String(e.name || "").slice(0, 220),
				tmdbId: e.id,
				minutes: e.runtime,
			});
		}
	}
	if (
		!guide.length ||
		new Set(guide.map((e) => e.tmdbId)).size !== guide.length
	)
		throw Error("Invalid guide");
	const aligned =
		regular.length === guide.length &&
		regular.every((e, j) => e.date === guide[j].date);
	const byKey = new Map(regular.map((e) => [coordinate(e), e]));
	const normalized = (name) =>
		name?.toLowerCase().replace(/: part (\d+)$/, " ($1)");
	const same = (e, t) =>
		e &&
		(e.date === t.date || sameName(normalized(e.title), normalized(t.title)));
	const specialFor = (t) =>
		extras.find((e) => e.date === t.date && sameName(e.title, t.title));
	const links = guide.map((t, j) =>
		aligned ? regular[j] : byKey.get(coordinate(t)),
	);
	const verified = new Set(
		links.filter((e, j) => same(e, guide[j])).map((e) => e.id),
	);
	// Split double episodes cannot safely be converted into a different progress unit.
	const split = regular.some((e) => !verified.has(e.id));
	// A combined episode may represent two progress units. Use the combined
	// runtime once, allocating halves only for unambiguous paired airings.
	const byAir = new Map(),
		counts = new Map();
	const key = (e, name = e.title) =>
		JSON.stringify([e.season, e.date, name?.trim().toLowerCase()]);
	for (const t of guide) byAir.set(key(t), byAir.has(key(t)) ? null : t);
	for (const e of regular) counts.set(key(e), (counts.get(key(e)) || 0) + 1);
	const splitLinks = new Map();
	if (split)
		for (const [j, e] of regular.entries()) {
			const hit = byAir.get(key(e));
			if (hit && counts.get(key(e)) === 1) splitLinks.set(e.id, hit);
			const name = e.title?.match(/^(.+) \(1\)$/)?.[1],
				next = regular[j + 1];
			if (
				!name ||
				!next ||
				next.number !== e.number + 1 ||
				key(next) !== key(e, name + " (2)") ||
				counts.has(key(e, name))
			)
				continue;
			const whole = byAir.get(key(e, name));
			if (!validMinutes(whole?.minutes)) continue;
			const half = { ...whole, minutes: whole.minutes / 2, allocated: true };
			splitLinks.set(e.id, half);
			splitLinks.set(next.id, half);
		}
	const repeatedSlots = new Set(
		[30, 60].filter(
			(n) => guide.filter((t) => t.minutes === n).length >= guide.length * 0.8,
		),
	);
	const episodes = [];
	for (const [j, item] of (split ? regular : guide).entries()) {
		const e = split ? item : links[j],
			t = split ? splitLinks.get(e.id) : item;
		if (!split && specialFor(t) && !e) continue;
		const match = t && same(e, t);
		// Streaming providers frequently round each duration up. Keep the existing
		// second source for rounding-only disagreements, never for broadcast slots.
		const roundingOnly =
			!broadcast &&
			match &&
			validMinutes(e.minutes) &&
			Math.abs(e.minutes - t.minutes) === 1;
		const use =
			t && (!split || match) && validMinutes(t.minutes) && !roundingOnly;
		const fallback = (split || match) && validMinutes(e?.minutes);
		const minutes = use ? t.minutes : fallback ? e.minutes : null;
		episodes.push({
			...(split ? e : t),
			id: e?.id ?? 10000000000 + t.tmdbId,
			url: e?.url || "",
			title: (split ? e.title : t.title) || e?.title || "",
			tmdbId: !t?.allocated && (match || !split) ? t.tmdbId : undefined,
			allocated: t?.allocated,
			minutes,
			source: use ? "TMDB" : fallback ? "TVmaze" : "unknown",
			slot: !!(
				broadcast &&
				[30, 60].includes(minutes) &&
				(!use || (e?.minutes === minutes && repeatedSlots.has(minutes)))
			),
		});
	}
	const seasons = [...new Set(episodes.map((e) => e.season))].map((n) => ({
		number: n,
		name:
			(!split && expected.find((s) => s.season_number === n)?.name) ||
			"Season " + n,
		count: episodes.filter((e) => e.season === n).length,
	}));
	return {
		episodes: [...episodes, ...extras.map((e) => ({ ...e, special: true }))],
		seasons,
		status: index.status,
		source: split ? "TVmaze + TMDB" : "TMDB + TVmaze",
		layout: split ? "original" : "tmdb",
		guideVersion: 2,
		partial: false,
		missingRuntimes: episodes.filter((e) => !e.minutes).length,
	};
}

async function loadGuide(show, rows, info, broadcast) {
	const detail = await televisionDetails(show);
	if (!detail) return;
	const tmdb = detail.url.split("/").pop();
	const root = tmRoot + tmdb;
	// Speculate only the first batch, then use the authoritative TMDB index.
	const first = [
		...new Set(
			rows
				.filter((e) => !e.special && e.season > 0)
				.map((e) => "season/" + e.season),
		),
	].slice(0, 8);
	const index = await lookup("TMDB", root, {
		append_to_response: ["external_ids", ...first].join(","),
	});
	if (!Array.isArray(index.seasons)) return;
	if (
		index.id !== Number(tmdb) ||
		index.external_ids?.imdb_id !== info.externals.imdb
	)
		throw Error("Series identity conflict");
	const today = new Date().toISOString().slice(0, 10);
	const parts = new Map();
	const nums = index.seasons
		.filter((s) => s.season_number > 0 && s.air_date && s.air_date <= today)
		.filter((s) => {
			const list = index["season/" + s.season_number]?.episodes;
			if (!Array.isArray(list) || list.length !== s.episode_count) return true;
			parts.set(s.season_number, list);
			return false;
		})
		.map((s) => s.season_number);
	for (let j = 0; j < nums.length; j += 8) {
		const batch = nums.slice(j, j + 8);
		const result = await lookup("TMDB", root, {
			append_to_response: batch.map((n) => "season/" + n).join(","),
		});
		for (const n of batch) {
			let list = result["season/" + n]?.episodes;
			if (
				!Array.isArray(list) ||
				list.length !==
					index.seasons.find((s) => s.season_number === n).episode_count
			)
				list = (await lookup("TMDB", root + "/season/" + n, {})).episodes;
			parts.set(n, list);
		}
	}
	return {
		...reconcileGuide(rows, index, parts, today, broadcast),
		tmdb,
		imdb: info.externals.imdb,
		broadcast,
		year: index.first_air_date?.slice(0, 4),
	};
}

export async function seriesMetadata(show) {
	if (!/^[1-9]\d{0,8}$/.test(show)) throw Error("Invalid show");
	const [rows, info] = await Promise.all([
		episodes(show),
		lookup("TVmaze", "https://api.tvmaze.com/shows/" + show, {}),
	]);

	const broadcast = !!info.network && !info.webChannel;
	const regular = rows.filter(
		(e) => e.number > 0 && e.season > 0 && !e.special,
	);
	const seasons = [...new Set(regular.map((e) => e.season))];
	const slot =
		regular.length >= 2 &&
		broadcast &&
		regular.filter((e) => [30, 60].includes(e.minutes)).length >=
			regular.length * 0.8;
	const anime =
		info.genres?.includes("Anime") ||
		(info.type === "Animation" && info.language === "Japanese");
	const format = anime && broadcast ? "TV" : "";
	let tmdb,
		partial = false;
	const alt = new Map();
	if (!anime && filmToken()) {
		try {
			const result = await loadGuide(show, rows, info, broadcast);
			if (result) return result;
		} catch {
			partial = true;
		}
	}

	if (
		!partial &&
		filmToken() &&
		seasons.length &&
		(slot || broadcast || regular.some((e) => !e.minutes))
	) {
		try {
			const detail = await televisionDetails(show);
			if (detail) {
				tmdb = detail.url.split("/").pop();
				for (let j = 0; j < seasons.length && j < 60; j += 10) {
					const list = seasons.slice(j, j + 10);
					const data = await lookup(
						"TMDB",
						"https://api.themoviedb.org/3/tv/" + tmdb,
						{ append_to_response: list.map((n) => "season/" + n).join(",") },
					);
					for (const season of list) {
						let candidates = data["season/" + season]?.episodes;
						if (!Array.isArray(candidates) && j === 0 && list.length <= 6) {
							const fallback = await lookup(
								"TMDB",
								"https://api.themoviedb.org/3/tv/" + tmdb + "/season/" + season,
								{},
							);
							candidates = fallback.episodes;
						}
						if (!Array.isArray(candidates)) continue;
						const original = regular.filter((e) => e.season === season);
						for (const e of original) {
							const hit = candidates.find(
								(a) =>
									a.episode_number === e.number && a.season_number === season,
							);
							if (
								!hit ||
								!Number.isFinite(hit.runtime) ||
								hit.runtime <= 0 ||
								hit.runtime > 600
							)
								continue;
							const sameDate = e.date && hit.air_date === e.date;
							const sameTitle =
								e.title && hit.name?.toLowerCase() === e.title.toLowerCase();
							if (!sameDate && !sameTitle) continue;
							if (original.length !== candidates.length && !sameTitle) continue;
							alt.set(e.id, hit.runtime);
						}
					}
				}
			}
		} catch {
			partial = true;
		}
	}
	return {
		guideVersion: anime ? undefined : 2,
		source: alt.size ? "TVmaze + TMDB" : "TVmaze",
		tmdb,
		partial,
		format,
		broadcast,
		year: info.premiered?.slice(0, 4),
		episodes: rows.map(
			({ id, number, season, date, minutes, special, title, url }) => {
				const other = alt.get(id);
				const suspect =
					!special &&
					slot &&
					[30, 60].includes(minutes) &&
					(!other || other === minutes);
				return {
					id,
					title,
					url,
					number,
					season,
					date,
					special,
					minutes:
						other &&
						(!minutes || suspect || ([30, 60].includes(minutes) && broadcast))
							? other
							: minutes,
					slot: suspect,
					source:
						other && (!minutes || (broadcast && [30, 60].includes(minutes)))
							? "TMDB"
							: "TVmaze",
				};
			},
		),
	};
}
export async function historyMetadata(id) {
	if (id?.startsWith("art:")) return malBatch(id);
	if (
		!process.env.MAL_CLIENT_ID &&
		/^mal:(anime|manga):[1-9]\d{0,9}$/.test(id)
	) {
		return (await malBatch(id.replace("mal:", "art:")))[id] || {};
	}
	if (typeof id !== "string") throw Error("Missing identifier");
	if (/^tvmaze:[1-9]\d{0,8}$/.test(id)) return seriesMetadata(id.split(":")[1]);
	if (/^mal:manga:[1-9]\d{0,9}$/.test(id) && process.env.MAL_CLIENT_ID) {
		const a = await lookup(
			"MAL",
			"https://api.myanimelist.net/v2/manga/" + id.split(":")[2],
			{ fields: "num_chapters,num_volumes,media_type,status" },
		);
		return {
			source: "MAL",
			format: a.media_type,
			total: a.status === "finished" ? a.num_chapters : undefined,
			volumeTotal: a.status === "finished" ? a.num_volumes : undefined,
		};
	}
	if (/^tmdb:movie:[1-9]\d{0,9}$/.test(id) && filmToken()) {
		const m = await lookup(
			"TMDB",
			"https://api.themoviedb.org/3/movie/" + id.split(":")[2],
			{},
		);
		return {
			runtime: Number.isFinite(m.runtime) && m.runtime > 0 ? m.runtime : null,
		};
	}
	if (/^OL\d{1,12}W$/.test(id)) {
		// A work is not an edition. Accept a sole edition or a consistent sample.
		const editions = await lookup(
			"Open Library",
			"https://openlibrary.org/works/" + id + "/editions.json",
			{ limit: "12" },
		);
		const pages = (editions.entries || [])
			.map((e) => e.number_of_pages)
			.filter((n) => Number.isSafeInteger(n) && n > 0 && n <= 50000)
			.sort((a, b) => a - b);
		if (
			!pages.length ||
			(editions.size !== 1 &&
				(pages.length < 3 || pages.at(-1) > 1.2 * pages[0]))
		)
			return {};
		return {
			pages: pages[Math.floor(pages.length / 2)],
			source: "Open Library work",
		};
	}
	if (/^OL\d{1,12}M$/.test(id)) {
		const edition = await lookup(
			"Open Library",
			"https://openlibrary.org/books/" + id + ".json",
			{},
		);
		return {
			pages:
				Number.isSafeInteger(edition.number_of_pages) &&
				edition.number_of_pages > 0
					? edition.number_of_pages
					: null,
		};
	}
	if (/^mal:anime:[1-9]\d{0,9}$/.test(id) && process.env.MAL_CLIENT_ID) {
		const a = await lookup(
			"MAL",
			"https://api.myanimelist.net/v2/anime/" + id.split(":")[2],
			{
				fields:
					"average_episode_duration,num_episodes,alternative_titles,start_date,media_type",
			},
		);
		return {
			source: "MAL",
			format: a.media_type,
			runtime: a.average_episode_duration / 60 || null,
			total: a.num_episodes,
			aliases: [
				a.title,
				a.alternative_titles?.en,
				a.alternative_titles?.ja,
				...(a.alternative_titles?.synonyms || []),
			].filter(Boolean),
			year: a.start_date?.slice(0, 4),
		};
	}
	return {};
}
export async function historySearch(q, year) {
	if (typeof q !== "string" || !q.trim() || q.length > 120)
		throw Error("Invalid search");
	const films = filmToken()
		? movieSearch(lookup, q, 1, "", year)
		: search("movies", q);
	const series = await Promise.all([
		films,
		shows("tv", q, 1),
		shows("anime", q, 1),
	]);
	return series.flat();
}

// Require a one-to-one external mapping. Names or search rank alone cannot identify a season.
export function mappedMedia(category, ids, result) {
	const output = {};
	for (const id of ids) {
		const rows = result.data?.filter(
			(r) =>
				r.attributes?.externalSite === "myanimelist/" + category &&
				r.attributes.externalId === id,
		);
		if (rows?.length !== 1) continue;
		const link = rows[0].relationships?.item?.data;
		if (link?.type !== category) continue;
		const a = result.included?.find(
			(i) => i.type === category && i.id === link.id,
		)?.attributes;
		if (!a) continue;
		const film = a.subtype === "movie";
		const length = a.episodeLength;
		const runtime =
			category === "anime" &&
			Number.isInteger(length) &&
			length >=
				(film &&
				!(a.episodeCount > 1 && a.totalLength === length * a.episodeCount)
					? 30
					: 1) &&
			length <= 360 &&
			!(a.subtype === "TV" && length === 30)
				? length
				: undefined;
		const cover = a.posterImage?.small;
		output["mal:" + category + ":" + id] = {
			source: "Kitsu",
			cover:
				/^https:\/\/media\.kitsu\.app\/(anime|manga)\/(?:poster_images\/\d+\/small|\d+\/poster_image\/small-[0-9a-f]+)\.(?:jpg|png|jpeg|webp)$/.test(
					cover,
				)
					? cover
					: undefined,
			year: a.startDate?.match(/^\d{4}/)?.[0],
			runtime,
			total: a.episodeCount || undefined,
			aliases: [
				...new Set(
					[a.canonicalTitle, ...Object.values(a.titles || {})].filter(
						(n) => typeof n === "string" && n.length && n.length <= 500,
					),
				),
			],
		};
	}
	return output;
}
export async function malBatch(key) {
	if (!/^art:(anime|manga):[1-9]\d{0,9}(,[1-9]\d{0,9}){0,9}$/.test(key))
		throw Error("Invalid media identifiers");
	const [, category, numbers] = key.split(":");
	const result = await lookup("Kitsu", "https://kitsu.io/api/edge/mappings", {
		"filter[externalSite]": "myanimelist/" + category,
		"filter[externalId]": numbers,
		include: "item",
		"page[limit]": "20",
	});
	return mappedMedia(category, numbers.split(","), result);
}
