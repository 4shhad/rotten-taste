export const musicKey = "trash-taste.homepage-music.v1";
type Options = { volume: number; muted: boolean };
let fallback: Options = { volume: 8, muted: false };

export function readHomeMusic(): Options {
	try {
		const stored = JSON.parse(localStorage.getItem(musicKey) ?? "null");
		if (
			typeof stored?.muted === "boolean" &&
			Number.isInteger(stored.volume) &&
			stored.volume >= 0 &&
			stored.volume <= 100
		)
			return stored;
	} catch {}
	return fallback;
}

export function saveHomeMusic(value: Options) {
	fallback = value;
	try {
		localStorage.setItem(musicKey, JSON.stringify(value));
	} catch {}
	window.dispatchEvent(new Event(musicKey));
}

// Keep the media element across route changes. A streamed local file avoids
// decoding the whole performance into a five-minute PCM buffer on mobile.
export function createHomeMusic(url: string) {
	let player: HTMLAudioElement | undefined;
	let context: AudioContext | undefined;
	let gain: GainNode | undefined;
	let pauseTimer = 0,
		home = false,
		starting = false,
		disposed = false;
	let prefs = readHomeMusic();
	let attempt = 0;
	const wanted = () =>
		home && !document.hidden && !prefs.muted && prefs.volume > 0 && !disposed;
	function ramp(to: number, seconds: number) {
		if (!gain || !context) return;
		const param = gain.gain,
			now = context.currentTime;
		const current = param.value;
		param.cancelScheduledValues(now);
		param.setValueAtTime(current, now);
		param.linearRampToValueAtTime(to, now + seconds);
	}
	function playing() {
		// Native looping and rebuffering also emit "playing". Only fade a real start.
		if (!starting) return;
		starting = false;
		if (!wanted()) {
			player?.pause();
			return;
		}
		ramp(prefs.volume / 100, 4);
	}
	function update() {
		if (!wanted()) {
			if (!player) return;
			if (pauseTimer && !document.hidden && !prefs.muted && prefs.volume > 0)
				return;
			clearTimeout(pauseTimer);
			pauseTimer = 0;
			if (starting || document.hidden || player.paused) {
				attempt++;
				player.pause();
				starting = false;
				ramp(0, 0.01);
				return;
			}
			const fade = prefs.muted || prefs.volume === 0 ? 0.04 : 1.4;
			ramp(0, fade);
			pauseTimer = window.setTimeout(() => {
				pauseTimer = 0;
				if (!wanted()) player?.pause();
			}, fade * 1000);
			return;
		}
		if (!url) return;
		const returning = !!pauseTimer;
		clearTimeout(pauseTimer);
		pauseTimer = 0;
		try {
			if (!player) {
				const ctx = new AudioContext();
				context = ctx;
				const media = new Audio();
				media.preload = "none";
				media.loop = true;
				gain = ctx.createGain();
				gain.gain.value = 0;
				ctx
					.createMediaElementSource(media)
					.connect(gain)
					.connect(ctx.destination);
				media.addEventListener("playing", playing);
				media.src = url;
				player = media;
			}
			// A link from another page may not carry activation. Attempt both APIs
			// immediately and retry a suspended context even if play() is pending.
			if (context && context.state !== "running")
				void context.resume().catch(() => {});
			if (starting) return;
			if (!player.paused) {
				ramp(prefs.volume / 100, returning ? 4 : 0.08);
				return;
			}
			starting = true;
			const id = ++attempt;
			void player.play().catch(() => {
				if (id !== attempt || disposed) return;
				starting = false;
			});
		} catch {
			starting = false;
		}
	}
	function interact(event: Event) {
		if (
			!event.isTrusted ||
			(event instanceof KeyboardEvent && (event.repeat || event.isComposing))
		)
			return;
		if (!wanted()) return;
		if (
			context?.state === "running" &&
			(starting || (player && !player.paused))
		)
			return;
		update();
	}
	function preferences() {
		prefs = readHomeMusic();
		update();
	}
	const listeners = new AbortController();
	const options = { signal: listeners.signal, capture: true };
	for (const type of [
		"pointerdown",
		"pointerup",
		"touchend",
		"keydown",
		"click",
	])
		document.addEventListener(type, interact, options);
	document.addEventListener("visibilitychange", update, options);
	window.addEventListener(musicKey, preferences, options);
	window.addEventListener(
		"storage",
		(e) => {
			if (e.key === musicKey || e.key === null) preferences();
		},
		options,
	);
	return {
		setHome(value: boolean) {
			home = value;
			update();
		},
		dispose() {
			disposed = true;
			listeners.abort();
			clearTimeout(pauseTimer);
			if (player) {
				player.removeEventListener("playing", playing);
				player.pause();
				player.removeAttribute("src");
				player.load();
			}
			void context?.close().catch(() => {});
		},
	};
}
