// Only TVmaze's fixed-size public JPEG endpoint, never an arbitrary URL.
import {
	mkdir,
	readFile,
	writeFile,
	readdir,
	unlink,
	stat,
} from "node:fs/promises";
const pending = new Map();
const dir = ".data/tv-art/";
const filename = /^(\d{1,6})\/(\d{1,12})\.jpg$/;
let last = 0;
let pruning = false;
export async function poster(path) {
	if (!filename.test(path)) throw Error("Unknown artwork");
	const name = dir + path.replace("/", "-");
	if (pending.has(name)) return pending.get(name);
	try {
		return await readFile(name);
	} catch {}
	if (pending.has(name)) return pending.get(name);
	if (pending.size >= 24) throw Error("Busy");
	const job = (async () => {
		await mkdir(dir, { recursive: true });
		const wait = Math.max(0, last - Date.now());
		last = Date.now() + wait + 150;
		await new Promise((resolve) => setTimeout(resolve, wait));
		const response = await fetch(
			"https://static.tvmaze.com/uploads/images/medium_portrait/" + path,
			{ redirect: "error", signal: AbortSignal.timeout(18000) },
		);
		if (
			!response.ok ||
			!response.headers.get("content-type")?.startsWith("image/jpeg")
		)
			throw Error("Missing art");
		const data = Buffer.from(await response.arrayBuffer());
		if (data.length > 350000 || data[0] !== 255 || data[1] !== 216)
			throw Error("Invalid art");
		await writeFile(name, data, { mode: 0o600 });
		const files = (await readdir(dir)).filter((f) => /^\d+-\d+\.jpg$/.test(f));
		if (files.length > 260 && !pruning) {
			pruning = true;
			try {
				const ages = await Promise.all(
					files.map(async (f) => [f, (await stat(dir + f)).mtimeMs]),
				);
				await Promise.all(
					ages
						.sort((a, b) => a[1] - b[1])
						.slice(0, files.length - 240)
						.map(([f]) => unlink(dir + f).catch(() => {})),
				);
			} finally {
				pruning = false;
			}
		}
		return data;
	})();
	pending.set(name, job);
	try {
		return await job;
	} finally {
		pending.delete(name);
	}
}
