import { Wordmark } from "./Wordmark";
import { TimeQueue } from "./timeQueue";
import { timeSync } from "./cloud";
import { ImportJob } from "./importJob";
import { ImportStatus } from "./HistoryImport";
import { allowAhead, prime, prepareShelves } from "./catalogue";
import { cloudRevision, startCloud, online, writeCloud, Cloud } from "./cloud";
import { createRoot } from "react-dom/client";
import {
	mangaPlayback,
	subscribeMangaPlayback,
	toggleMangaPlayback,
} from "./mangaSoundPrefs";
import {
	useSyncExternalStore,
	useState,
	useEffect,
	useLayoutEffect,
	useRef,
} from "react";
import {
	Search,
	Volume2,
	VolumeX,
	Settings as Cog,
	UserRound,
	Menu,
	ChevronDown,
	House,
} from "lucide-react";
import { api, builtins, empty, type Category } from "./domain";
import { journal, type Item, type Data, type Prefs } from "./schema";
import { Browse, Cover } from "./Browse";
import { Editor } from "./Editor";
import { Journal, Collections } from "./Journal";
import { Settings, Login } from "./Settings";
import { audio } from "./sound";
import { useHomeMusic } from "./useHomeMusic";
import "./theme.css";
import "./studio.css";
let previous = "",
	revision = 0;
