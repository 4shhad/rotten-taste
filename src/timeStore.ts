import type { Meta, Totals } from "./lifetime.ts";
export const version = "time-v4";
export type Cached = { at: number; data: Meta };
export type Retry = { attempt: number; due: number; limited?: boolean };
export type Checkpoint = {
	metadata?: Record<string, Cached>;
	counts?: Record<string, number>;
	revision: string;
	totals: Totals;
	limits: Record<string, string>;
	retry: Record<string, Retry>;
};
export type StorageAdapter = {
	read: (keys: string[]) => Promise<Map<string, Cached>>;
	write: (key: string, v: Cached) => Promise<void>;
	load: () => Checkpoint | undefined;
	save: (v: Checkpoint) => void;
};
export function timeStore(owner: string): StorageAdapter {
	const name = version + ":" + owner;
	let opening: Promise<IDBDatabase> | undefined;
	function open() {
		opening ??= new Promise<IDBDatabase>((resolve, reject) => {
			const r = indexedDB.open(version, 1);
			r.onupgradeneeded = () => r.result.createObjectStore("public");
			r.onerror = () => reject(r.error);
			r.onsuccess = () => resolve(r.result);
		});
		return opening;
	}
	return {
		async read(keys) {
			const map = new Map<string, Cached>();
			if (!keys.length) return map;
			const db = await open();
			for (let n = 0; n < keys.length; n += 200) {
				const tx = db.transaction("public");
				await new Promise<void>((resolve, reject) => {
					tx.oncomplete = () => resolve();
					tx.onabort = () => reject(tx.error);
					for (const key of keys.slice(n, n + 200)) {
						const request = tx.objectStore("public").get(key);
						request.onsuccess = () => {
							if (request.result) map.set(key, request.result);
						};
					}
				});
			}
			return map;
		},
		async write(key, v) {
			const db = await open();
			const tx = db.transaction("public", "readwrite");
			tx.objectStore("public").put(v, key);
			await new Promise<void>((resolve, reject) => {
				tx.oncomplete = () => resolve();
				tx.onabort = () => reject(tx.error);
			});
		},
		load() {
			try {
				return JSON.parse(localStorage.getItem(name) || "null") || undefined;
			} catch {
				return undefined;
			}
		},
		save(v) {
			try {
				localStorage.setItem(name, JSON.stringify(v));
			} catch {
				/* The journal remains the durable work list even when quota is exhausted. */
			}
		},
	};
}
