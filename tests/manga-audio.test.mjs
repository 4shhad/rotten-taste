import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
import assert from "node:assert/strict";
const source = ["mangaSoundPrefs", "useMangaSound"]
	.map((name) =>
		stripTypeScriptTypes(readFileSync("src/" + name + ".ts", "utf8"))
			.replace(/import [^;]+;/g, "")
			.replaceAll("export ", ""),
	)
	.join("\n");
const window = new EventTarget(),
	document = new EventTarget(),
	timers = new Map(),
	contexts = [],
	requests = [],
	gains = [];
let cleanup,
	now = 0,
	id = 0,
	stored,
	api = {};
window.setTimeout = (fn, ms) => {
	timers.set(++id, [now + ms / 1000, fn]);
	return id;
};
const param = () => ({ setValueAtTime() {}, linearRampToValueAtTime() {} });
const node = () => ({
	gain: param(),
	frequency: param(),
	Q: param(),
	pan: param(),
	connect(n) {
		return n;
	},
	start() {},
	disconnect() {},
});
window.AudioContext = class {
	constructor() {
		contexts.push(this);
	}
	get currentTime() {
		return now;
	}
	resume() {
		this.state = "running";
		return Promise.resolve();
	}
	close() {
		this.state = "closed";
		return Promise.resolve();
	}
	createGain() {
		const n = node();
		gains.push(n);
		return n;
	}
	createBiquadFilter = node;
	createBufferSource = node;
	createStereoPanner = node;
	decodeAudioData(name) {
		return {
			duration: { room: 29, alley: 52, leaves: 47, hiroo: 78 }[name] || 4,
		};
	}
};
const tick = () => new Promise((r) => setImmediate(r));
runInNewContext(
	source +
		";Object.assign(api,{toggleMangaPlayback,mangaPlayback,readMangaSound});useMangaSound()",
	{
		api,
		Event,
		Element: class {},
		localStorage: { getItem: () => stored, setItem: (_, v) => (stored = v) },
		window,
		document,
		navigator: { userActivation: { hasBeenActive: false } },
		AudioContext: window.AudioContext,
		AbortController,
		clearTimeout: (t) => timers.delete(t),
		useEffect: (fn) => (cleanup = fn()),
		fetch: async (url) => {
			requests.push(url);
			return {
				ok: true,
				arrayBuffer: async () => url.split("/").pop().split(".")[0],
			};
		},
		console,
		Math: Object.assign(Object.create(Math), { random: () => 0.35 }),
	},
);
const click = () => window.dispatchEvent(new Event("click"));
assert.equal(api.readMangaSound().enabled, true);
assert.equal(api.mangaPlayback(), false);
assert.equal(contexts.length, 0);
api.toggleMangaPlayback();
click();
await tick();
assert.equal(api.mangaPlayback(), true);
assert.equal(contexts.length, 1);
assert.equal(gains[0].gain.value, 0.55 * 0.28);
assert.equal(requests.length, 0);
while (now < 500) {
	const [key, [at, fn]] = [...timers].sort((a, b) => a[1][0] - b[1][0])[0];
	now = at;
	timers.delete(key);
	fn();
	await tick();
	assert(timers.size <= 5);
}
assert.equal(requests.length, 9);
assert.equal(new Set(requests).size, 9);
api.toggleMangaPlayback();
click();
await tick();
assert.equal(api.readMangaSound().enabled, false);
assert.equal(contexts.length, 1);
assert.equal(contexts[0].state, "closed");
assert.equal(timers.size, 0);
api.toggleMangaPlayback();
await tick();
assert.equal(api.mangaPlayback(), true);
document.hidden = true;
document.dispatchEvent(new Event("visibilitychange"));
assert.equal(contexts[1].state, "closed");
document.hidden = false;
window.dispatchEvent(new Event("pointerup"));
await tick();
assert.equal(contexts.length, 3);
cleanup();
click();
assert.equal(api.mangaPlayback(), null);
assert.equal(contexts[2].state, "closed");
assert.equal(timers.size, 0);