const go = (s: string) => {
	location.hash = s;
};
function Home({
	p,
	cats,
	preview,
}: {
	p: Prefs;
	cats: Category[];
	preview?: boolean;
}) {
	const back = useRef(previous),
		el = useRef<HTMLDivElement>(null),
		[tip, T] = useState({ k: "", x: 0, y: 0 }),
		[failed, F] = useState(false);
	const lite = p.lite || failed;
	useEffect(() => {
		if (!lite && !preview && el.current)
			return prepareShelves(el.current, p.view === "Studio");
	}, [lite, preview, p.view]);
	useEffect(() => {
		if (
			lite ||
			preview ||
			!allowAhead() ||
			!["songs", "albums", "books"].includes(tip.k)
		)
			return;
		const timer = setTimeout(() => prime(tip.k, p.view === "Studio"), 240);
		return () => clearTimeout(timer);
	}, [tip.k, lite, preview, p.view]);
	useEffect(() => {
		if (lite) return;
		let active = true,
			dispose: (() => void) | undefined;
		import("./room")
			.then(({ mount }) => {
				if (active && el.current)
					dispose = mount(
						el.current,
						p,
						(k) => {
							if (!preview) {
								audio(p, k);
								previous = k;
								go(k);
							}
						},
						(k, x, y) => T({ k, x, y }),
						() => F(true),
						preview ? "" : back.current,
					);
				back.current = "";
			})
			.catch(() => F(true));
		previous = "";
		return () => {
			active = false;
			dispose?.();
		};
	}, [lite, p, preview]);
	if (lite)
		return (
			<main>
				<h1>Library</h1>
				<p>{failed ? "3D unavailable. " : ""}Choose a collection to explore.</p>
				{cats.map((c) => (
					<a
						className="category"
						key={c.id}
						onClick={() => prime(c.id, !p.lite && p.view === "Studio")}
						href={"#" + c.id}
					>
						{c.name} ↗
					</a>
				))}
			</main>
		);
	return (
		<>
			<div className="room" ref={el}>
				{!preview && <Wordmark />}
			</div>
			{!preview && (
				<div className="objectKeys">
					{builtins.map((c) => (
						<button
							type="button"
							key={c.id}
							onClick={() =>
								el.current?.dispatchEvent(
									new CustomEvent("focus-object", { detail: c.id }),
								)
							}
						>
							Open {c.name}
						</button>
					))}
				</div>
			)}{" "}
			{tip.k && (
				<span
					className="tip"
					style={{
						left: Math.min(innerWidth - 135, tip.x + 15),
						top: Math.min(innerHeight - 60, tip.y + 14),
					}}
				>
					{cats.find((c) => c.id === tip.k)?.name} ↗
				</span>
			)}
		</>
	);
}
function Credits({ items }: { items: Item[] }) {
	const [enabled, enable] = useState(false);
	const [logo, showLogo] = useState(false);
	useEffect(() => {
		const c = new AbortController();
		api("options", undefined, c.signal)
			.then((r) => {
				enable(!!r.tmdb);
				showLogo(!!r.tmdbLogo);
			})
			.catch(() => {});
		return () => c.abort();
	}, []);
	return (
		<main className="narrow">
			<h1>Credits</h1>
			<section>
				<h2>Asset Credits</h2>
				<p>
					TV shows · <a href="https://sketchfab.com/3d-models/room-office-df0f5391fa1840d8907e002fe4cf6b57">Room Office</a> by Louis Meier / Hybrid Reality Research
					{" "}(<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>).
					Adapted with scan repairs, a television, and day and night lighting.
				</p>
				<p>
					Movies ·{" "}
					<a href="https://sketchfab.com/3d-models/female-smokeing-b7459637a7384685b925c44604f73629">
						Female smokeing
					</a>{" "}
					by <a href="https://sketchfab.com/Guenter_chao">Guenter Chao</a>.
					Licensed under{" "}
					<a href="https://creativecommons.org/licenses/by/4.0/">
						Creative Commons Attribution 4.0 International (CC BY 4.0)
					</a>
					.
				</p>
				<p>
					Optimized and adapted for the Rotten Taste website, including
					environmental integration and animation effects.
				</p>
			</section>
			<p>
				Room models, materials and artwork are credited in the{" "}
				<a href="/credits.txt">asset register</a>.
			</p>
			<p>
				Catalogue records link back to TVmaze, Open Library, Wikidata or
				MusicBrainz. Game data and images from{" "}
				<a href="https://rawg.io/">RAWG</a>. Music images are linked from the
				Cover Art Archive where available.
			</p>
			{(enabled || items.some((i) => i.source === "TMDB")) && (
				<section>
					<h2>Movie and television metadata</h2>
					<a href="https://www.themoviedb.org">
						{logo ? <img src="/tmdb.svg" width="110" alt="TMDB" /> : "TMDB"}
					</a>
					<p>
						This product uses TMDB and the TMDB APIs but is not endorsed,
						certified, or otherwise approved by TMDB.
					</p>
				</section>
			)}
		</main>
	);
}
function Shared({ route }: { route: string }) {
	const [data, D] = useState<{
		title: string;
		description: string;
		items: Item[];
	}>();
	useEffect(() => {
		const [, user, list] = route.split("/");
		api(
			"share?user=" +
				encodeURIComponent(user) +
				"&list=" +
				encodeURIComponent(list || ""),
		)
			.then(D)
			.catch(() =>
				D({ title: "Private or missing", description: "", items: [] }),
			);
	}, [route]);
	return (
		<main>
			<h1>{data?.title}</h1>
			<p>{data?.description}</p>
			<div className="grid">
				{data?.items.map((i) => (
					<article key={i.title + i.year + i.cover}>
						<Cover item={i} />
						{i.title} · {i.year}
					</article>
				))}
			</div>
		</main>
	);
}
let lifetime: TimeQueue;
let importBusy = () => false;
function refreshTime(d: Data, id: string) {
	const v = id
		? String(revision)
		: localStorage.getItem("tt-guest-version") || "initial";
	void lifetime
		.update(d, v)
		.catch(() => console.warn("Background statistics update interrupted."));
}
type Session = { google: boolean; email: string; id: string; data: Data };
function App({ session }: { session: Session }) {
	const [d, D] = useState(session.data),
		[route, R] = useState(location.hash.slice(1).replace(/^room$/, "")),
		[keepMovies, retainMovies] = useState(false),
		[menu, M] = useState(false),
		[modal, open] = useState<{ i: Item; quick: boolean }>(),
		[preview, P] = useState<Prefs>(),
		[toast, U] = useState<{ msg: string; undo?: Data }>(),
		[resume, setResume] = useState(sessionStorage.getItem("last" + session.id));
	useHomeMusic(route === "");
	const [newer, newVersion] = useState(false);
	const channel = useRef<BroadcastChannel | null>(null);
	useEffect(() => {
		if (!online()) return;
		if ("BroadcastChannel" in window) {
			const bus = new BroadcastChannel("journal-revision-" + session.id);
			channel.current = bus;
			bus.onmessage = (event) => {
				if (Number.isSafeInteger(event.data) && event.data > revision)
					newVersion(true);
			};
		}
		let cancelled = false,
			checking = false;
		const refresh = async () => {
			if (document.hidden || checking || cancelled) return;
			checking = true;
			try {
				const latest = await cloudRevision();
				if (!cancelled && latest > revision) newVersion(true);
			} catch {
				/* Keep the current journal available while offline. */
			} finally {
				checking = false;
			}
		};
		window.addEventListener("focus", refresh);
		document.addEventListener("visibilitychange", refresh);
		return () => {
			cancelled = true;
			channel.current?.close();
			channel.current = null;
			window.removeEventListener("focus", refresh);
			document.removeEventListener("visibilitychange", refresh);
		};
	}, [session.id]);
	const mangaPlaying = useSyncExternalStore(
		subscribeMangaPlayback,
		mangaPlayback,
	);
	const soundOn = mangaPlaying ?? d.prefs.sound;
	const movieScroll = useRef<number | null>(null);
	useLayoutEffect(() => {
		if (route === "settings") return;
		if (route === "movies" && movieScroll.current !== null)
			window.scrollTo(0, movieScroll.current);
		movieScroll.current = null;
	}, [route]);
	const lock = useRef(false),
		timer = useRef(0);
	const cats = [...builtins, ...d.custom],
		p = d.prefs;
	useEffect(() => {
		const change = () => {
			const k = location.hash.slice(1).replace(/^room$/, "");
			const openingSettings = k === "settings" && route === "movies";
			if (openingSettings) movieScroll.current = window.scrollY;
			retainMovies(openingSettings);
			R(k);
			M(false);
			open(undefined);
			P(undefined);
			if (
				k &&
				!["login", "settings", "credits", "cloud"].includes(k) &&
				!k.startsWith("share")
			) {
				sessionStorage.setItem("last" + session.id, k);
				setResume(k);
			}
			window.scrollTo(0, 0);
			requestAnimationFrame(() => {
				const h = document.querySelector<HTMLElement>("main h1:not([inert] *)");
				if (h) {
					h.tabIndex = -1;
					h.focus({ preventScroll: true });
				}
			});
		};
		const esc = (e: KeyboardEvent) => {
			if (e.key === "Escape") {
				M(false);
				P(undefined);
			}
		};
		const pointer = (e: PointerEvent) => {
			if (!(e.target as HTMLElement).closest(".navmenu")) M(false);
			if (p.sound) audio(p);
		};
		document.addEventListener("pointerdown", pointer);
		window.addEventListener("hashchange", change);
		window.addEventListener("keydown", esc);
		return () => {
			document.removeEventListener("pointerdown", pointer);
			window.removeEventListener("hashchange", change);
			window.removeEventListener("keydown", esc);
		};
	}, [session.id, p, route]);
	const initialGuest = useRef<string | null>(null);
	const [job] = useState(
		() =>
			new ImportJob(
				session.id ? (online() ? "cloud:" : "local:") + session.id : "guest",
				{ data: d, revision: String(revision), save },
			),
	);
	useLayoutEffect(() => {
		if (!session.id && initialGuest.current === null)
			initialGuest.current = localStorage.getItem("guest-v1") ?? "";
		job.host = {
			data: d,
			revision: session.id
				? String(revision)
				: localStorage.getItem("tt-guest-version") || "initial",
			waiting: () => !!modal || lock.current,
			save: async (next) => {
				if (modal || newer)
					throw Error(
						"Close the editor or reload the updated library, then retry.",
					);
				if (
					!session.id &&
					initialGuest.current !== (localStorage.getItem("guest-v1") ?? "")
				)
					throw Error(
						"Guest journal changed in another tab. Reload before continuing.",
					);
				return save(next, true, true);
			},
		};
	});
	useEffect(() => {
		importBusy = () => job.snapshot().busy;
		return job.attach();
	}, [job]);
	async function save(next: Data, undo = true, importing = false) {
		if (lock.current) {
			alert("Saving the previous change. Try again in a moment.");
			return;
		}
		lock.current = true;
		try {
			const data = journal.parse(next);
			if (session.id) {
				const result = online()
					? await writeCloud(data, revision)
					: await api("save", { data, revision });
				revision = result.revision;
				newVersion(false);
				channel.current?.postMessage(revision);
			} else {
				const text = JSON.stringify(data);
				localStorage.setItem("guest-v1", text);
				initialGuest.current = text;
				try {
					localStorage.setItem("tt-guest-version", crypto.randomUUID());
				} catch {}
			}
			refreshTime(data, session.id);
			D(data);
			if (importing) {
				clearTimeout(timer.current);
				U(undefined);
				return true;
			}
			open(undefined);
			U({ msg: undo ? "Saved" : "Undone", undo: undo ? d : undefined });
			clearTimeout(timer.current);
			timer.current = window.setTimeout(() => U(undefined), 6500);
			if (p !== next.prefs) audio(data.prefs);
			return true;
		} catch (e) {
			if (importing) throw e;
			alert("Could not save. " + String(e).slice(0, 320));
		} finally {
			lock.current = false;
		}
	}
	function edit(i: Item, quick = false) {
		open({ i, quick });
	}
	const props = {
		d,
		route,
		cats,
		save,
		edit,
		user: online() ? "" : session.id,
	};
	return (
		<div className={p.motion ? "" : "still"}>
			<header>
				<a href="#room" aria-current={!route ? "page" : undefined}>
					<House aria-hidden="true" /> Room
				</a>
				<div className="navmenu">
					<button
						type="button"
						aria-label="Library"
						aria-expanded={menu}
						onClick={() => M(!menu)}
					>
						<Menu className="phone" />
						<span>Library</span>
						<ChevronDown />
					</button>
					{menu && (
						<nav>
							<a href="#library">My library</a>
							{cats.map((c) => (
								<a
									key={c.id}
									onClick={() => prime(c.id, !p.lite && p.view === "Studio")}
									href={"#" + c.id}
								>
									{c.name}
								</a>
							))}
							<hr />
							<a href="#diary">Diary & calendar</a>
							<a href="#collections">Collections</a>
							<a href="#stats">Statistics</a>
							<a href="#recap">Year in review</a>
							<a href="#settings">Settings</a>
						</nav>
					)}
				</div>
				<a className="wide" href="#diary">
					Diary
				</a>
				<a className="wide" href="#collections">
					Collections
				</a>
				<a className="wide" href="#stats">
					Stats
				</a>
				<a className="find" aria-label="Search" href="#search">
					<Search />
					<span>Search</span>
				</a>
				<button
					type="button"
					aria-label={
						mangaPlaying === null
							? p.sound
								? "Mute"
								: "Enable sound"
							: soundOn
								? "Mute Manga ambience"
								: "Enable Manga ambience"
					}
					data-manga-sound={mangaPlaying === null ? undefined : ""}
					aria-pressed={soundOn}
					onClick={() => {
						if (mangaPlaying !== null) return toggleMangaPlayback();
						const prefs = { ...p, sound: !p.sound };
						audio(prefs);
						save({ ...d, prefs });
					}}
				>
					{soundOn ? <Volume2 /> : <VolumeX />}
				</button>
				<a href="#settings" aria-label="Settings">
					<Cog />
				</a>
				<a href="#profile" aria-label="Profile">
					<UserRound />
					<span>{session.email && p.name !== "My journal" ? p.name : "My Journal"}</span>
				</a>
			</header>
			<ImportStatus job={job} settings={route === "settings"} />
			{(route === "movies" || keepMovies) && (
				<div className="moviesVisit" inert={keepMovies}>
					<Browse {...props} cat="movies" />
				</div>
			)}
			{route === "movies" ? null : !route ? (
				<>
					<Home p={p} cats={cats} />
					{resume && (
						<a className="resume" href={"#" + resume}>
							Resume{" "}
							{cats.find((c) => c.id === resume)?.name || resume.split("/")[0]}{" "}
							↗
						</a>
					)}
				</>
			) : route === "credits" ? (
				<Credits items={d.items} />
			) : route === "cloud" ? (
				<Cloud />
			) : route === "login" ? (
				import.meta.env.VITE_HOSTED ? (
					<Cloud />
				) : (
					<Login />
				)
			) : route === "settings" ? (
				<Settings
					job={job}
					fromMovies={keepMovies}
					google={session.google}
					d={d}
					save={save}
					email={session.email}
					previewRoom={P}
				/>
			) : route.startsWith("collections") ? (
				<Collections {...props} />
			) : route.startsWith("share/") ? (
				<Shared route={route} />
			) : ["diary", "recap", "profile", "stats"].includes(route) ? (
				<Journal key={route} {...props} />
			) : (
				<Browse key={route} {...props} cat={route} />
			)}
			{route && (
				<footer>
					{online() ? "Cloud journal" : "Local journal"} ·{" "}
					{session.email ? "Private account" : "Guest data in this browser"} ·{" "}
					<a href="#login" hidden={!!session.email}>
						Sign in
					</a>{" "}
					<a href="https://www.tvmaze.com/api#licensing">
						TVmaze data · CC BY-SA
					</a>{" "}
					· <a href="#credits">Credits</a>
					{d.items.some((item) => item.source === "RAWG") && (
						<>
							{" "}
							·{" "}
							<a href="https://rawg.io/" rel="noreferrer" target="_blank">
								Game data and images by RAWG
							</a>
						</>
					)}
				</footer>
			)}
			{preview && (
				<div className="preview">
					<Home p={preview} cats={cats} preview />
					<button
						type="button"
						className="primary"
						onClick={() => P(undefined)}
					>
						Back to settings
					</button>
				</div>
			)}
			{modal && (
				<Editor
					item={modal.i}
					quick={modal.quick}
					cats={cats}
					d={d}
					save={save}
					close={() => open(undefined)}
				/>
			)}
			{newer && !toast && (
				<div className="toast" role="status">
					A newer journal is available.{" "}
					<button
						type="button"
						onClick={() => {
							if (
								confirm(
									"Reload the cloud journal? Unsaved edits in this tab will be lost.",
								)
							)
								location.reload();
						}}
					>
						Reload
					</button>
				</div>
			)}
			{toast && (
				<div className="toast" role="status">
					{toast.msg}{" "}
					{toast.undo && (
						<button
							type="button"
							onClick={() => toast.undo && save(toast.undo, false)}
						>
							Undo
						</button>
					)}
				</div>
			)}
		</div>
	);
}
const container = document.getElementById("root");
if (!container) throw Error("Missing application root");
const root = createRoot(container);
startCloud()
	.then((user) => user || api("me"))
	.then((user) => {
		revision = user?.revision || 0;
		const guest = user ? null : localStorage.getItem("guest-v1");
		const id = user?.id || "";
		const data = user?.data
			? journal.parse(user.data)
			: guest
				? journal.parse(JSON.parse(guest))
				: empty();
		lifetime = new TimeQueue(
			id ? (online() ? "cloud:" : "local:") + id : "guest",
			{ busy: () => importBusy(), remote: online() ? timeSync() : undefined },
		);
		refreshTime(data, id);
		root.render(
			<App
				session={{ google: !!user?.google, email: user?.email || "", id, data }}
			/>,
		);
	})
	.catch(() =>
		root.render(
			<main>
				Journal could not be loaded. Check your connection and reload. Stored
				data has not been changed.{" "}
				<button
					type="button"
					onClick={() => {
						sessionStorage.setItem("localOnly", "1");
						location.replace(location.origin + "/");
						location.reload();
					}}
				>
					Use local data in this tab
				</button>
			</main>,
		),
	);
