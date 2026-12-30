import { tvGuide, freshGuide } from "./tvGuide.ts";
import type { Data, Item } from "./schema";
import { api } from "./domain.ts";
import { norm } from "./exports.ts";
import type { Candidate } from "./history.ts";

// MAL separates seasons. Only use a TVmaze series if its episode count agrees.
async function alternate(i: Item, signal: AbortSignal): Promise<Meta> {
	const film = /movie|film/i.test(i.history?.format || "");
	if (
		(film && !i.year) ||
		(!film && (!i.total || !/^(tv|ona)$/i.test(i.history?.format || "")))
	)
		return {};
	const names = [i.title, ...(i.history?.aliases || [])].map(norm);
	const hits: Candidate[] = await api(
		(film ? "history?q=" : "search?cat=anime&q=") +
			encodeURIComponent(i.title.slice(0, 100)),
		undefined,
		signal,
	);
	if (!Array.isArray(hits)) return {};
	const matches = hits.filter(
		(c) =>
			c.category === (film ? "movies" : "anime") &&
			(!i.year || i.year === c.year) &&
			[c.title, ...(c.aliases || [])].some((n) => names.includes(norm(n))),
	);
	if (matches.length !== 1) return {};
	const match = matches[0];
	await new Promise((r) => setTimeout(r, 750));
	if (film)
		return api("history?id=" + encodeURIComponent(match.id), undefined, signal);
	if (!/^tvmaze:\d+$/.test(match.id)) return {};
	const series = await api("history?id=" + match.id, undefined, signal);
	return series.episodes?.filter(
		(e: { number: number | null; special?: boolean }) => e.number && !e.special,
	).length === i.total
		? series
		: {};
}
import {
	regularEpisodes,
	Ledger,
	aggregate,
	categories,
	emptyTotals,
	type Meta,
	type Totals,
} from "./lifetime.ts";
import {
	timeStore,
	type StorageAdapter,
	type Cached,
	type Retry,
	type Checkpoint,
} from "./timeStore.ts";
import { day } from "./domain.ts";
export function keyFor(i: Item) {
	if (!Object.hasOwn(categories, i.category)) return;
	const h = i.history;
	if (
		i.status !== "Completed" &&
		!i.progress &&
		!h?.repeats &&
		!h?.volumes &&
		!h?.pagesRead &&
		!h?.repeatProgress &&
		!i.events.some((e) => e.minutes || e.quantity)
	)
		return;
	if (i.category === "movies" && !i.runtime && /^tmdb:movie:\d+$/.test(i.id))
		return i.id;
	if (["tv", "anime"].includes(i.category) && /^tvmaze:\d+$/.test(i.id))
		return i.id;
	if (i.category === "anime" && i.runtime && i.total && i.id.startsWith("mal:"))
		return;
	if (/^mal:(anime|manga):\d+$/.test(i.id)) return i.id;
	if (
		["manga", "books"].includes(i.category) &&
		!h?.pages &&
		!(i.category === "books" && i.total)
	) {
		const edition = i.edition || i.cover.match(/\/olid\/(OL\d+M)-/)?.[1];
		if (edition && /^OL\d+M$/.test(edition)) return edition;
		if (!edition && /^ol:OL\d+W$/.test(i.id)) return i.id.slice(3);
	}
}
export async function resolveMeta(
	key: string,
	i: Item,
	signal: AbortSignal,
): Promise<Meta> {
	if (i.category === "tv" && key.startsWith("tvmaze:")) return tvGuide(key);
	const r = await fetch("/api/history?id=" + key, { signal });
	if (!r.ok)
		throw Object.assign(Error("Metadata unavailable"), {
			delay:
				r.status === 429
					? Math.max(
							60000,
							Number(r.headers.get("retry-after") || 0) * 1000 || 0,
						)
					: 0,
		});
	let data = await r.json();
	if (data.source === "Kitsu" && i.total && i.total !== data.total)
		delete data.runtime;
	if (key.startsWith("mal:anime:") && !data.runtime)
		data = { ...data, ...(await alternate(i, signal)) };
	return {
		...data,
		source:
			data.source ||
			(key.startsWith("tmdb")
				? "TMDB"
				: key.startsWith("mal")
					? "MAL"
					: "Open Library"),
	};
}
type Snapshot = { value: Totals; pending: number };
const journals = new WeakMap<Data, TimeQueue>();
const inactive = () => () => {};
export function timeSource(d: Data) {
	const service = journals.get(d);
	if (service) return service;
	const value = { value: aggregate(d.items, d.prefs, new Map()), pending: 0 };
	return { subscribe: inactive, snapshot: () => value };
}
const dayMs = 86400000;
type QueueOptions = {
	storage?: StorageAdapter;
	lookup?: typeof resolveMeta;
	spacing?: number;
	busy?: () => boolean;
	remote?: {
		read: () => Promise<Checkpoint | undefined>;
		write: (s: Checkpoint) => Promise<void>;
	};
};
export class TimeQueue {
	private storage: StorageAdapter;
	private listeners = new Set<() => void>();
	private ledger = new Ledger();
	private cache = new Map<string, Cached>();
	private loaded = new Set<string>();
	private retry = new Map<string, Retry>();
	private limits = new Map<string, string>();
	private counts = new Map<string, number>();
	private meta = new Map<string, Meta>();
	private items = new Map<string, Item>();
	private keys = new Map<string, Set<string>>();
	private queue = new Set<string>();
	private running = new Set<string>();
	private timer?: ReturnType<typeof setTimeout>;
	private syncTimer?: ReturnType<typeof setTimeout>;
	private syncDue = 0;
	private abort = new AbortController();
	private next = 0;
	private throttle = new Map<string, number>();
	private state: Snapshot = { value: emptyTotals(), pending: 0 };
	private checkpoint?: Checkpoint;
	private current!: Data;
	private revision = "";
	private generation = 0;
	private restoring = false;
	private options: QueueOptions;
	constructor(owner: string, options: QueueOptions = {}) {
		this.options = options;
		this.storage = options.storage || timeStore(owner);
		this.checkpoint = this.storage.load();
		this.limits = new Map(Object.entries(this.checkpoint?.limits || {}));
		this.counts = new Map(Object.entries(this.checkpoint?.counts || {}));
		this.retry = new Map(Object.entries(this.checkpoint?.retry || {}));
		for (const r of this.retry.values())
			if (r.limited) this.next = Math.max(this.next, r.due);
		if (typeof window !== "undefined")
			window.addEventListener("online", this.wake);
	}
	snapshot = () => this.state;
	subscribe = (fn: () => void) => {
		this.listeners.add(fn);
		return () => {
			this.listeners.delete(fn);
		};
	};
	get calculations() {
		return this.ledger.calculations;
	}
	private wake = () => {
		if (this.options.remote && this.current) this.publish();
		for (const k of this.queue)
			if (!this.retry.get(k)?.limited) this.retry.delete(k);
		this.pump();
	};
	close() {
		this.abort.abort();
		clearTimeout(this.timer);
		clearTimeout(this.syncTimer);
		if (typeof window !== "undefined")
			window.removeEventListener("online", this.wake);
	}
	private include(i: Item) {
		const data = this.cache.get(keyFor(i) || "")?.data;
		if (data) {
			const cutoff = this.limits.get(i.id);
			if (
				cutoff &&
				!i.total &&
				!i.history?.unknownEpisodes &&
				(!this.counts.has(i.id) ||
					(i.category === "tv" &&
						data.guideVersion === 2 &&
						!data.partial &&
						!!i.history?.completedOn &&
						!i.progress))
			) {
				const n =
					regularEpisodes(i, { ...data, cutoff }).length ||
					(!data.episodes?.length ? data.total : 0);
				if (n)
					this.counts.set(
						i.id,
						i.source === "MyAnimeList" && i.progress ? i.progress : n,
					);
			}
			this.meta.set(i.id, { ...data, cutoff, limit: this.counts.get(i.id) });
		} else this.meta.delete(i.id);
	}
	private publish() {
		if (this.restoring) return;
		const value = this.ledger.flush(this.current.prefs, this.meta);
		this.state = { value, pending: this.queue.size };
		const cp = {
			totals: value,
			limits: Object.fromEntries(this.limits),
			counts: Object.fromEntries(this.counts),
			retry: Object.fromEntries(this.retry),
			revision: this.revision,
		};
		this.storage.save(cp);
		if (this.options.remote && this.revision !== "0") {
			clearTimeout(this.syncTimer);
			if (!this.syncDue) this.syncDue = Date.now() + 30000;
			this.syncTimer = setTimeout(
				() => {
					this.syncDue = 0;
					const metadata: Record<string, Cached> = {};
					let size = 0;
					for (const k of this.keys.keys()) {
						const value = this.cache.get(k);
						if (!value) continue;
						const bytes = new TextEncoder().encode(
							JSON.stringify(value),
						).length;
						if (size + bytes > 800000) continue;
						metadata[k] = value;
						size += bytes;
					}
					void this.options.remote?.write({ ...cp, metadata }).catch(() => {});
				},
				this.queue.size ? Math.max(0, this.syncDue - Date.now()) : 2000,
			);
		}
		for (const fn of this.listeners) fn();
	}
	async update(d: Data, revision: string) {
		const first = !this.current;
		const generation = ++this.generation;
		journals.set(d, this);
		this.current = d;
		this.revision = revision;
		this.restoring = true;
		const changed = new Set<string>();
		const next = new Map<string, Item>();
		const today = day(d.prefs);
		this.keys.clear();
		for (const i of d.items) {
			if (!Object.hasOwn(categories, i.category)) continue;
			next.set(i.id, i);
			if (i.status === "Completed" && ["anime", "tv"].includes(i.category)) {
				if (
					!this.limits.has(i.id) ||
					(i.history?.completedOn &&
						i.history.completedOn !== this.limits.get(i.id))
				) {
					this.limits.set(i.id, i.history?.completedOn || today);
					this.counts.delete(i.id);
				}
			} else {
				this.limits.delete(i.id);
				this.counts.delete(i.id);
			}
			const k = keyFor(i);
			if (k) {
				const ids = this.keys.get(k) || new Set();
				ids.add(i.id);
				this.keys.set(k, ids);
			}
			this.include(i);
			if (this.ledger.put(i, d.prefs, this.meta.get(i.id)) && k) changed.add(k);
		}
		for (const id of this.items.keys())
			if (!next.has(id)) {
				this.ledger.remove(id);
				this.meta.delete(id);
				this.limits.delete(id);
				this.counts.delete(id);
			}
		this.items = next;
		for (const key of this.retry.keys())
			if (!this.keys.has(key)) this.retry.delete(key);
		if (
			first &&
			revision !== "initial" &&
			this.checkpoint?.revision === revision
		)
			this.state = { value: this.checkpoint.totals, pending: this.keys.size };
		else
			this.state = {
				value: this.ledger.flush(d.prefs, this.meta),
				pending: this.keys.size,
			};
		const remotePromise = first
			? this.options.remote?.read().catch(() => undefined)
			: undefined;
		const keys = [...this.keys.keys()].filter((k) => !this.loaded.has(k));
		if (keys.length) {
			const cache = await this.storage
				.read(keys)
				.catch(() => new Map<string, Cached>());
			if (generation !== this.generation || this.abort.signal.aborted) return;
			for (const k of keys) this.loaded.add(k);
			for (const [k, entry] of cache)
				if (!this.cache.has(k)) {
					this.cache.set(k, entry);
					this.refresh(k);
				}
		}
		if (remotePromise) {
			const remote = await Promise.race([
				remotePromise,
				new Promise<undefined>((r) => setTimeout(r, 3500)),
			]);
			if (generation !== this.generation || this.abort.signal.aborted) return;
			if (remote) {
				for (const [id, date] of Object.entries(remote.limits || {})) {
					if (
						this.limits.has(id) &&
						date <= this.limits.get(id)! &&
						!this.items.get(id)?.history?.completedOn
					) {
						if (remote.counts?.[id]) this.counts.set(id, remote.counts[id]);
						else if (date < this.limits.get(id)!) this.counts.delete(id);
						this.limits.set(id, date);
						const i = this.items.get(id);
						if (i) {
							this.include(i);
							this.ledger.put(i, d.prefs, this.meta.get(id), true);
						}
					}
				}
				// Account-scoped snapshots never write into the public catalogue store.
				for (const [k, value] of Object.entries(remote.metadata || {})) {
					if (
						this.keys.has(k) &&
						value?.data &&
						value.at > (this.cache.get(k)?.at || 0)
					) {
						this.cache.set(k, value);
						this.refresh(k);
					}
				}
			}
		}
		const ordered = new Set([...changed, ...this.keys.keys()]);
		this.queue = new Set(
			[...ordered].filter((k) => {
				const hit = this.cache.get(k);
				return (
					!hit ||
					(k.startsWith("tvmaze:") &&
						this.items.get([...this.keys.get(k)!][0])?.category === "tv" &&
						!freshGuide(hit)) ||
					Date.now() - hit.at > (hit.data.partial ? dayMs : 7 * dayMs)
				);
			}),
		);
		this.restoring = false;
		this.publish();
		this.pump();
	}
	private refresh(key: string) {
		for (const id of this.keys.get(key) || []) {
			const i = this.items.get(id)!;
			this.include(i);
			this.ledger.put(i, this.current.prefs, this.meta.get(id), true);
		}
	}
	private pump = () => {
		clearTimeout(this.timer);
		if (
			this.restoring ||
			this.abort.signal.aborted ||
			this.running.size >= 3 ||
			!this.queue.size ||
			globalThis.navigator?.onLine === false
		)
			return;
		const now = Date.now();
		let due = Infinity;
		for (const key of this.queue) {
			if (this.running.has(key)) continue;
			const source = key.split(":")[0].replace(/^OL\d+[MW]$/, "OL");
			const ready = Math.max(
				this.next,
				this.retry.get(key)?.due || 0,
				this.throttle.get(source) || 0,
			);
			if (ready > now) {
				due = Math.min(due, ready);
				continue;
			}
			this.running.add(key);
			const gap = this.options.spacing ?? (this.options.busy?.() ? 6500 : 760);
			this.next = now + gap;
			this.throttle.set(
				source,
				now +
					(this.options.spacing ??
						(source === "mal" ? 2400 : source === "OL" ? 1100 : 760)),
			);
			void this.run(key);
			this.timer = setTimeout(this.pump, gap);
			return;
		}
		if (Number.isFinite(due))
			this.timer = setTimeout(this.pump, Math.min(60000, due - now));
	};
	private async run(key: string) {
		const signal = this.abort.signal;
		try {
			const i = this.items.get([...this.keys.get(key)!][0])!;
			const data = await (this.options.lookup || resolveMeta)(
				key,
				i,
				AbortSignal.any([signal, AbortSignal.timeout(30000)]),
			);
			if (signal.aborted) return;
			const useful =
				data.episodes?.length ||
				data.runtime ||
				data.pages ||
				data.total ||
				data.volumeTotal;
			if (
				(!useful || data.partial) &&
				this.cache.get(key) &&
				!this.cache.get(key)?.data.partial
			)
				throw Error("Keep previous metadata");
			const entry = {
				data: useful ? data : { ...data, partial: true },
				at: Date.now(),
			};
			this.cache.set(key, entry);
			this.refresh(key);
			if (data.partial && i.category === "tv") {
				this.retry.set(key, { attempt: 1, due: Date.now() + 900000 });
			} else {
				this.queue.delete(key);
				this.retry.delete(key);
			}
			await this.storage.write(key, entry).catch(() => {});
		} catch (error) {
			if (!signal.aborted && this.keys.has(key)) {
				const attempt = (this.retry.get(key)?.attempt || 0) + 1;
				const throttle = (error as { delay?: number })?.delay || 0;
				if (throttle) this.next = Math.max(this.next, Date.now() + throttle);
				const delay = Math.max(
					throttle,
					Math.min(dayMs, 5000 * 2 ** Math.min(attempt - 1, 15)),
				);
				this.retry.set(key, {
					attempt,
					due: Date.now() + delay,
					limited: throttle > 0,
				});
			}
		} finally {
			this.running.delete(key);
			if (!signal.aborted) {
				this.publish();
				this.pump();
			}
		}
	}
}
