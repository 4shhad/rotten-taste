export const mangaSoundKey = "trash-taste.manga-audio.v1";
type Options = { enabled: boolean; volume: number };
let fallback: Options = { enabled: true, volume: 55 };

export function readMangaSound(): Options {
	try {
		const value = JSON.parse(localStorage.getItem(mangaSoundKey) ?? "null");
		if (
			typeof value?.enabled === "boolean" &&
			Number.isInteger(value.volume) &&
			value.volume >= 0 &&
			value.volume <= 100
		)
			return value;
	} catch {}
	return fallback;
}
export function saveMangaSound(value: Options) {
	fallback = value;
	try {
		localStorage.setItem(mangaSoundKey, JSON.stringify(value));
	} catch {}
	window.dispatchEvent(new Event(mangaSoundKey));
}

// null outside the mounted store. A suspended context still needs a gesture.
let playing: boolean | null = null;
export function mangaPlayback() {
	return playing;
}
export function reportMangaPlayback(state: boolean | null) {
	if (playing === state) return;
	playing = state;
	window.dispatchEvent(new Event("manga-playback"));
}
export function subscribeMangaPlayback(listener: () => void) {
	window.addEventListener("manga-playback", listener);
	return () => window.removeEventListener("manga-playback", listener);
}
export function toggleMangaPlayback() {
	const prefs = readMangaSound();
	saveMangaSound({ enabled: !playing, volume: prefs.volume || 55 });
}
