import type { Prefs } from "./schema";
let ctx: AudioContext, master: GainNode;
export function audio(p: Prefs, k = "") {
	if (!p.sound) {
		if (master) master.gain.value = 0;
		ctx?.suspend();
		return;
	}
	// Old journals may still have ambient=true. Only explicit one-shot effects produce sound.
	if (!ctx) {
		ctx = new AudioContext();
		master = ctx.createGain();
		master.connect(ctx.destination);
		document.addEventListener("visibilitychange", () => {
			if (document.hidden) ctx.suspend();
			else if (master.gain.value > 0) ctx.resume();
		});
	}
	master.gain.value = p.volume;
	ctx.resume();
	if (!k || !p.effects) return;
	const t = ctx.currentTime,
		b = ctx.createBuffer(1, ctx.sampleRate * 0.48, ctx.sampleRate),
		a = b.getChannelData(0),
		s = ctx.createBufferSource(),
		filter = ctx.createBiquadFilter();
	const paper = ["manga", "books", "comics", "albums"].includes(k);
	for (let j = 0; j < a.length; j++) {
		const u = j / ctx.sampleRate;
		a[j] =
			(Math.random() - 0.5) *
				(paper
					? Math.sin(u * 6.54) * 0.16
					: Math.exp(-u * (k === "games" ? 140 : 55)) * 0.58) +
			(k === "tv" ? Math.sin(u * 520) * Math.exp(-u * 18) * 0.2 : 0);
	}
	s.buffer = b;
	filter.frequency.value = paper ? 2400 : k === "tv" ? 820 : 3400;
	s.connect(filter).connect(master);
	s.start(t);
}
