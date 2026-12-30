import type { Row } from "./history.ts";
import type { Collection } from "./exports.ts";
export type Pending = {
	automatic?: boolean;
	listsUpdated?: number;
	rows: Row[];
	lists: Collection[];
	files: number;
	warnings: string[];
	phase: "matching" | "paused" | "review" | "saving";
	platform: string;
	revision: string;
};
export interface Store {
	load(): Promise<Pending | undefined>;
	write(job: Pending, indices?: number[]): Promise<void>;
	clear(): Promise<void>;
}
// One metadata record plus indexed rows. A matching checkpoint rewrites only changed rows.
export function checkpointStore(owner: string): Store {
	let opening: Promise<IDBDatabase> | undefined;
	function db() {
		opening ??= new Promise<IDBDatabase>((ok, fail) => {
			const r = indexedDB.open("tt-history-v1", 1);
			r.onupgradeneeded = () => r.result.createObjectStore("jobs");
			r.onsuccess = () => ok(r.result);
			r.onerror = () => fail(r.error);
		});
		return opening;
	}
	const range = () =>
		IDBKeyRange.bound([owner, -1], [owner, Number.MAX_SAFE_INTEGER]);
	async function transaction(action: (s: IDBObjectStore) => void) {
		const tx = (await db()).transaction("jobs", "readwrite");
		return new Promise<void>((ok, fail) => {
			tx.oncomplete = () => ok();
			tx.onabort = () => fail(tx.error);
			try {
				action(tx.objectStore("jobs"));
			} catch (e) {
				tx.abort();
				fail(e);
			}
		});
	}
	return {
		async load() {
			const store = (await db()).transaction("jobs").objectStore("jobs");
			return new Promise((ok, fail) => {
				const req = store.getAll(range());
				req.onerror = () => fail(req.error);
				req.onsuccess = () => {
					const [header, ...rows] = req.result;
					if (!header) return ok(undefined);
					if (rows.length !== header.count)
						return fail(
							Error(
								"Incomplete checkpoint. Cancel and select the export again.",
							),
						);
					ok({ ...header, rows });
				};
			});
		},
		write(job, indices) {
			const { rows, ...header } = job;
			return transaction((store) => {
				if (!indices) store.delete(range());
				store.put({ ...header, count: rows.length }, [owner, -1]);
				if (indices) for (const n of indices) store.put(rows[n], [owner, n]);
				else
					rows.forEach((r, n) => {
						store.put(r, [owner, n]);
					});
			});
		},
		clear: () => transaction((store) => store.delete(range())),
	};
}
