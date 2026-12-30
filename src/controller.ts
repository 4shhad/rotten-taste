import type { BufferGeometry } from "three";
// The CC0 scan has a loose plug and coiled lead in the same primitive as
// the pad. Keep whole connected parts, including the buttons and triggers.
export function separateLead(geometry: BufferGeometry) {
	const pos = geometry.getAttribute("position"),
		index = geometry.index;
	if (!index || pos.count !== 6265) return;
	const parent = Array.from({ length: pos.count }, (_, i) => i);
	function root(i: number) {
		while (parent[i] !== i) i = parent[i];
		return i;
	}
	const seams = new Map<string, number>();
	for (let i = 0; i < pos.count; i++) {
		const key = [pos.getX(i), pos.getY(i), pos.getZ(i)]
			.map((x) => x.toFixed(5))
			.join(",");
		const prev = seams.get(key);
		if (prev !== undefined) parent[i] = prev;
		else seams.set(key, i);
	}
	const ids = index.array;
	for (let i = 0; i < ids.length; i += 3)
		for (let k = 1; k < 3; k++) parent[root(ids[i + k])] = root(ids[i]);
	const counts = new Map<number, number>();
	for (let i = 0; i < pos.count; i++) {
		const key = root(i);
		counts.set(key, (counts.get(key) || 0) + 1);
	}
	const sorted = [...counts].sort((a, b) => b[1] - a[1]);
	if (sorted[0][1] < 2500 || sorted[2][1] !== 482) return;
	const remove = new Set([sorted[0][0], sorted[2][0]]);
	geometry.setIndex(Array.from(ids).filter((i) => !remove.has(root(i))));
}
