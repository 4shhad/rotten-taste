import { timeStore } from "./timeStore.ts";
import type { Meta } from "./lifetime.ts";

const storage = timeStore("public-guide");
const requests = new Map<string, Promise<Meta>>();
export const guideVersion = 2;
export const freshGuide = (v: { at: number; data: Meta }) =>
	v.data.guideVersion === guideVersion &&
	Date.now() - v.at <
		(v.data.partial
			? 900000
			: v.data.status === "Ended"
				? 604800000
				: 86400000);

// Only public metadata crosses editor, journal, or account boundaries.
export function tvGuide(key: string): Promise<Meta> {
	const inflight = requests.get(key);
	if (inflight) return inflight;
	const task = (async () => {
		const hit = await storage
			.read([key])
			.then((m) => m.get(key))
			.catch(() => undefined);
		if (hit && freshGuide(hit)) return hit.data;
		const r = await fetch("/api/history?id=" + key, {
			signal: AbortSignal.timeout(30000),
		});
		if (!r.ok)
			throw Object.assign(Error("Guide unavailable"), {
				delay:
					r.status === 429
						? Math.max(
								60000,
								Number(r.headers.get("retry-after") || 0) * 1000 || 0,
							)
						: 0,
			});
		const data: Meta = await r.json();
		if (!data.episodes?.length) throw Error("Empty guide");
		if (hit && !hit.data.partial && data.partial)
			throw Error("Incomplete guide");
		await storage.write(key, { data, at: Date.now() }).catch(() => {});
		return data;
	})().finally(() => requests.delete(key));
	requests.set(key, task);
	return task;
}
