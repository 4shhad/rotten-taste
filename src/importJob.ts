import { api, day } from "./domain.ts";
import type { Input } from "./exports.ts";
import {
	analyse,
	indexLibrary,
	localMatch,
	query,
	type Row,
} from "./history.ts";
import { mergeBatch, report, read } from "./historyPackage.ts";
import { checkpointStore, type Pending, type Store } from "./importStore.ts";
import type { Data } from "./schema.ts";

type Host = {
	data: Data;
	revision: string;
	waiting?: () => boolean;
	save: (d: Data) => Promise<boolean | undefined>;
};
type Snapshot = {
	processed?: number;
	warnings?: string[];
	report?: Record<string, number[]>;
	pending?: Pending;
	busy: boolean;
	message: string;
	progress: string;
	committing: boolean;
	blocked: boolean;
};
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const fmt = (n: number) => n.toLocaleString("en-US");
export class ImportJob {
	host: Host;
	private state: Snapshot = {
		busy: false,
		message: "",
		progress: "",
		committing: false,
		blocked: false,
	};
	private listeners = new Set<() => void>();
	private store: Store;
	private owner: string;
	private task?: AbortController;
	private release?: () => void;
	private writes = Promise.resolve();
	private auto = false;
	private initial = false;

	constructor(owner: string, host: Host, store = checkpointStore(owner)) {
		this.owner = owner;
		this.host = host;
		this.store = store;
	}
	subscribe = (fn: () => void) => {
		this.listeners.add(fn);
		return () => {
			this.listeners.delete(fn);
		};
	};
	snapshot = () => this.state;
	private show(patch: Partial<Snapshot>) {
		this.state = { ...this.state, ...patch };
		for (const fn of this.listeners) fn();
	}
	private async acquire() {
		if (this.release) return true;
		if (!navigator.locks)
			throw Error(
				"Open this site over HTTPS in a browser supporting Web Locks.",
			);
		return new Promise<boolean>((ok, fail) => {
			navigator.locks
				.request(
					"tt-history:" + this.owner,
					{ ifAvailable: true },
					async (lock) => {
						if (!lock) {
							ok(false);
							return;
						}
						await new Promise<void>((release) => {
							this.release = release;
							ok(true);
						});
					},
				)
				.catch(fail);
		});
	}
	private unlock() {
		this.release?.();
		this.release = undefined;
	}
	private persist(p: Pending, changes?: number[]) {
		const write = this.writes.then(() => this.store.write(p, changes));
		this.writes = write.catch(() => {});
		return write;
	}
	private error(e: unknown) {
		this.show({
			busy: false,
			committing: false,
			progress: "",
			message: String(e).slice(0, 260),
		});
	}
	private reconnect = () => {
		if (this.auto && !this.state.busy) void this.resume();
	};
	attach() {
		window.addEventListener("online", this.reconnect);
		if (!this.initial) {
			this.initial = true;
			void this.start();
		}
		return () => {
			window.removeEventListener("online", this.reconnect);
			this.task?.abort("detach");
			if (!this.state.busy) this.unlock();
		};
	}
	async start(files?: Input[]) {
		if (this.state.busy || this.state.pending) return;
		this.show({
			busy: true,
			message: "",
			blocked: false,
			processed: 0,
			warnings: [],
			report: undefined,
			progress: files ? "Reading export…" : "",
		});
		const task = new AbortController();
		this.task = task;
		try {
			if (!(await this.acquire())) {
				this.show({
					blocked: true,
					message:
						"An import is open in another tab. Close it before resuming here.",
					busy: false,
					progress: "",
				});
				return;
			}
			const old = await this.store.load();
			if (task.signal.aborted) {
				this.unlock();
				return;
			}
			if (old) {
				this.show({
					pending: old,
					busy: false,
					progress: "",
					processed: old.rows.filter((r) => r.outcome).length,
				});
				if (!old.automatic)
					return this.show({
						message:
							"This draft predates automatic imports. Cancel it and upload again to start.",
					});
				if (old.phase === "paused")
					return this.show({ message: "Import paused." });
				return await this.resume();
			}
			if (!files) {
				this.show({ busy: false });
				this.unlock();
				return;
			}
			const parsed = await read(files, day(this.host.data.prefs), task.signal);
			task.signal.throwIfAborted();
			const rows = parsed.rows.map((source) => ({
				source,
				options: [],
				selected: false,
				error: "Pending",
			}));
			const p: Pending = {
				...parsed,
				automatic: true,
				rows,
				phase: "matching",
				revision: this.host.revision,
				platform: [...new Set(rows.map((r) => r.source.source))].join(" + "),
			};

			await this.persist(p);
			this.show({ pending: p, busy: false, progress: "" });
			if (task.signal.aborted) {
				this.unlock();
				return;
			}
			await this.resume();
		} catch (e) {
			this.error(task.signal.aborted ? "Import cancelled." : e);
			if (!this.state.pending) this.unlock();
		}
	}
	async resume() {
		const p = this.state.pending;
		if (!p?.automatic || this.state.busy) return;
		this.task = new AbortController();
		const signal = this.task.signal;
		this.auto = false;
		p.phase = "matching";
		let done = p.rows.filter((r) => r.outcome).length;
		const show = () =>
			this.show({
				busy: true,
				message: "",
				processed: done,
				progress:
					"Importing " +
					p.platform +
					" · " +
					fmt(done) +
					"/" +
					fmt(p.rows.length) +
					" titles",
			});
		show();
		try {
			await this.persist(p, []);
			const index = indexLibrary(
				this.host.data.items.filter((i) => i.category !== "unmatched"),
			);
			const commit = async (batch: [number, Row][]) => {
				if (!batch.length) return;
				while (this.host.waiting?.()) {
					signal.throwIfAborted();
					await wait(150);
				}
				signal.throwIfAborted();
				const base = this.host.data;
				const result = mergeBatch(
					base,
					batch.map(([, r]) => r),
					p.lists,
				);
				if (result.changed) {
					this.show({ committing: true });
					if (!(await this.host.save(result.data)))
						throw Error("Save unconfirmed. Check your connection and retry.");
					if (this.host.data === base) this.host.data = result.data;
					this.show({ committing: false });
				}
				for (const [n, row] of batch) p.rows[n] = row;
				p.listsUpdated = (p.listsUpdated || 0) + result.lists;
				await this.persist(
					p,
					batch.map(([n]) => n),
				);
				done += batch.length;
				show();
				await wait(5);
			};
			// Resolve public art in bounded ID batches without sending personal fields.
			let nextArt = 0,
				artFailures = 0;
			const enrich = async (entries: [number, Row][]) => {
				for (const category of ["anime", "manga"]) {
					const need = entries
						.map(([, r]) => r)
						.filter(
							(r) =>
								r.source.category === category &&
								r.source.source === "MyAnimeList" &&
								r.target?.id === r.source.id &&
								!r.target.cover,
						);
					for (let n = 0; n < need.length && artFailures < 3; n += 10) {
						const group = need.slice(n, n + 10);
						if (performance.now() < nextArt)
							await wait(nextArt - performance.now());
						signal.throwIfAborted();
						if (!navigator.onLine) return;
						nextArt = performance.now() + 1500;
						try {
							const path =
								"history?id=art:" +
								category +
								":" +
								group.map((r) => r.source.id.split(":")[2]).join(",");
							const data = await api(
								path,
								undefined,
								AbortSignal.any([signal, AbortSignal.timeout(15000)]),
							);
							for (const r of group) {
								const m = data[r.source.id];
								if (m?.source !== "Kitsu") continue;
								r.target = {
									...r.target!,
									year: r.target!.year || m.year || "",
									cover: m.cover,
									aliases: m.aliases,
									runtime:
										r.target!.runtime ||
										(r.source.total && m.total === r.source.total
											? m.runtime
											: undefined),
								};
							}
							artFailures = 0;
						} catch {
							signal.throwIfAborted();
							artFailures++;
						}
					}
				}
				if (
					artFailures >= 3 &&
					!p.warnings.includes("Some covers were unavailable.")
				)
					p.warnings.push("Some covers were unavailable.");
			};
			const remote = new Map<string, number[]>();
			let batch: [number, Row][] = [];
			for (const [n, r] of p.rows.entries()) {
				signal.throwIfAborted();
				if (r.outcome) continue;
				const local = localMatch(r.source, index);
				if (Array.isArray(local)) {
					const key = JSON.stringify([r.source.title, r.source.year]);
					const group = remote.get(key) || [];
					group.push(n);
					remote.set(key, group);
				} else batch.push([n, local]);
				if (
					batch.length === 200 ||
					(batch.length >= 10 &&
						navigator.onLine &&
						local &&
						!Array.isArray(local) &&
						local.source.source === "MyAnimeList")
				) {
					await enrich(batch);
					await commit(batch);
					batch = [];
				} else if (n % 200 === 199) await wait(4);
			}
			await enrich(batch);
			await commit(batch);
			const groups = [...remote.values()];
			let nextStart = 0,
				failures = 0;
			// All workers and fallback requests share the gateway budget.
			const lookup: typeof query = async (i, q) => {
				const start = Math.max(performance.now(), nextStart);
				nextStart = start + 680;
				if (start > performance.now()) await wait(start - performance.now());
				signal.throwIfAborted();
				if (!navigator.onLine) throw Error("Offline");
				return query(i, q, signal);
			};
			for (let k = 0; k < groups.length; ) {
				const chunk = groups.slice(k, k + (failures >= 3 ? 200 : 12));
				k += chunk.length;
				const queue = chunk.values();
				const results = new Map<number, Row>();
				const worker = async () => {
					for (const group of queue) {
						signal.throwIfAborted();
						if (!navigator.onLine) throw Error("Offline");
						const source = p.rows[group[0]].source;
						let row: Row = { source, options: [], selected: false };
						if (failures < 3) {
							row = await analyse(source, index, signal, lookup);
							if (!row.target) {
								const first = row.options;
								row = await analyse(source, index, signal, async (i, q) => [
									...first,
									...(await lookup(
										{ ...i, year: "" },
										i.history?.aliases?.[0] || q,
									)),
								]);
							}
							failures = row.error ? failures + 1 : 0;
						}
						for (const n of group)
							results.set(n, { ...row, source: p.rows[n].source });
					}
				};
				const workers = await Promise.allSettled(
					Array.from({ length: Math.min(chunk.length, 3) }, worker),
				);
				for (const w of workers) if (w.status === "rejected") throw w.reason;
				if (!navigator.onLine) throw Error("Offline");
				await commit(chunk.flat().map((n) => [n, results.get(n)!]));
			}
			if (failures >= 3)
				p.warnings.push(
					"Catalogue unavailable. Import again later to retry unmatched records.",
				);
			const counts = report(
				p.rows,
				new Set(
					p.rows.filter(
						(r) => r.outcome === "imported" || r.outcome === "repaired",
					),
				),
			);
			const repaired = p.rows.filter((r) => r.outcome === "repaired").length;
			const [saved, skipped, unmatched, failed] = counts.Titles || [0, 0, 0, 0];
			await this.store.clear();
			this.show({
				busy: false,
				pending: undefined,
				progress: "",
				report: counts,
				warnings: p.warnings,
				message:
					"Imported " +
					(saved - repaired) +
					(repaired ? " · " + repaired + " repaired" : "") +
					" · " +
					skipped +
					" skipped · " +
					unmatched +
					" unmatched · " +
					failed +
					" failed · " +
					(p.listsUpdated || 0) +
					" lists updated",
			});
			this.unlock();
		} catch (e) {
			if (signal.reason === "detach") {
				this.unlock();
				return;
			}
			this.auto = !signal.aborted && !navigator.onLine;
			if (signal.aborted) {
				p.phase = "paused";
				await this.persist(p, []).catch(() => {});
			}
			this.error(
				signal.aborted
					? "Import paused."
					: this.auto
						? "Offline. Import resumes when connected."
						: e,
			);
		}
	}
	pause() {
		if (!this.state.committing) {
			this.auto = false;
			this.task?.abort();
		}
	}
	async cancel() {
		if (this.state.busy || !this.release) return;
		this.auto = false;
		this.show({ busy: true });
		try {
			await this.writes;
			await this.store.clear();
			this.show({
				pending: undefined,
				message: "Import cancelled. Saved titles remain in your library.",
				progress: "",
				busy: false,
			});
			this.unlock();
		} catch (e) {
			this.error(e);
		}
	}
	resetReport() {
		this.show({ report: undefined, message: "" });
	}
	dismiss() {
		this.show({ message: "" });
	}
}
