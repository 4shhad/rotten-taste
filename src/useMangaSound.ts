import { useEffect } from "react";
import {
	readMangaSound,
	mangaSoundKey,
	reportMangaPlayback,
} from "./mangaSoundPrefs";

const random = (min: number, max: number) => min + Math.random() * (max - min);
function mix(ctx: AudioContext, signal: AbortSignal, volume: number) {
	const master = ctx.createGain();
	master.gain.value = volume * 0.28;
	master.connect(ctx.destination);
	// The noren and entrance are right of centre. Room tone bypasses the doorway.
	const door = ctx.createBiquadFilter();
	door.type = "lowpass";
	door.frequency.value = 4100;
	door.Q.value = -3;
	door.connect(master);
	const cache = new Map<string, Promise<AudioBuffer>>();
	function load(name: string) {
		let pending = cache.get(name);
		if (!pending) {
			pending = fetch("/manga-audio/" + name + ".mp3", {
				signal,
				priority: "low",
			}).then(async (r) => {
				if (!r.ok) throw Error(name);
				const bytes = await r.arrayBuffer();
				signal.throwIfAborted();
				return ctx.decodeAudioData(bytes);
			});
			cache.set(name, pending);
			pending.catch(() => cache.delete(name));
		}
		return pending;
	}
	function play(
		buffer: AudioBuffer,
		time: number,
		offset: number,
		length: number,
		gain: number,
		fade: number,
		pan: number,
		endPan = pan,
		inside = false,
	) {
		const src = ctx.createBufferSource(),
			env = ctx.createGain(),
			position = ctx.createStereoPanner();
		src.buffer = buffer;
		position.pan.setValueAtTime(pan, time);
		position.pan.linearRampToValueAtTime(endPan, time + length);
		env.gain.setValueAtTime(0, time);
		env.gain.linearRampToValueAtTime(
			gain,
			time + (time < 3 ? Math.min(fade, 0.65) : fade),
		);
		env.gain.setValueAtTime(gain, time + length - fade);
		env.gain.linearRampToValueAtTime(0, time + length);
		src
			.connect(env)
			.connect(position)
			.connect(inside ? master : door);
		src.onended = () => {
			src.disconnect();
			env.disconnect();
			position.disconnect();
		};
		src.start(time, offset, length);
	}
	const timers = new Set<number>();
	function later(fn: () => void, seconds: number) {
		if (signal.aborted) return;
		const id = window.setTimeout(() => {
			timers.delete(id);
			if (!signal.aborted) fn();
		}, seconds * 1000);
		timers.add(id);
	}
	signal.addEventListener(
		"abort",
		() => {
			for (const id of timers) clearTimeout(id);
			cache.clear();
		},
		{ once: true },
	);
	async function bed(name: string, gain: number) {
		const buffer = await load(name);
		if (signal.aborted || buffer.duration < 18) return;
		const inside = name === "room";
		let next = ctx.currentTime + 0.05;
		function schedule() {
			if (signal.aborted) return;
			const duration = buffer.duration * random(0.68, 0.95);
			const time = Math.max(next, ctx.currentTime + 0.03);
			play(
				buffer,
				time,
				random(0, buffer.duration - duration),
				duration,
				gain * random(0.83, 1.09),
				4,
				inside ? 0 : random(0.26, 0.48),
				undefined,
				inside,
			);
			next = time + duration - 4;
			later(schedule, next - ctx.currentTime - 2);
		}
		schedule();
	}
	async function layers() {
		// One low-priority transfer at a time, after the initial cover requests.
		for (const [name, gain] of [
			["alley", 0.24],
			["room", 0.24],
			["hiroo", 0.21],
			["leaves", 0.11],
		] as const) {
			if (signal.aborted) return;
			try {
				await bed(name, gain);
			} catch {
				if (!signal.aborted) console.warn("Unavailable Manga recording", name);
			}
		}
		if (signal.aborted) return;
		const events = [
			{ name: "sparrows", gain: 0.19, min: 31, max: 77 },
			{ name: "crow", gain: 0.12, min: 104, max: 240 },
			{ name: "bicycle", gain: 0.145, min: 55, max: 135 },
			{ name: "furin", gain: 0.1, min: 63, max: 168 },
		].map((e) => ({
			...e,
			due: ctx.currentTime + random(e.min * 0.3, e.max * 0.7),
		}));
		async function event() {
			const e = events.sort((a, b) => a.due - b.due)[0];
			const wait = e.due - ctx.currentTime;
			if (wait > 0.1) return later(event, wait);
			try {
				const b = await load(e.name);
				if (signal.aborted) return;
				const bike = e.name === "bicycle",
					pan = bike ? (Math.random() < 0.5 ? 0.15 : 0.64) : random(0.2, 0.56);
				const span =
					e.name === "sparrows"
						? Math.min(b.duration, random(2, 4))
						: b.duration;
				play(
					b,
					ctx.currentTime + 0.05,
					random(0, b.duration - span),
					span,
					e.gain * random(0.68, 1.1),
					e.name === "sparrows" ? 0.42 : 0.035,
					pan,
					bike ? 0.79 - pan : pan,
				);
				if (bike && Math.random() < 0.42) {
					const time = ctx.currentTime + random(2, 5),
						bell = await load("bell");
					if (!signal.aborted && ctx.currentTime < time)
						play(
							bell,
							time,
							0,
							bell.duration,
							random(0.055, 0.085),
							0.015,
							random(0.28, 0.49),
						);
				}
			} catch {
				if (!signal.aborted) console.warn("Unavailable Manga detail", e.name);
			}
			e.due = ctx.currentTime + random(e.min, e.max);
			later(event, random(12, 19));
		}
		event();
	}
	later(layers, 0.35);
}

