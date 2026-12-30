import { useEffect, useRef } from "react";

// Read only a few downsampled pixels. A CORS failure must never affect the actual poster.
function sample(img: HTMLImageElement) {
	const c = document.createElement("canvas");
	c.width = c.height = 6;
	const ctx = c.getContext("2d", { willReadFrequently: true });
	if (!ctx) return;
	try {
		ctx.drawImage(img, 0, 0, 6, 6);
		const d = ctx.getImageData(0, 0, 6, 6).data;
		const rgb = [0, 0, 0];
		for (let i = 0; i < d.length; i++) if (i % 4 !== 3) rgb[i % 4] += d[i] / 36;
		return rgb;
	} catch {
		return;
	}
}

export function ScreenLight({
	active,
	fade,
}: {
	active: boolean;
	fade: number;
}) {
	const layer = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const node = layer.current;
		const screen = node?.parentElement?.querySelector(".tvDisplay");
		if (!node || !screen) return;
		let timer = 0,
			settled = 0,
			disposed = false;
		const cache = new Map<string, number[] | null>();
		function read(img: HTMLImageElement) {
			const url = img.currentSrc;
			if (!url || !img.naturalWidth) return;
			if (cache.has(url)) return cache.get(url);
			if (cache.size >= 64) cache.delete(cache.keys().next().value ?? "");
			const color = sample(img);
			cache.set(url, color ?? null);
			if (
				!color &&
				/^https:\/\/(static\.tvmaze\.com|image\.tmdb\.org)\//.test(url)
			) {
				const copy = new Image();
				copy.crossOrigin = "anonymous";
				copy.onload = () => {
					if (disposed) return;
					cache.set(url, sample(copy) ?? null);
					schedule();
				};
				copy.src = url;
			}
			return color;
		}
		function update() {
			timer = 0;
			if (!screen || !node || document.hidden) return;
			const rect = screen.getBoundingClientRect();
			const colors = [0, 0, 0];
			let area = 0;
			for (const img of screen.querySelectorAll<HTMLImageElement>(
				".cover img",
			)) {
				const box = img.getBoundingClientRect();
				const width =
					Math.min(box.right, rect.right) - Math.max(box.left, rect.left);
				const height =
					Math.min(box.bottom, rect.bottom) - Math.max(box.top, rect.top);
				if (width <= 0 || height <= 0 || !img.naturalWidth) continue;
				if (img.closest("button")?.style.opacity === "0") continue;
				const selected = img.closest('[aria-pressed="true"]');
				const weight = width * height * (selected ? 2 : 1);
				const rgb = read(img) ?? [90, 90, 90];
				area += weight;
				for (let k = 0; k < 3; k++) colors[k] += rgb[k] * weight;
				if (area > rect.width * rect.height * 1.4) break;
			}
			// Balance the warm white UI against the visible art. Keep chroma low.
			const coverage = Math.min(
				0.88,
				area / Math.max(1, rect.width * rect.height),
			);
			const rgb = colors.map((v) => v / Math.max(1, area));
			const lum = 0.21 * rgb[0] + 0.72 * rgb[1] + 0.07 * rgb[2];
			const power = (1 - coverage) * 0.94 + (coverage * lum) / 255;
			const tint = [194, 222, 255].map((v, k) =>
				Math.round(v * power + (rgb[k] - lum) * coverage * 0.55),
			);
			node.style.backgroundColor = `rgb(${tint.join(",")})`;
		}
		function schedule() {
			if (disposed) return;
			if (!timer) timer = window.setTimeout(update, 180);
			// Resample once the spiral intro or momentum has settled.
			clearTimeout(settled);
			settled = window.setTimeout(update, 1850);
		}
		const observer = new MutationObserver(schedule);
		observer.observe(screen, {
			subtree: true,
			childList: true,
			attributes: true,
			attributeFilter: ["aria-pressed", "src"],
		});
		screen.addEventListener("load", schedule, true);
		screen.addEventListener("scroll", schedule);
		document.addEventListener("visibilitychange", schedule);
		schedule();
		return () => {
			disposed = true;

			clearTimeout(timer);
			clearTimeout(settled);
			observer.disconnect();
			screen.removeEventListener("load", schedule, true);
			screen.removeEventListener("scroll", schedule);
			document.removeEventListener("visibilitychange", schedule);
		};
	}, []);
	return (
		<div
			className="tvSpill"
			aria-hidden="true"
			ref={layer}
			style={{
				opacity: active ? 1 : 0,
				transitionDuration: `900ms, ${fade}ms`,
			}}
		>
			<img alt="" src="/tv-spill.webp" />
		</div>
	);
}
