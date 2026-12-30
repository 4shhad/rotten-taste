// Schedule actual image elements so the browser owns decoding and HTTP caching.
type Slot = { image: HTMLImageElement; url: string; rank: number };
const waiting = new Set<Slot>();
const running = new Map<string, Set<Slot>>();
// Track recent preloads without retaining decoded pixels or custom data URLs.
const warmed = new Map<string, number>();
// Keep a small set of already decoded, provider-sized thumbnails reachable
// for rapid backtracking. Let the browser handle freshness and eviction.
const recent = new Map<string, HTMLImageElement>();
const loaded = new Map<string, number>();
let cachedReads = 0;
const thumbnail =
	/^https:\/\/(coverartarchive\.org\/(release|release-group)\/[0-9a-f-]{36}\/front-250|covers\.openlibrary\.org\/b\/(id|olid)\/[0-9A-Z]+-M\.jpg\?default=false)$/i;
function remember(image: HTMLImageElement, url: string) {
	if (
		image.isConnected ||
		!thumbnail.test(url) ||
		image.naturalWidth > 400 ||
		image.naturalHeight > 500
	)
		return;
	recent.delete(url);
	if (recent.size >= 24) recent.delete(recent.keys().next().value as string);
	// Only hold detached preloaders. Retaining a mounted React image
	// could also retain its component tree and journal.
	recent.set(url, image);
}
let scheduled = false;
function schedule() {
	if (scheduled) return;
	scheduled = true;
	queueMicrotask(() => {
		scheduled = false;
		// Read layout once per candidate before assigning image sources.
		const batch = [...waiting]
			.map((slot) => ({ slot, rank: slot.rank }))
			.sort((a, b) => a.rank - b.rank);
		for (const { slot, rank } of batch) {
			const { image, url } = slot;
			let group = running.get(url);
			if (!group) {
				if (running.size >= 6) continue;
				// Reserve one lane for a new selection during long archive redirects.
				if (running.size >= 5 && rank > 2 && thumbnail.test(url)) continue;
				group = new Set();
				running.set(url, group);
			}
			waiting.delete(slot);
			group.add(slot);
			image.fetchPriority = rank <= 1 ? "high" : rank > 4 ? "low" : "auto";
			image.src = url;
		}
	});
}
export function requestArt(
	image: HTMLImageElement,
	url: string,
	rank: number | (() => number),
	fail: () => void,
) {
	let cached = false;
	const slot = {
		image,
		url,
		get rank() {
			return typeof rank === "number" ? rank : rank();
		},
	};
	function release() {
		if (cached) {
			cached = false;
			cachedReads--;
		}
		waiting.delete(slot);
		const group = running.get(url);
		group?.delete(slot);
		if (group?.size === 0) running.delete(url);
		image.removeEventListener("load", success);
		image.removeEventListener("error", error);
		schedule();
	}
	function error() {
		release();
		fail();
	}
	function success() {
		if (thumbnail.test(url)) {
			loaded.delete(url);
			if (loaded.size >= 80)
				loaded.delete(loaded.keys().next().value as string);
			loaded.set(url, Date.now() + 120000);
		}
		release();
	}
	image.addEventListener("load", success);
	image.addEventListener("error", error);
	// A decoded thumbnail should never wait behind six cold redirect chains.
	if ((loaded.get(url) ?? 0) > Date.now() && cachedReads < 2) {
		cached = true;
		cachedReads++;
		image.src = url;
	} else {
		waiting.add(slot);
		schedule();
	}
	return () => {
		release();
		if (!image.complete) image.removeAttribute("src");
	};
}

export function warmArt(url: string, rank = 9) {
	if (
		running.has(url) ||
		[...waiting].some((x) => x.url === url) ||
		(warmed.get(url) ?? 0) > Date.now() ||
		(loaded.get(url) ?? 0) > Date.now()
	)
		return () => {};
	const image = new Image();
	image.onload = () => {
		remember(image, url);
		if (warmed.size >= 64) warmed.delete(warmed.keys().next().value as string);
		warmed.set(url, Date.now() + 60000);
	};
	return requestArt(image, url, rank, () => {});
}
