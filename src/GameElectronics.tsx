import { memo, useEffect, useRef } from "react";

type Surface = CanvasRenderingContext2D;
function block(
	c: Surface,
	color: string,
	x: number,
	y: number,
	w: number,
	h: number,
) {
	c.fillStyle = color;
	c.fillRect(Math.round(x), Math.round(y), w, h);
}
function caption(
	c: Surface,
	text: string,
	x: number,
	y: number,
	size: number,
	color: string,
) {
	c.font = `italic 900 ${size}px Arial,sans-serif`;
	c.textAlign = "center";
	c.fillStyle = "#201638";
	c.fillText(text, x + 1, y + 2);
	c.fillStyle = color;
	c.fillText(text, x, y);
}

// Original 128 × 96 attract reel. Jump trajectories are tied to the same
// world coordinates as the crates so every landing clears its obstacle.
function runner(c: Surface, t: number) {
	const road = t * 42;
	block(c, "#386dc0", 0, 0, 128, 96);
	block(c, "#7bc7d9", 0, 41, 128, 40);
	block(c, "#ffdda1", 83, 14, 15, 15);
	for (let k = 0; k < 4; k++) {
		const x = k * 43 - ((road * 0.14) % 43);
		block(c, "#eedee2", x, 26, 24, 3);
		block(c, "#eedee2", x + 6, 23, 10, 3);
		for (let j = 0; j < 10; j++)
			block(c, "#626baf", x + j * 2, 42 + j * 3, 4, 33);
	}
	for (let k = 0; k < 14; k++) {
		const x = k * 12 - ((road * 0.46) % 12);
		block(c, "#154e64", x, 62, 13, 14);
		block(c, "#318979", x + 2, 58, 9, 12);
	}
	block(c, "#2b192e", 0, 75, 128, 21);
	block(c, "#ffbf68", 0, 75, 128, 4);
	for (let k = 0; k < 10; k++)
		block(c, "#ad5356", k * 16 - (road % 16), 80, 13, 5);
	const stride = 87,
		phase = road % stride;
	const rise = Math.max(0, 1 - ((phase - 46) / 24) ** 2);
	for (let k = 0; k < 3; k++) {
		const x = 78 + k * stride - phase;
		block(c, "#51203f", x, 60, 14, 15);
		block(c, "#e36037", x + 1, 61, 12, 13);
		for (let j = 0; j < 5; j++)
			block(c, "#ffc060", x + 2 * j + 1, 62 + j * 2, 3, 2);
		if (x > 31) {
			block(c, "#ffdf54", x + 5, 33 + 2 * Math.sin(t * 6), 5, 8);
			block(c, "#fff6bf", x + 6, 34 + 2 * Math.sin(t * 6), 2, 5);
		}
	}
	const y = 55 - 31 * rise,
		step = Math.sin(t * 22) > 0 ? 3 : -2;
	block(c, "#212045", 30, y, 13, 10);
	block(c, "#ffc589", 33, y + 3, 11, 7);
	block(c, "#241931", 41, y + 4, 2, 4);
	block(c, "#fc493b", 29, y - 1, 14, 4);
	block(c, "#fecc32", 31, y + 10, 10, 7);
	block(c, "#ff4536", 20, y + 9, 15, 3);
	block(c, "#251d37", 31 + step, y + 17, 6, 3);
	block(c, "#251d37", 38 - step, y + 17, 6, 3);
	caption(
		c,
		String(100 + Math.floor((road + 41) / stride) * 50).padStart(6, "0"),
		24,
		11,
		10,
		"#fff8cf",
	);
}

