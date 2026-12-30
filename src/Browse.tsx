import { Television } from "./Television";
import { useSeriesPoster } from "./tvArtwork";
import { Fragment, lazy, Suspense } from "react";
import { useEnvironment } from "./useEnvironment";
import { environments } from "./environment";
import { requestArt, warmArt } from "./artwork";
import { useVisit, useField } from "./visit";
import { catalogue, posterPath } from "./catalogue";
import { audio } from "./sound";
import { artwork, dvdSelection } from "./film-selection";
import { BookRows, JewelCases } from "./CollectionsStudio";
import selection from "./album-selection.json";
import { useTVSpin } from "./tv-spin";
import { Ribbon } from "./Ribbon";
import { useLayoutEffect, useEffect, useRef, useState } from "react";
import {
	blank,
	builtins,
	day,
	statuses,
	suggestions,
	type Category,
} from "./domain";
import type { Data, Item } from "./schema";
import { ChevronLeft, ChevronRight, Dices, Plus, Search } from "lucide-react";
const MangaShop = lazy(() => import("./MangaShop"));
const GameShop = lazy(() => import("./GameShop"));
const VideoShop = lazy(() => import("./VideoShop"));
export function Cover({
	item: i,
	eager = false,
	priority,
	coast = false,
}: {
	coast?: boolean;
	eager?: boolean;
	priority?: number;
	item: Parameters<typeof useSeriesPoster>[0];
}) {
	const series = useSeriesPoster(i, coast || (priority ?? 0) > 2);
	const [broken, set] = useState(""),
		[ready, loaded] = useState("");
	const cover = series.url && series.url !== broken ? series.url : artwork(i);
	const archive =
		/^https:\/\/(covers\.openlibrary\.org|coverartarchive\.org)\//.test(cover);
	const ref = useRef<HTMLImageElement>(null);
	const order = useRef(0);
	const [direct, fallback] = useState("");
	const path = direct === cover ? cover : posterPath(cover);
	const urgent = eager || priority !== undefined;
	useLayoutEffect(() => {
		order.current = priority ?? 0;
	}, [priority]);
	useEffect(() => {
		const image = ref.current;
		if (!image || !cover || broken === cover || ready === cover) return;
		const begin = (n: number | (() => number)) =>
			requestArt(image, path, n, () => {
				if (path !== cover) fallback(cover);
				else set(cover);
			});
		if (urgent) {
			if (!coast) return begin(() => order.current);
			// Keep passing jackets from flooding the queue during a flick.
			let stop: (() => void) | undefined;
			const delay = window.setTimeout(() => {
				stop = begin(() => order.current);
			}, 120);
			return () => {
				clearTimeout(delay);
				stop?.();
			};
		}
		let cancel: (() => void) | undefined;
		const observer = new IntersectionObserver(
			([entry]) => {
				if (entry.isIntersecting) {
					if (!cancel)
						cancel = begin(
							archive
								? () => {
										const { top, bottom } = image.getBoundingClientRect();
										if (image.closest(".jewel")) return 20;
										return bottom > 0 && top < innerHeight
											? top < innerHeight * 0.58
												? 1
												: 2
											: 8;
									}
								: entry.boundingClientRect.top < innerHeight
									? 2
									: 8,
						);
				} else {
					cancel?.();
					cancel = undefined;
				}
			},
			{ rootMargin: archive ? "450px 120px 1200px" : "320px 120px" },
		);
		observer.observe(image);
		return () => {
			observer.disconnect();
			cancel?.();
		};
	}, [urgent, cover, path, broken, ready, archive, coast]);
	return (
		<span className="cover" ref={series.ref}>
			{cover && broken !== cover ? (
				<img
					key={cover}
					ref={ref}
					decoding="async"
					style={{ opacity: ready === cover ? 1 : 0 }}
					onLoad={() => loaded(cover)}
					alt=""
				/>
			) : null}
			{(!cover || cover !== ready || broken === cover) && (
				<strong>
					{i.title}
					<small>{i.year}</small>
				</strong>
			)}
		</span>
	);
}
export function Source({ i }: { i: Item }) {
	return i.url ? (
		<a href={i.url} target="_blank" rel="noreferrer">
			{i.source} ↗
		</a>
	) : null;
}
type Props = {
	d: Data;
	cat: string;
	cats: Category[];
	edit: (i: Item, quick?: boolean) => void;
};
export function Browse({ d, cat, cats, edit }: Props) {
	const global = cat === "search",
		library = cat === "library";
	const visit = useVisit(cat);
	const restoring = useRef(visit.values.size > 0);
	const restoreY = useRef(visit.y);
	const [sheet, Sheet] = useField(visit, "sheet", 0);
	const [backwards, reverse] = useState(false);
	function flip(j: number) {
		reverse(j < sheet);
		Sheet(j);
		audio(d.prefs, cat);
	}
	const current = cats.find((c) => c.id === cat);
	const [from, From] = useField(visit, "from", ""),
		[to, To] = useField(visit, "to", ""),
		[minimum, Min] = useField(visit, "minimum", ""),
		[progress, Progress] = useField(visit, "progress", ""),
		[creator, Creator] = useField(visit, "creator", ""),
		[genre, Genre] = useField(visit, "genre", ""),
		[tag, Tag] = useField(visit, "tag", "");
	const [filter, F] = useField(visit, "filter", ""),
		[q, Q] = useField(visit, "q", ""),
		[status, S] = useField(visit, "status", ""),
		[orderBy, sortBy] = useField(visit, "sort", ""),
		[view, V] = useField(
			visit,
			"view",
			global || library || d.prefs.lite ? "Grid" : d.prefs.view,
		),
		[page, P] = useField(visit, "page", 1),
		[index, I] = useField(visit, "index", 0),
		[saved, L] = useField(visit, "saved", library),
		[fav, A] = useField(visit, "fav", false);
	const [remote, R] = useField<Item[]>(visit, "remote", []),
		[errors, E] = useState<string[]>([]),
		[busy, B] = useState(0);
	const type = current?.id || filter,
		query = q.trim().toLowerCase();
	const studio = view === "Studio";
	const stage = useRef<HTMLDivElement>(null);
	const scroll = useRef(-Infinity);
	const drag = useRef({ x: 0, time: 0 });
	const rental = studio && type === "movies";
	const light = useEnvironment(rental ? "movies" : null, d.prefs.motion);
	const games = studio && type === "games";
	const manga = studio && type === "manga";
	const shop = rental || games || manga;
	const spin = studio && type === "tv";

	const [turn, Turn] = useState(false);
	const [held, Held] = useState(false);
	const [next, Next] = useField(visit, "next", 1);
	const [end, End] = useField(visit, "end", false);
	const skipped = useRef(0);
	const [album, Album] = useState(0);

	const [dropped, Drop] = useField(visit, "dropped", 0);
	const boundary = useRef<HTMLDivElement>(null);
	const loading = useRef(false);
	const swipe = useRef([0, 0]);
	const [aisle, setAisle] = useField(visit, "aisle", "");
	const departments: Record<string, string> = {
		"28": "Action",
		"12": "Adventure",
		"16": "Animation",
		"35": "Comedy",
		"80": "Crime",
		"99": "Documentary",
		"18": "Drama",
		"14": "Fantasy",
		"27": "Horror",
		"9648": "Mystery",
		"10749": "Romance",
		"878": "Sci-fi",
		"53": "Thriller",
	};
	const shelfGenre = rental && !saved && !query ? aisle : "";
	const rentalSearch = shop && !saved && query.length >= 2;
	const feed =
		!saved && (!query || rentalSearch) && builtins.some((c) => c.id === type);
	const movies = feed && !query && type === "movies";
	const sort = movies
		? orderBy && orderBy !== "Recent"
			? orderBy
			: "Popular"
		: !orderBy || orderBy === "Popular"
			? "Recent"
			: orderBy;
	const [attempt, repeatSearch] = useField(visit, "searchAttempt", 0);
	const key = [type, query, saved, page, attempt, shelfGenre].join("|");
	const anchor = useRef<{ id: string; y: number } | null>(null);
	useLayoutEffect(() => {
		const a = anchor.current;
		if (!a) return;
		anchor.current = null;
		const el = document.querySelector(
			'[data-record="' + CSS.escape(a.id) + '"]',
		);
		if (el) scrollBy(0, el.getBoundingClientRect().top - a.y);
	});
	useEffect(() => {
		const returning = restoring.current;
		restoring.current = false;
		if (
			returning &&
			visit.values.get("loaded") &&
			visit.values.get("feedKey") === key
		)
			return;
		visit.values.set("feedKey", key);
		visit.values.set("loaded", false);
		visit.values.delete("recentIds");
		skipped.current = 0;
		E([]);
		B(0);
		End(false);
		Next(1);
		setCursor({ page: 1, query, genre: shelfGenre });
		Drop(0);
		Album(0);
		if (!returning) {
			Sheet(0);
			I(0);
			visit.values.delete("album");
		}
		const initial = feed && type === "albums" ? selection : [];
		R(
			initial.map((i) => ({
				...blank(type, day({ zone: d.prefs.zone })),
				...i,
			})),
		);
		if (rentalSearch) {
			B(1);
			setCursor({ page: 0 });
			const timer = setTimeout(() => setCursor({ page: 1, query }), 300);
			return () => clearTimeout(timer);
		}
		if (feed || saved || query.length < 2) return;
		const control = new AbortController();
		const targets = builtins.filter((c) => !type || c.id === type);
		B(targets.length);
		const timer = setTimeout(
			() => {
				for (const c of targets)
					catalogue(
						"search?cat=" +
							c.id +
							"&q=" +
							encodeURIComponent(query) +
							"&page=" +
							page,
						control.signal,
					)
						.then((items) => {
							if (control.signal.aborted) return;
							visit.values.set("loaded", true);
							Turn(true);
							R((old) => [
								...old,
								...items.map((i: Item) => ({
									...blank(c.id, day({ zone: d.prefs.zone })),
									...i,
								})),
							]);
						})
						.catch(() => {
							if (!control.signal.aborted) E((old) => [...old, c.name]);
						})
						.finally(() => {
							if (!control.signal.aborted) B((n) => n - 1);
						});
			},
			global ? 740 : 360,
		);
		return () => {
			control.abort();
			clearTimeout(timer);
		};
		// The visit snapshot is read only when a new route or query starts.
	}, [
		key,
		global,
		d.prefs.zone,
		feed,
		rentalSearch,
		shelfGenre,
		Drop,
		I,
		page,
		visit,
		saved,
		type,
		query,
		Sheet,
		R,
		End,
		Next,
	]);
	const [cursor, setCursor] = useState<{
		page: number;
		query?: string;
		genre?: string;
	}>({ page: 0 });
	const request = cursor.page;
	useEffect(() => {
		if (
			!feed ||
			end ||
			cursor.page < next ||
			(shop && (cursor.query !== query || (cursor.genre || "") !== shelfGenre))
		)
			return;
		const control = new AbortController();
		loading.current = true;
		B(1);
		E([]);
		catalogue(
			"search?cat=" +
				type +
				"&q=" +
				encodeURIComponent(query) +
				"&page=" +
				next +
				(shelfGenre ? "&genre=" + shelfGenre : ""),
			control.signal,
		)
			.then((items) => {
				if (control.signal.aborted) return;
				// Primed stores may resolve before React finishes the effect. Clear
				// busy before advancing the cursor, whose cleanup aborts the signal.
				if (shop) {
					loading.current = false;
					B(0);
				}
				// Filtered and duplicate-only pages are not provider exhaustion.
				const advanceEmpty = () => {
					Next(next + 1);
					if (++skipped.current >= 4) {
						skipped.current = 0;
						E(["No new titles in four batches"]);
						return;
					}
					setCursor({ query, genre: shelfGenre, page: next + 1 });
				};
				if (items.skip) return advanceEmpty();
				if (!items.length) {
					End(true);
					return;
				}
				const base =
					next === 1
						? (type === "albums" ? selection : []).map((i) => ({
								...blank(type, day({ zone: d.prefs.zone })),
								...i,
							}))
						: remote;
				const recent =
					(visit.values.get("recentIds") as string[] | undefined) || [];
				const seen = new Set([...recent, ...base.map((i) => i.id)]);
				const extra = items
					.filter((i: Item) => !seen.has(i.id))
					.map((i: Item) => ({
						...blank(type, day({ zone: d.prefs.zone })),
						...i,
					}));
				if (!extra.length) return advanceEmpty();
				skipped.current = 0;
				const combined = base.concat(extra);
				const unit = type === "movies" || type === "games" ? 12 : 4;
				const cut = Math.max(
					0,
					Math.ceil((combined.length - 400) / unit) * unit,
				);
				if (cut) {
					const el = Array.from(
						document.querySelectorAll<HTMLElement>("[data-record]"),
					).find((n) => n.getBoundingClientRect().bottom > 0);
					if (el?.dataset.record)
						anchor.current = {
							id: el.dataset.record || "",
							y: el.getBoundingClientRect().top,
						};
					I((n) => Math.max(0, n - cut));
					Sheet((n) => Math.max(0, n - cut / 4));
					Drop((n) => n + cut);
				}
				visit.values.set("loaded", true);
				visit.values.set(
					"recentIds",
					[...seen, ...extra.map((i: Item) => i.id)].slice(-4096),
				);
				R(combined.slice(cut));
				Next(next + 1);
			})
			.catch(() => {
				if (!control.signal.aborted) E([type]);
			})
			.finally(() => {
				if (!control.signal.aborted) {
					loading.current = false;
					B(0);
				}
			});
		return () => {
			control.abort();
			loading.current = false;
		};
	}, [
		feed,
		query,
		shop,
		shelfGenre,
		type,
		next,
		cursor,
		end,
		Drop,
		I,
		Next,
		R,
		Sheet,
		End,
		d.prefs.zone,
		visit,
		remote,
	]);
	const locals = d.items.filter(
		(i) =>
			(!type || type === i.category) &&
			[i.title, i.creator, i.tags, i.genres, i.year, i.detail]
				.join(" ")
				.toLowerCase()
				.includes(query),
	);
	// Keep a newly saved result in its catalogue slot until the next visit.
	const [initialIds] = useState(() => new Set(d.items.map((i) => i.id)));
	const resultIds = new Set(remote.map((i) => i.id));
	const savedById = new Map(d.items.map((i) => [i.id, i]));
	const normalize = (title: string) => title.toLowerCase().replace(/[’']/g, "");
	const desk =
		!saved &&
		(!type || type === "movies") &&
		normalize(query).length >= 2 &&
		page === 1
			? dvdSelection
					.filter(
						(f) =>
							normalize(f.title).includes(normalize(query)) &&
							!remote.some(
								(r) =>
									r.category === "movies" &&
									r.year === f.year &&
									normalize(r.title) === normalize(f.title),
							),
					)
					.map((f) => ({
						...blank("movies", day({ zone: d.prefs.zone })),
						...f,
					}))
			: [];
	const rows = [
		...new Map(
			[
				...locals.filter(
					(i) =>
						!movies && (saved || initialIds.has(i.id) || !resultIds.has(i.id)),
				),
				...(saved
					? []
					: [...remote, ...desk].map((r) => savedById.get(r.id) || r)),
			].map((i) => [i.id, i]),
		).values(),
	].filter(
		(i) =>
			(!status || status === i.status) &&
			(!fav || i.fav) &&
			(!from || i.added >= from) &&
			(!to || i.added <= to) &&
			(!minimum || (i.rating ?? 0) >= +minimum) &&
			(!progress || i.progress >= +progress) &&
			i.creator.toLowerCase().includes(creator.toLowerCase()) &&
			i.genres.toLowerCase().includes(genre.toLowerCase()) &&
			i.tags.toLowerCase().includes(tag.toLowerCase()),
	);
	if (sort !== "Recent" && sort !== "Popular")
		rows.sort((a, b) =>
			sort === "Title"
				? a.title.localeCompare(b.title)
				: sort === "Rating"
					? (b.rating || 0) - (a.rating || 0)
					: sort === "Progress"
						? b.progress - a.progress
						: sort === "Year"
							? b.year.localeCompare(a.year)
							: a.creator.localeCompare(b.creator),
		);
	if (query && sort === "Recent" && !saved)
		rows.sort(
			(a, b) =>
				Number(b.title.toLowerCase() === query) -
				Number(a.title.toLowerCase() === query),
		);
	const idx = Math.min(index, rows.length - 1),
		focus = rows[idx];
	const circular = spin && rows.length >= (type === "tv" ? 7 : 5);
	const [wrapped, wrap] = useState(false);
	const kinetic = !!(type === "tv" && spin && focus && d.prefs.motion);
	const { drive, controls } = useTVSpin(
		stage,
		kinetic ? key : "",
		idx,
		rows.length,
		dropped,
		(n) => {
			wrap(false);
			I(n);
		},
	);
	const shift = (n: number) => {
		if (kinetic) controls.current.stop();
		const backwards = circular && idx + n < 0;
		wrap(backwards);
		if (feed && !end && !wrapped && idx + n >= rows.length) {
			I(rows.length - 1);
			return;
		}
		I(
			circular
				? (idx + n + rows.length) % rows.length
				: Math.max(0, Math.min(rows.length - 1, idx + n)),
		);
	};
	const count = rows.length;
	const hasStage = !!(spin && focus);
	useEffect(() => {
		if (!restoreY.current || busy || !count) return;
		const y = restoreY.current;
		const frame = requestAnimationFrame(() => {
			window.scrollTo(0, y);
			restoreY.current = 0;
		});
		return () => cancelAnimationFrame(frame);
	}, [busy, count]);
	useEffect(() => {
		const node = stage.current;
		if (!node || !hasStage || kinetic) return;
		let sum = 0;
		function wheel(e: WheelEvent) {
			const delta = (e.deltaY + e.deltaX) * (e.deltaMode ? 32 : 1);
			if ((idx === 0 && delta < 0) || (idx === count - 1 && delta > 0)) return;
			e.preventDefault();
			sum += delta;
			if (Math.abs(sum) < 18 || performance.now() - scroll.current < 170)
				return;
			scroll.current = performance.now();
			wrap(false);
			I(Math.min(count - 1, Math.max(0, idx + Math.sign(sum))));
			sum = 0;
		}
		node.addEventListener("wheel", wheel, { passive: false });
		return () => node.removeEventListener("wheel", wheel);
	}, [hasStage, idx, count, I, kinetic]);
	useEffect(() => {
		if (!turn) return;
		const timer = setTimeout(() => Turn(false), 550);
		return () => clearTimeout(timer);
	}, [turn]);
	const paged = studio && !manga && ["manga", "comics"].includes(type);
	const lastSheet = Math.max(0, Math.ceil(rows.length / 4) - 1);
	const activeSheet = Math.min(sheet, lastSheet);
	const upcoming = paged
		? rows
				.slice((activeSheet + 1) * 4, (activeSheet + 1) * 4 + 2)
				.map((i) => posterPath(artwork(i)))
		: [];
	const [firstArt, secondArt] = upcoming;
	useEffect(() => {
		if (!firstArt && !secondArt) return;
		const cancel: Array<() => void> = [];
		const timer = setTimeout(() => {
			for (const url of [firstArt, secondArt])
				if (url) cancel.push(warmArt(url));
		}, 350);
		return () => {
			clearTimeout(timer);
			for (const stop of cancel) stop();
		};
	}, [firstArt, secondArt]);
	const cases = studio && type === "albums";
	const near = shop
		? idx >= count - 36
		: spin
			? !wrapped &&
				idx >=
					count -
						(kinetic ? Math.min(115, 10 + Math.max(0, drive.speed) * 1.45) : 10)
			: paged
				? activeSheet >= lastSheet - 1
				: cases
					? album >= count - 10
					: false;
	useEffect(() => {
		if (
			!feed ||
			busy ||
			errors.length ||
			end ||
			loading.current ||
			request >= next
		)
			return;
		if (remote.length && !count) return;
		if (rentalSearch && !request) return;
		if (near || !remote.length) {
			setCursor({ query, genre: shelfGenre, page: next });
			return;
		}
		if (shop || spin || paged || cases || !boundary.current) return;
		const observer = new IntersectionObserver(
			(entries) => {
				if (entries.some((e) => e.isIntersecting))
					setCursor({ query, genre: shelfGenre, page: next });
			},
			{ rootMargin: "480px" },
		);
		observer.observe(boundary.current);
		return () => observer.disconnect();
	}, [
		feed,
		shop,
		rentalSearch,
		query,
		shelfGenre,
		busy,
		errors.length,
		end,
		request,
		next,
		near,
		count,
		spin,
		paged,
		cases,
		remote.length,
	]);
	const display = paged
		? rows.slice(activeSheet * 4, activeSheet * 4 + 4)
		: rows;
	const rec = suggestions(d.items, rows);
	const ControlGroup = shop ? "section" : Fragment;
	const known = (i: Item) => savedById.has(i.id);
	const actions = (i: Item) => (
		<div className="line">
			<button type="button" className="primary" onClick={() => edit(i, true)}>
				{known(i) ? "Update progress" : "Quick Add"}
			</button>
			<button type="button" onClick={() => edit(i)}>
				{known(i) ? "Edit / log" : "Review"}
			</button>
		</div>
	);
	const catalogueView = (
		<main
			data-phase={rental ? light.phase : undefined}
			data-plates={rental ? (light.both ? "both" : light.phase) : undefined}
			style={
				rental
					? ({
							"--fade-time": light.moving
								? environments.movies.fadeMs + "ms"
								: "0ms",
						} as React.CSSProperties)
					: undefined
			}
			className={"browse " + (manga ? "mangaStore" : studio ? type : "")}
		>
			<ControlGroup>
				<div className="line spread">
					<h1>{current?.name || (global ? "Search" : "My library")}</h1>
					<button
						type="button"
						onClick={() =>
							edit({
								...blank(
									type || d.prefs.preferred || "movies",
									day({ zone: d.prefs.zone }),
								),
								title: q,
							})
						}
					>
						<Plus /> Manual entry
					</button>
				</div>
				<div className="line tools">
					<label className="search">
						<Search />
						<input
							type="search"
							aria-label="Search catalogue"
							placeholder={
								saved ? "Title, genre, creator or tag" : "Search the catalogue…"
							}
							value={q}
							onChange={(e) => {
								Q(e.target.value);
								P(1);
							}}
							onKeyDown={(e) => {
								if (e.key === "Enter" && focus) {
									const exact = rows.findIndex(
										(i) => i.title.toLowerCase() === query,
									);
									I(Math.max(0, exact));
								}
							}}
						/>
					</label>
					{!current && (
						<select
							aria-label="Category"
							value={filter}
							onChange={(e) => {
								F(e.target.value);
								P(1);
							}}
						>
							<option value="">All media</option>
							{cats.map((c) => (
								<option key={c.id} value={c.id}>
									{c.name}
								</option>
							))}
						</select>
					)}
					<select
						aria-label="View"
						value={view}
						onChange={(e) => V(e.target.value as typeof view)}
					>
						{current && <option>Studio</option>}
						<option>Grid</option>
						<option>List</option>
					</select>
					{rental && !saved && !query && (
						<select
							aria-label="Movie genre"
							value={aisle}
							onChange={(e) => setAisle(e.target.value)}
						>
							<option value="">All genres</option>
							{Object.entries(departments)
								.sort((a, b) => a[1].localeCompare(b[1]))
								.map(([id, name]) => (
									<option key={id} value={id}>
										{name}
									</option>
								))}
						</select>
					)}
					<select
						aria-label="Status"
						value={status}
						onChange={(e) => S(e.target.value)}
					>
						<option value="">All statuses</option>
						{statuses.map((s) => (
							<option key={s} value={s}>
								{s === "Active" ? current?.verb || s : s}
							</option>
						))}
					</select>
					<select
						aria-label="Sort by"
						value={sort}
						onChange={(e) => {
							if (shop) I(0);
							sortBy(e.target.value);
						}}
					>
						{[
							movies ? "Popular" : "Recent",
							"Title",
							"Rating",
							"Progress",
							"Creator",
							"Year",
						].map((s) => (
							<option key={s}>{s}</option>
						))}
					</select>
				</div>
				{(library || saved) && (
					<details>
						<summary>Filter saved titles</summary>
						<div className="line">
							<label>
								Added from
								<input
									type="date"
									value={from}
									onChange={(e) => From(e.target.value)}
								/>
							</label>
							<label>
								Added through
								<input
									type="date"
									value={to}
									onChange={(e) => To(e.target.value)}
								/>
							</label>
							<label>
								Rating at least
								<input
									type="number"
									min={1}
									step={0.5}
									max={10}
									value={minimum}
									onChange={(e) => Min(e.target.value)}
								/>
							</label>
							<label>
								Progress at least
								<input
									type="number"
									min={0}
									value={progress}
									onChange={(e) => Progress(e.target.value)}
								/>
							</label>
							<label>
								Creator
								<input
									value={creator}
									onChange={(e) => Creator(e.target.value)}
								/>
							</label>
							<label>
								Genre
								<input
									value={genre}
									onChange={(e) => {
										if (shop) I(0);
										Genre(e.target.value);
									}}
								/>
							</label>
							<label>
								Tag
								<input value={tag} onChange={(e) => Tag(e.target.value)} />
							</label>
							<button
								type="button"
								onClick={() => {
									From("");
									To("");
									Min("");
									Progress("");
									Genre("");
									Tag("");
									Creator("");
								}}
							>
								Clear filters
							</button>
						</div>
					</details>
				)}
				<div className="line sub">
					{!library && (
						<label>
							<input
								type="checkbox"
								checked={saved}
								onChange={() => {
									L(!saved);
									P(1);
									if (saved) {
										From("");
										To("");
										Min("");
										Progress("");
										Creator("");
										Genre("");
										Tag("");
									}
								}}
							/>{" "}
							My library only
						</label>
					)}
					<label>
						<input type="checkbox" checked={fav} onChange={() => A(!fav)} />{" "}
						Favourites
					</label>
					<button
						type="button"
						disabled={!rows.length}
						onClick={() => edit(rows[Math.floor(Math.random() * rows.length)])}
					>
						<Dices /> Pick one
					</button>
					<small role="status">
						{busy && !rows.length
							? "Searching…"
							: shop && !rows.length && !errors.length
								? "No matches"
								: feed
									? null
									: rows.length + " results"}
					</small>
					{movies && remote[0]?.source === "Wikidata" && (
						<small>TMDB unavailable · showing Wikidata in source order</small>
					)}
					{!query && !saved && type === "albums" && (
						<small>Includes a selection from Wikidata</small>
					)}
					{remote.some((r) => r.source === "RAWG") && (
						<a href="https://rawg.io/" target="_blank" rel="noreferrer">
							Game data and images by RAWG
						</a>
					)}{" "}
					{feed && type === "songs" && (
						<small>Song and single catalogue · ordered by source</small>
					)}
					{errors.length > 0 && (
						<small role="status">
							Unavailable · {errors.join(", ")}. Try manual entry.{" "}
							{query && !saved && (
								<button
									type="button"
									disabled={!!busy}
									onClick={() => repeatSearch((n) => n + 1)}
								>
									Retry search
								</button>
							)}
						</small>
					)}
				</div>
			</ControlGroup>
			{!shop && !rows.length && !busy && !errors.length && (
				<div className="empty">
					<h2>
						{query
							? "No matches here"
							: library
								? "Your library is empty"
								: "Find your first title"}
					</h2>
					<p>
						{library
							? "Open Search to find titles across media."
							: "Search by name or add a title by hand."}
					</p>
					{library && <a href="#search">Search catalogue →</a>}
				</div>
			)}
			{studio && type === "books" && rows.length ? (
				<BookRows visit={visit} rows={rows} edit={edit} actions={actions} />
			) : studio && type === "albums" && rows.length ? (
				<JewelCases
					moved={Album}
					dropped={dropped}
					visit={visit}
					key={query + saved}
					rows={rows}
					edit={edit}
					actions={actions}
				/>
			) : manga ? (
				<Suspense fallback={<p>Opening the bookshop…</p>}>
					<MangaShop
						key={[key, genre, sort, status, fav].join("|")}
						rows={rows}
						index={idx}
						choose={I}
						dropped={dropped}
						motion={d.prefs.motion}
						actions={actions}
						sound={() => audio(d.prefs, "manga")}
					/>
				</Suspense>
			) : games ? (
				<Suspense fallback={<p>Opening game shop…</p>}>
					<GameShop
						key={[key, genre, sort, status, fav].join("|")}
						rows={rows}
						index={idx}
						choose={I}
						dropped={dropped}
						motion={d.prefs.motion}
						actions={actions}
						sound={() => audio(d.prefs, "games")}
					/>
				</Suspense>
			) : rental ? (
				<Suspense fallback={<p>Opening Rotten Taste Video…</p>}>
					<VideoShop
						light={light}
						key={[key, genre, sort].join("|")}
						rows={rows}
						index={idx}
						choose={I}
						dropped={dropped}
						motion={d.prefs.motion}
						actions={actions}
						sound={() => audio(d.prefs, "movies")}
					/>
				</Suspense>
			) : spin && focus ? (
				<section>
					<div
						ref={stage}
						className={"stage" + (turn ? " roll" : "") + (held ? " drag" : "")}
						role="slider"
						aria-valuemin={1}
						aria-valuemax={rows.length}
						aria-valuenow={idx + 1}
						aria-valuetext={focus.title}
						tabIndex={0}
						aria-label="Use arrow keys to browse"
						onKeyDown={(e) => {
							if (kinetic) controls.current.stop();
							if (e.key === "End" || e.key === "Home") {
								e.preventDefault();
								wrap(false);
								I(e.key === "End" ? count - 1 : 0);
								return;
							}
							if (e.key === "Enter") {
								edit(focus);
								return;
							}
							if (e.key.startsWith("Arrow")) {
								e.preventDefault();
								shift(["ArrowLeft", "ArrowUp"].includes(e.key) ? -1 : 1);
							}
						}}
						onPointerDown={(e) => {
							if (!e.isPrimary) return;
							if (kinetic) controls.current.down(e.clientX);
							drag.current = { x: e.clientX, time: performance.now() };
							Held(true);
							e.currentTarget.setPointerCapture(e.pointerId);
						}}
						onPointerMove={(e) => {
							if (kinetic) {
								if (e.isPrimary) controls.current.move(e.clientX);
								return;
							}
						}}
						onPointerCancel={() => {
							if (kinetic) controls.current.stop();
							Held(false);
						}}
						onPointerUp={(e) => {
							if (!e.isPrimary) return;
							Held(false);
							if (kinetic && controls.current.up(e.clientX)) return;

							const delta = drag.current.x - e.clientX,
								velocity =
									delta / Math.max(40, performance.now() - drag.current.time);
							if (Math.abs(delta) > 24) {
								shift(
									Math.sign(delta) *
										Math.min(
											4,
											Math.max(
												1,
												Math.round(Math.abs(delta / 240 + velocity * 0.43)),
											),
										),
								);
							} else {
								const el = document
									.elementFromPoint(e.clientX, e.clientY)
									?.closest("button");
								if (el?.dataset.idx) {
									const j = +el.dataset.idx;
									if (j === idx) edit(focus);
									else I(j);
								}
							}
						}}
					>
						<Ribbon
							rows={rows}
							index={idx}
							held={held || drive.active}
							speed={drive.speed}
							offset={drive.offset}
							motion={d.prefs.motion}
							edit={edit}
						/>
					</div>
					<div className="line center">
						<button
							type="button"
							aria-label="Previous"
							disabled={!circular && !idx}
							onClick={() => shift(-1)}
						>
							<ChevronLeft />
						</button>
						<div>
							<h2>{focus.title}</h2>
							{focus.year} · <Source i={focus} />
						</div>
						<button
							type="button"
							aria-label="Next"
							disabled={!circular && idx === rows.length - 1}
							onClick={() => shift(1)}
						>
							<ChevronRight />
						</button>
					</div>
					<div className="center">{actions(focus)}</div>
				</section>
			) : (
				<>
					<div
						className={
							view === "List"
								? "rows"
								: paged && backwards
									? "grid reverse"
									: "grid"
						}
						onTouchStart={(e) => {
							swipe.current = [e.touches[0].clientX, e.touches[0].clientY];
						}}
						onTouchEnd={(e) => {
							if (!paged) return;
							const dx = e.changedTouches[0].clientX - swipe.current[0],
								dy = e.changedTouches[0].clientY - swipe.current[1];
							if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
								const n = activeSheet - Math.sign(dx);
								if (n >= 0 && n <= lastSheet) flip(n);
							}
						}}
						key={page + "-" + activeSheet}
					>
						{display.map((i) => (
							<article
								data-record={i.id}
								key={i.id}
								className={
									cats.find((c) => c.id === i.category)?.shape === "Square"
										? "square"
										: ""
								}
							>
								<button
									type="button"
									className="card"
									onKeyDown={(e) => {
										if (!e.key.startsWith("Arrow")) return;
										const step = ["ArrowLeft", "ArrowUp"].includes(e.key)
											? -1
											: 1;
										const buttons = e.currentTarget
											.closest(".grid,.rows")
											?.querySelectorAll<HTMLButtonElement>(".card");
										if (buttons) {
											e.preventDefault();
											buttons[display.indexOf(i) + step]?.focus();
										}
									}}
									onClick={() => edit(i)}
								>
									<Cover item={i} />
									<div>
										<strong>{i.title}</strong>
										<small>
											{[
												i.year,
												i.creator,
												i.category === "songs" && i.detail,
												!current && cats.find((c) => c.id === i.category)?.name,
												known(i) && i.status,
												known(i) &&
													i.progress > 0 &&
													i.progress +
														" " +
														cats.find((c) => c.id === i.category)?.unit,
												i.rating && i.rating + "/10",
											]
												.filter(Boolean)
												.join(" · ")}
										</small>
									</div>
								</button>
								<Source i={i} />
								{actions(i)}
							</article>
						))}
					</div>
					{paged && lastSheet > 0 && (
						<div className="line center">
							<button
								type="button"
								disabled={activeSheet === 0}
								onClick={() => flip(activeSheet - 1)}
							>
								← Previous spread
							</button>
							<span className="a11y-position">Spread {activeSheet + 1}</span>
							<button
								type="button"
								disabled={activeSheet === lastSheet}
								onClick={() => flip(activeSheet + 1)}
							>
								Turn page →
							</button>
						</div>
					)}
				</>
			)}
			{!shop && !saved && query && (remote.length >= 16 || page > 1) && (
				<div className="line center">
					<button
						type="button"
						disabled={page === 1}
						onClick={() => P(page - 1)}
					>
						Previous page
					</button>
					{page}
					<button
						type="button"
						disabled={!remote.length || page >= 10000}
						onClick={() => P(page + 1)}
					>
						Next page
					</button>
				</div>
			)}
			{feed && (
				<div ref={boundary} className="line center" aria-live="polite">
					{end ? (
						"End of catalogue"
					) : busy ? (
						shop ? null : (
							"Loading more…"
						)
					) : shop && !errors.length ? null : (
						<button
							type="button"
							onClick={() => {
								setCursor({ query, genre: shelfGenre, page: next });
							}}
						>
							{errors.length ? "Retry" : "Load more"}
						</button>
					)}
				</div>
			)}
			{rec.length > 0 && (
				<>
					<h2>Based on your favourites and high ratings</h2>
					{rec.slice(0, 5).map(({ item, why }) => (
						<button type="button" key={item.id} onClick={() => edit(item)}>
							{item.title} · {why.join(", ")}
						</button>
					))}
				</>
			)}
		</main>
	);
	return current?.id === "tv" ? (
		<Television motion={d.prefs.motion}>{catalogueView}</Television>
	) : catalogueView;
}