export function useMangaSound() {
	useEffect(() => {
		let stop: AbortController | undefined, ctx: AudioContext | undefined;
		function close() {
			reportMangaPlayback(false);
			stop?.abort();
			stop = undefined;
			if (ctx) ctx.onstatechange = null;
			void ctx?.close().catch(() => {});
			ctx = undefined;
		}
		function activate(event?: Event) {
			// The header handles its own click, including the first unlock gesture.
			if (
				event?.target instanceof Element &&
				event.target.closest("[data-manga-sound]")
			)
				return;
			if (
				document.hidden ||
				!window.AudioContext ||
				(ctx?.state === "running" && stop)
			)
				return;
			const prefs = readMangaSound();
			if (!prefs.enabled || !prefs.volume) return;
			if (!ctx) {
				try {
					ctx = new AudioContext({
						latencyHint: "playback",
					});
				} catch {
					return;
				}
			}
			const current = ctx;
			current.onstatechange = () => {
				if (current === ctx) reportMangaPlayback(current.state === "running");
			};
			current
				.resume()
				.then(() => {
					if (ctx !== current || current.state !== "running") return;
					reportMangaPlayback(true);
					if (stop) return;
					stop = new AbortController();
					mix(current, stop.signal, prefs.volume / 100);
				})
				.catch(() => {});
		}
		function refresh() {
			close();
			if (navigator.userActivation?.hasBeenActive) activate();
		}
		function storage(e: StorageEvent) {
			if (e.key === mangaSoundKey || e.key === null) refresh();
		}
		function change() {
			close();
			activate();
		}
		window.addEventListener(mangaSoundKey, change);
		window.addEventListener("pointerup", activate);
		window.addEventListener("storage", storage);
		window.addEventListener("click", activate);
		window.addEventListener("keydown", activate);
		window.addEventListener("pagehide", close);
		window.addEventListener("pageshow", refresh);
		document.addEventListener("visibilitychange", refresh);
		refresh();
		return () => {
			window.removeEventListener(mangaSoundKey, change);
			window.removeEventListener("pointerup", activate);
			window.removeEventListener("storage", storage);
			window.removeEventListener("click", activate);
			window.removeEventListener("keydown", activate);
			window.removeEventListener("pagehide", close);
			window.removeEventListener("pageshow", refresh);
			document.removeEventListener("visibilitychange", refresh);
			close();
			reportMangaPlayback(null);
		};
	}, []);
}
