import { environments } from "./environment";
import type { Lighting } from "./useEnvironment";
import { memo, useEffect, useRef, useState } from "react";

// Pixel coordinates on the 2160 x 1080 shop camera. The cigarette end
// projects to (1632.77, 768.38), just below the foreground rewind placard.
export default memo(function MovieAisle({
	light,
	scale,
	motion,
}: {
	light: Lighting;
	scale: number;
	motion: boolean;
}) {
	const smoke = useRef<HTMLCanvasElement>(null);
	const [ready, show] = useState(false);
	const [breath, enable] = useState(false);
	useEffect(() => {
		const canvas = smoke.current;
		const ctx = canvas?.getContext("2d");
		if (!canvas || !ctx || !ready || !motion) return;
		const reduce = matchMedia("(prefers-reduced-motion: reduce)");
		const poses = canvas.parentElement?.querySelectorAll(".coatPose");
		if (!poses) return;
		let timer = 0,
			visible = true;
		let animations: Animation[] = [];
		const breathe = () => {
			if (!breath) return;
			const duration = 4200 + Math.random() * 1800;
			animations = Array.from(poses, (img, i) =>
				img.animate(
					[
						{ opacity: 1 - i },
						{ opacity: i, offset: 0.41 },
						{ opacity: 1 - i },
					],
					{ duration, easing: "ease-in-out" },
				),
			);
			animations[0].onfinish = breathe;
		};
		const phase = Math.random() * 80;
		const draw = () => {
			const t = performance.now() / 1000 + phase;
			ctx.clearRect(0, 0, 192, 220);
			ctx.save();
			// Smoke is behind the small hanging sign.
			ctx.beginPath();
			ctx.rect(0, 0, 192, 220);
			ctx.moveTo(22, 7);
			ctx.lineTo(94, 8);
			ctx.lineTo(82, 129);
			ctx.lineTo(11, 132);
			ctx.closePath();
			ctx.clip("evenodd");
			ctx.lineCap = "round";
			for (let k = 0; k < 5; k++) {
				ctx.beginPath();
				ctx.moveTo(106, 210);
				for (let y = 2; y <= 202; y += 2) {
					const u = y / 202;
					const a = t - y * 0.03;
					// Slow air drift and scattered light above the darker shelf trim.
					const drift = 4 * Math.sin(0.58 * a + 1.4 * Math.sin(0.37 * t));
					const scatter = 1 + 0.23 * Math.exp(-(((u - 0.38) / 0.25) ** 2));
					const x =
						106 +
						(11 + drift) * (1 - Math.exp(-8 * u)) +
						u * (13 + 16 * Math.sin(0.54 * a)) +
						Math.sqrt(u) *
							(12 * Math.sin(1.74 * a + u * 3) +
								8 * Math.cos(2.5 * a + k * 0.31)) +
						(k - 2) * u * 6;
					ctx.lineTo(x, 210 - y);
					if (y % 8 === 0) {
						ctx.lineWidth = 1.15 + u * (k === 0 ? 30 : 10);
						ctx.strokeStyle =
							"rgba(217,231,218," +
							scatter *
								(1 - u) ** 1.55 *
								(0.137 + 0.024 * Math.sin(a * 2.2 + k * 0.8)) +
							")";
						ctx.stroke();
						ctx.beginPath();
						ctx.moveTo(x, 210 - y);
					}
				}
			}
			ctx.restore();
			const glow =
				0.65 +
				0.18 * Math.max(0, Math.sin(t * 0.91) + 0.14 * Math.cos(t * 2)) ** 5;
			const g = ctx.createRadialGradient(106, 210, 0, 106, 210, 5);
			g.addColorStop(0, "rgba(255,171,88," + glow + ")");
			g.addColorStop(0.41, "rgba(238,79,36,.72)");
			g.addColorStop(1, "rgba(233,63,24,0)");
			ctx.fillStyle = g;
			ctx.fillRect(101, 205, 10, 10);
			timer = window.setTimeout(draw, 60);
		};
		const restart = () => {
			clearTimeout(timer);
			for (const a of animations) a.cancel();
			ctx.clearRect(0, 0, 192, 220);
			if (!reduce.matches && visible && !document.hidden) {
				draw();
				breathe();
			}
		};
		const watch = new IntersectionObserver(([entry]) => {
			visible = entry.isIntersecting;
			restart();
		});
		watch.observe(canvas);
		document.addEventListener("visibilitychange", restart);
		reduce.addEventListener("change", restart);
		return () => {
			visible = false;
			watch.disconnect();
			document.removeEventListener("visibilitychange", restart);
			reduce.removeEventListener("change", restart);
			restart();
		};
	}, [ready, breath, motion]);
	return (
		<div
			aria-hidden="true"
			className="movieGuest"
			style={{ transform: "scale(" + scale + ")" }}
		>
			{[0, 1].map((i) =>
				i === 0 || (ready && motion) ? (
					<div key={i} className="coatPose">
						{(["day", "night"] as const).map((time) => (
							<img
								key={time}
								className={time === "night" ? "nightPlate" : "dayPlate"}
								src={
									light.both || light.phase === time
										? environments.movies[time][i ? "inhale" : "rest"]
										: undefined
								}
								alt=""
								decoding="async"
								fetchPriority="low"
								onLoad={() => (i ? enable(true) : show(true))}
							/>
						))}
					</div>
				) : null,
			)}
			<canvas width="192" height="220" ref={smoke} />
		</div>
	);
});
