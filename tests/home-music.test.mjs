import { test } from "node:test";
import assert from "node:assert/strict";
import {
	createHomeMusic,
	readHomeMusic,
	saveHomeMusic,
	musicKey,
} from "../src/homeMusic.ts";

test("homepage player tries autoplay, retains its place and cancels stale fades", async (t) => {
	const listeners = new Map(),
		timers = new Map(),
		players = [],
		ramps = [],
		storage = new Map();
	let id = 0;
	const doc = {
		hidden: false,
		addEventListener(name, fn, { signal }) {
			listeners.set(name, fn);
			signal.addEventListener("abort", () => listeners.delete(name));
		},
	};
	let blocked = false;
	class Player extends EventTarget {
		paused = true;
		currentTime = 0;
		async play() {
			if (blocked)
				throw new DOMException("Activation needed", "NotAllowedError");
			this.paused = false;
			this.dispatchEvent(new Event("playing"));
		}
		pause() {
			this.paused = true;
		}
		removeAttribute() {}
		load() {}
		constructor() {
			super();
			players.push(this);
		}
	}
	class Context {
		currentTime = 0;
		state = "running";
		createGain() {
			return {
				gain: {
					value: 0,
					cancelScheduledValues() {},
					setValueAtTime() {},
					linearRampToValueAtTime(v, d) {
						ramps.push([v, d]);
					},
				},
				connect() {},
			};
		}
		createMediaElementSource() {
			return { connect: (node) => node };
		}
		async close() {}
	}
	const win = new EventTarget();
	win.setTimeout = (fn, ms) => {
		timers.set(++id, { fn, ms });
		return id;
	};
	const mocks = {
		window: win,
		document: doc,
		AudioContext: Context,
		Audio: Player,
		KeyboardEvent: class {},
		clearTimeout: (key) => timers.delete(key),
		localStorage: {
			getItem: (key) => storage.get(key),
			setItem: (key, v) => storage.set(key, v),
		},
	};
	for (const [k, v] of Object.entries(mocks)) {
		const previous = Object.getOwnPropertyDescriptor(globalThis, k);
		Object.defineProperty(globalThis, k, { value: v, configurable: true });
		t.after(() => {
			if (previous) Object.defineProperty(globalThis, k, previous);
			else delete globalThis[k];
		});
	}
	const gesture = () => listeners.get("pointerdown")({ isTrusted: true });
	storage.set(musicKey, '{"volume":189,"muted":false}');
	assert.deepEqual(readHomeMusic(), { volume: 8, muted: false });
	const music = createHomeMusic("/local.mp3");
	music.setHome(false);
	assert.equal(players.length, 0);
	music.setHome(true);
	assert.equal(players.length, 1);
	assert.deepEqual(ramps, [[0.08, 4]]);
	listeners.get("click")({ isTrusted: false });
	assert.equal(players.length, 1);
	gesture();
	gesture();
	const [p] = players;
	assert.equal(p.loop, true);
	assert.deepEqual(ramps, [[0.08, 4]]);
	p.dispatchEvent(new Event("playing"));
	assert.equal(ramps.length, 1);
	p.currentTime = 52;
	music.setHome(false);
	assert.deepEqual(ramps.at(-1), [0, 1.4]);
	music.setHome(true);
	assert.equal(timers.size, 0);
	music.setHome(false);
	const fade = timers.get(id);
	assert.equal(fade.ms, 1400);
	fade.fn();
	assert.ok(p.paused);
	gesture();
	assert.ok(p.paused);
	music.setHome(true);
	assert.equal(p.currentTime, 52);
	assert.ok(!p.paused);
	assert.deepEqual(ramps.at(-1), [0.08, 4]);
	saveHomeMusic({ volume: 14, muted: true });
	timers.get(id).fn();
	assert.ok(p.paused);
	assert.equal(JSON.parse(storage.get(musicKey)).muted, true);
	saveHomeMusic({ volume: 14, muted: false });
	assert.deepEqual(ramps.at(-1), [0.14, 4]);
	doc.hidden = true;
	listeners.get("visibilitychange")();
	assert.ok(p.paused);
	doc.hidden = false;
	listeners.get("visibilitychange")();
	assert.equal(players.length, 1);
	music.dispose();
	assert.ok(p.paused);
	assert.equal(listeners.size, 0);

	// Browsers that reject audible autoplay must recover on an ordinary tap.
	blocked = true;
	const retry = createHomeMusic("/local.mp3");
	retry.setHome(true);
	await Promise.resolve();
	assert.equal(players[1].paused, true);
	blocked = false;
	listeners.get("click")({ isTrusted: false });
	assert.equal(players[1].paused, true);
	listeners.get("pointerup")({ isTrusted: true });
	assert.equal(players[1].paused, false);
	assert.equal(players.length, 2);
	retry.dispose();
	saveHomeMusic({ muted: true, volume: 8 });
	const silent = createHomeMusic("/local.mp3");
	silent.setHome(true);
	gesture();
	assert.equal(players.length, 2);
	silent.dispose();
});
