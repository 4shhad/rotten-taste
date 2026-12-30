import { useEffect, useRef, useSyncExternalStore } from "react";
import { api } from "./domain";
import type { Item } from "./schema";

type Jacket = Pick<Item, "title" | "cover" | "year"> &
	Partial<Pick<Item, "id" | "original" | "category">>;
const valid = /^https:\/\/image\.tmdb\.org\/t\/p\/w500\/[a-zA-Z0-9_-]+\.jpg$/;
const key = "tt:series-posters:1";
const posters = new Map<string, { url: string; until: number }>();
const waiting = new Map<string, number>();
const active = new Set<string>();
const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
	listeners.add(fn);
	return () => {
		listeners.delete(fn);
	};
}
const idle = () => () => {};
let initialized = false;
function init() {
	if (initialized) return;
	initialized = true;
	try {
		for (const [id, value] of JSON.parse(
			localStorage.getItem(key) || "[]",
		).slice(-400)) {
			if (
				/^[1-9]\d{0,8}$/.test(id) &&
				valid.test(value.url) &&
				value.until > Date.now()
			)
				posters.set(id, value);
		}
	} catch {
		/* Storage is optional. */
	}
}
async function resolvePoster(id: string) {
	try {
		const url = await api(
			"television?show=" + id + "&art=1",
			undefined,
			AbortSignal.timeout(14000),
		);
		if (typeof url !== "string" || !valid.test(url)) return;
		// Keep the existing cover on screen until the replacement is usable.
		const image = new Image();
		image.src = url;
		await image.decode();
		posters.set(id, { url, until: Date.now() + 604800000 });
		for (const notify of listeners) notify();
		try {
			localStorage.setItem(
				key,
				JSON.stringify([...posters].filter(([, v]) => v.url).slice(-400)),
			);
		} catch {}
	} catch {
		/* Retain TVmaze on timeouts, provider failures or invalid images. */
	} finally {
		if (!posters.has(id))
			posters.set(id, { url: "", until: Date.now() + 300000 });
		if (posters.size > 500)
			posters.delete(posters.keys().next().value as string);
		active.delete(id);
		pump();
	}
}
function pump() {
	while (active.size < 2 && waiting.size) {
		const id = waiting.keys().next().value as string;
		waiting.delete(id);
		if (active.has(id)) continue;
		active.add(id);
		void resolvePoster(id);
	}
}
export function useSeriesPoster(item: Jacket, paused: boolean) {
	const ref = useRef<HTMLSpanElement>(null);
	const id =
		item.category === "tv" &&
		item.original === undefined &&
		(!item.cover ||
			/^https:\/\/(static\.tvmaze\.com|image\.tmdb\.org)\//.test(item.cover))
			? item.id?.match(/^tvmaze:([1-9]\d{0,8})$/)?.[1]
			: "";
	if (id) init();
	const url = useSyncExternalStore(
		id ? subscribe : idle,
		() => (id ? posters.get(id)?.url : ""),
		() => "",
	);
	useEffect(() => {
		const node = ref.current;
		if (!id || paused || !node || (posters.get(id)?.until ?? 0) > Date.now())
			return;
		let timer = 0,
			queued = false;
		function cancel() {
			clearTimeout(timer);
			if (!queued || !id) return;
			queued = false;
			const count = waiting.get(id) || 0;
			if (count > 1) waiting.set(id, count - 1);
			else waiting.delete(id);
		}
		const observer = new IntersectionObserver(([entry]) => {
			cancel();
			if (entry.isIntersecting)
				timer = window.setTimeout(() => {
					if (active.has(id) || (posters.get(id)?.until ?? 0) > Date.now())
						return;
					posters.delete(id);
					queued = true;
					waiting.set(id, (waiting.get(id) || 0) + 1);
					pump();
				}, 350);
		});
		observer.observe(node);
		return () => {
			observer.disconnect();
			cancel();
		};
	}, [id, paused]);
	return { ref, url };
}