// A fictional period shop commercial, with a rotating cartridge reveal,
// gameplay cutaway and animated end slate. No archive footage or audio.
function spot(c: Surface, seconds: number) {
	const t = seconds % 12;
	if (t >= 4 && t < 8) {
		runner(c, t * 1.6);
		caption(c, "HIGH SPEED!", 64, 27 + 3 * Math.sin(t * 6), 16, "#fff29d");
		return;
	}
	block(c, "#261951", 0, 0, 128, 96);
	for (let k = 0; k < 40; k++) {
		const r = (t * 26 + k * 11) % 85;
		block(
			c,
			k % 2 ? "#df79be" : "#84d3ec",
			64 + r * Math.sin(k * 4),
			48 + r * Math.cos(k * 4),
			2,
			2,
		);
	}
	if (t < 4) {
		c.save();
		c.translate(64, 45);
		c.rotate(0.25 * Math.sin(t * 4));
		const scale = Math.min(1, t * 2);
		c.scale(scale, scale);
		block(c, "#a6a5b7", -26, -29, 52, 57);
		block(c, "#282345", -23, -26, 46, 41);
		block(c, "#cd314e", -20, -23, 40, 32);
		caption(c, "X", 0, 5, 34, "#fcdc62");
		for (let j = 0; j < 8; j++) block(c, "#474069", -20 + 5 * j, 20, 3, 6);
		c.restore();
		caption(c, "POWER UP!", 64, Math.max(21, 95 - t * 115), 19, "#fff575");
		caption(c, "16 BIT", 64, 90, 16, "#f4dffd");
	} else {
		for (let k = 0; k < 7; k++)
			block(c, "#bc275e", 0, 54 + ((k * 6 + t * 16) % 42), 128, 2);
		caption(c, "TURBO", Math.max(64, 180 - (t - 8) * 180), 36, 28, "#fff199");
		caption(c, "DASH", Math.min(64, -120 + (t - 8) * 210), 63, 30, "#f99868");
		caption(c, "IN STORES NOW", 64, 85 + Math.sin(t * 5) * 2, 12, "#fff");
	}
}
// A fixed outer pane keeps handling marks stationary over moving phosphors.
function pane(canvas: HTMLCanvasElement, index: number) {
	const c = canvas.getContext("2d"),
		{ width: w, height: h } = canvas;
	if (!c) return;
	c.clearRect(0, 0, w, h);
	let seed = 733 + index;
	const random = () => {
		seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
		return seed / 4294967296;
	};
	for (let j = 0; j < 3; j++) {
		const x = w * (0.09 + 0.79 * random()),
			y = h * (0.15 + 0.72 * random());
		const haze = c.createRadialGradient(x, y, 0, x, y, 0.19 * w);
		haze.addColorStop(0, "#fff3d51a");
		haze.addColorStop(1, "#fff3d500");
		c.fillStyle = haze;
		c.fillRect(0, 0, w, h);
		for (let k = 1; k <= 10; k++) {
			c.beginPath();
			c.ellipse(
				x,
				y,
				k * 0.93,
				k * 1.48,
				j - 0.8,
				0.5 + random(),
				4.7 + random(),
			);
			c.strokeStyle = `rgba(238,229,205,${0.12 * random()})`;
			c.lineWidth = 0.6;
			c.stroke();
		}
	}
	for (let j = 0; j < 150; j++) {
		const x = random() * w,
			y = random() * h;
		c.fillStyle = j % 2 ? "#fff6df40" : "#140f132b";
		c.fillRect(x, y, 1, 0.7);
		if (j % 21 === 0) {
			c.beginPath();
			c.arc(x, y - 72, 72, 1.42, 1.67);
			c.strokeStyle = "#faf5e415";
			c.stroke();
		}
	}
}
// Cache glass, dust, scan lines and edge falloff. Composite in each tiny
// target so scrolling never has to blend dozens of overlapping layers.
function display(canvas: HTMLCanvasElement, index: number) {
	const [, , w, h, angle] = tubes[index];
	const image = document.createElement("canvas");
	image.width = index === 1 ? 208 : 128;
	image.height = index === 1 ? 146 : 96;
	const ctx = image.getContext("2d");
	const lens = document.createElement("canvas");
	lens.width = w;
	lens.height = h;
	pane(lens, index);
	const glass = lens.getContext("2d");
	const out = canvas.getContext("2d");
	if (!ctx || !glass || !out) return null;
	for (let y = 0; y < h; y += 3) block(glass, "#0a152715", 0, y, w, 1);
	const glare = glass.createRadialGradient(
		w * 0.32,
		h * 0.05,
		0,
		w * 0.32,
		h * 0.05,
		w * 0.39,
	);
	glare.addColorStop(0, "#fcf7de47");
	glare.addColorStop(1, "#ffffff00");
	glass.fillStyle = glare;
	glass.fillRect(0, 0, w, h);
	glass.save();
	glass.scale(w, h);
	const shade = glass.createRadialGradient(0.5, 0.5, 0.34, 0.5, 0.5, 0.69);
	shade.addColorStop(0, "#11152300");
	shade.addColorStop(1, "#1115238a");
	glass.fillStyle = shade;
	glass.fillRect(0, 0, 1, 1);
	glass.restore();
	out.translate(canvas.width / 2, canvas.height / 2);
	out.rotate((angle * Math.PI) / 180);
	out.translate(-w / 2, -h / 2);
	out.beginPath();
	out.roundRect(0, 0, w, h, [index === 0 ? 17 : 10]);
	out.clip();
	// Preserve the real lead crossing the monitor in the exposure.
	if (index === 2)
		out.clip(
			new Path2D("M0 0H141Q135 76 95 136H0Z M149 0H198V136H103Q143 76 149 0Z"),
		);
	return {
		ctx,
		copy: () => {
			out.clearRect(0, 0, w, h);
			out.globalAlpha = index === 1 ? 0.87 : 0.78;
			out.drawImage(image, 0, 0, w, h);
			out.globalAlpha = 0.91;
			out.drawImage(lens, 0, 0);
		},
	};
}
function snow(c: Surface, pixels: ImageData, t: number) {
	const data = new Uint32Array(pixels.data.buffer);
	let seed = (Math.random() * 2147483647) | 0;
	const gain = 1 + 0.09 * Math.sin(t * 2);
	for (let y = 0, i = 0; y < pixels.height; y++) {
		const band = (y + Math.floor(t * 26)) % 167;
		const bias = band < 4 ? 16 : 0;
		for (let x = 0; x < pixels.width; x++) {
			seed ^= seed << 13;
			seed ^= seed >>> 17;
			seed ^= seed << 5;
			const n = 25 + (((seed >>> 24) * 0.66 * gain) | 0) + bias;
			data[i++] = 0xff000000 | ((n + 20) << 16) | ((n + 12) << 8) | n;
		}
	}
	c.putImageData(pixels, 0, 0);
}

