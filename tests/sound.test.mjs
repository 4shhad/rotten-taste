import assert from "node:assert/strict";
import { test } from "node:test";
import { audio } from "../src/sound.ts";

test("legacy ambient preferences cannot start a drone, and interaction effects remain finite", (t) => {
	const contexts = [],
		sources = [],
		gains = [];
	class Context {
		sampleRate = 44100;
		currentTime = 0;
		destination = {};
		constructor() {
			contexts.push(this);
		}
		createOscillator() {
			assert.fail("unexpected continuous oscillator");
		}
		createGain() {
			const gain = { value: 1 };
			gains.push(gain);
			return { gain, connect() {} };
		}
		createBuffer(channels, length, rate) {
			assert.equal(channels, 1);
			const data = new Float32Array(length);
			return { duration: length / rate, getChannelData: () => data };
		}
		createBufferSource() {
			return {
				loop: false,
				connect: (node) => node,
				start() {
					sources.push(this);
				},
			};
		}
		createBiquadFilter() {
			return { frequency: {}, connect() {} };
		}
		resume() {
			this.running = true;
		}
		suspend() {
			this.running = false;
		}
	}
	const document = new EventTarget();
	for (const [key, value] of Object.entries({
		AudioContext: Context,
		document,
	})) {
		const old = Object.getOwnPropertyDescriptor(globalThis, key);
		Object.defineProperty(globalThis, key, { value, configurable: true });
		t.after(() => {
			if (old) Object.defineProperty(globalThis, key, old);
			else delete globalThis[key];
		});
	}
	const prefs = { sound: true, ambient: true, volume: 0.35, effects: true };
	audio(prefs);
	audio(prefs);
	audio({ ...prefs, effects: false }, "tv");
	assert.equal(sources.length, 0);
	for (const category of [
		"tv",
		"movies",
		"manga",
		"books",
		"comics",
		"albums",
		"games",
		"anime",
		"songs",
	]) {
		const count = sources.length;
		audio(prefs, category);
		assert.equal(sources.length, count + 1);
		const effect = sources.at(-1);
		assert.equal(effect.loop, false);
		assert.equal(effect.buffer.duration, 0.48);
		assert.ok(effect.buffer.getChannelData(0).some((v) => v !== 0));
	}
	assert.equal(contexts.length, 1);
	assert.deepEqual(gains, [{ value: 0.35 }]);
	document.hidden = true;
	document.dispatchEvent(new Event("visibilitychange"));
	assert.equal(contexts[0].running, false);
	document.hidden = false;
	document.dispatchEvent(new Event("visibilitychange"));
	assert.equal(contexts[0].running, true);
	audio({ ...prefs, sound: false });
	assert.equal(gains[0].value, 0);
	assert.equal(contexts[0].running, false);
	assert.equal(sources.length, 9);
});