const lamps = [
	[112, 195, 13, 18],
	[214, 254, 12, 17],
	[293, 295, 11, 16],
	[426, 297, 11, 14],
	[509, 245, 10, 14],
];
const colors = ["#ff6140", "#ffd480", "#57d593", "#75a8ff", "#fd9a39"];
// Positions are in the 940 px right-hand crop of game-shop.py.
const tubes = [
	[239, 358, 160, 113, -2.3],
	[273, 534, 245, 174, 0.3],
	[602, 519, 198, 136, 0.65],
];
export const GameElectronics = memo(function GameElectronics({
	motion,
}: {
	motion: boolean;
}) {
	const rack = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const node = rack.current;
		if (!node) return;
		const screens = Array.from(node.querySelectorAll("canvas"), display);
		const [ad, rf, play] = screens.map((face) => face?.ctx);
		if (!ad || !rf || !play) return;
		const pixels = rf.createImageData(rf.canvas.width, rf.canvas.height);
		const dim = node.querySelector("img");
		const reduced = matchMedia("(prefers-reduced-motion: reduce)");
		const test =
			["localhost", "127.0.0.1"].includes(location.hostname) &&
			new URLSearchParams(location.search).get("lamps") === "1";
		let visible = false,
			timer = 0,
			pulse = 0,
			animation: Animation | undefined;
		const active = () =>
			motion && visible && !reduced.matches && !document.hidden;
		const paint = (t: number) => {
			spot(ad, t);
			snow(rf, pixels, t);
			runner(play, t);
			for (const screen of screens) screen?.copy();
		};
		// Keep the catalogue responsive on software compositors. Drive the
		// paused colour timelines here instead of repainting shadows at 60Hz.
		const aisle = node.closest<HTMLElement>(".gameAisle") ?? node;
		let busyUntil = 0,
			lastColor = 0;
		const browse = () => {
			busyUntil = performance.now() + 390;
		};
		const drag = (e: PointerEvent) => {
			if (e.buttons) browse();
		};
		aisle.addEventListener("wheel", browse, { passive: true });
		aisle.addEventListener("pointermove", drag, { passive: true });
		function tick() {
			if (!active()) return;
			const now = performance.now();
			paint(now / 1000);
			if (now >= busyUntil && now - lastColor > 175) {
				lastColor = now;
				for (const a of bulbs) a.currentTime = now;
			}
			timer = window.setTimeout(tick, now < busyUntil ? 140 : 50);
		}
		function dip() {
			if (
				performance.now() < busyUntil ||
				!active() ||
				!dim?.naturalWidth ||
				animation?.playState === "running"
			)
				return;
			const depth = 0.69 + Math.random() * 0.28;
			const levels =
				Math.random() < 0.65
					? [0, depth, depth * 0.86, 0.26, 0]
					: [0, depth, 0.38, depth * 0.63, 0.17, 0];
			animation = dim.animate(
				levels.map((opacity) => ({ opacity, easing: "ease-in-out" })),
				{ duration: 360 + Math.random() * 360 },
			);
		}
		function schedule(initial = false) {
			pulse = window.setTimeout(
				() => {
					dip();
					schedule();
				},
				initial ? 1900 + Math.random() * 1400 : 5400 + Math.random() * 8400,
			);
		}
		function stop() {
			clearTimeout(timer);
			clearTimeout(pulse);
			animation?.cancel();
		}
		function update() {
			stop();
			if (!active()) return;

			tick();
			if (!test) schedule(true);
		}
		const bulbs = Array.from(node.querySelectorAll("i"), (el, k) => {
			const a = el.animate(
				Array.from({ length: 6 }, (_, j) => ({
					color: colors[(k + j * (k % 2 ? 2 : 1)) % 5],
					opacity: 0.74 + 0.21 * Math.cos((j % 5) * 2.51 + k),
					easing: "ease-in-out",
				})),
				{ duration: 12100 + 1710 * k, iterations: Infinity },
			);
			a.pause();
			a.currentTime = 0;
			return a;
		});
		paint(1.3);
		const trigger = (e: KeyboardEvent) => {
			if (
				e.code === "KeyT" &&
				!e.repeat &&
				!(
					e.target instanceof Element &&
					e.target.closest("input,textarea,select,[contenteditable]")
				)
			)
				dip();
		};
		if (test) window.addEventListener("keydown", trigger);
		const observer = new IntersectionObserver(([e]) => {
			visible = e.isIntersecting;
			update();
		});
		observer.observe(node);
		reduced.addEventListener("change", update);
		document.addEventListener("visibilitychange", update);
		return () => {
			stop();
			for (const a of bulbs) a.cancel();
			observer.disconnect();
			aisle.removeEventListener("wheel", browse);
			aisle.removeEventListener("pointermove", drag);
			document.removeEventListener("visibilitychange", update);
			reduced.removeEventListener("change", update);
			window.removeEventListener("keydown", trigger);
		};
	}, [motion]);
	return (
		<div ref={rack} aria-hidden="true" className="gamePower">
			<img
				className="gameDip"
				src="/game-dip.webp"
				alt=""
				decoding="async"
				fetchPriority="low"
			/>
			{tubes.map(([left, top, width, height]) => (
				<canvas
					key={left}
					className="tubeFace"
					width={width + 12}
					height={height + 12}
					style={{ left: left - 6, top: top - 6 }}
				/>
			))}
			{lamps.map(([x, y, w, h]) => (
				<i
					key={x}
					style={{ left: x - w, top: y - h, width: w * 2, height: h * 2 }}
				/>
			))}
		</div>
	);
});
