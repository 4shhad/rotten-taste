import { environments } from "./environment";
import type { Lighting } from "./useEnvironment";
import {
	memo,
	useEffect,
	useRef,
	useState,
	useLayoutEffect,
	type CSSProperties,
	type ReactNode,
} from "react";
import { Cover, Source } from "./Browse";
import type { Item } from "./schema";
import { useTVSpin } from "./tv-spin";
import "./video-shop.css";
import MovieAisle from "./MovieAisle";

const seed = (s: string) =>
	Array.from(s).reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
const Case = memo(function Case({
	movie,
	rank,
	inspect = false,
}: {
	movie: Item;
	rank: number;
	inspect?: boolean;
}) {
	const n = seed(movie.id);
	const small = movie.cover.startsWith("https://image.tmdb.org/t/p/w342/");
	const item =
		small && !inspect
			? { ...movie, cover: movie.cover.replace("/w342/", "/w185/") }
			: movie;
	return (
		<span
			className="dvd"
			style={
				{
					"--shell": [
						"#191918",
						"#151416",
						"#28292c",
						"#171614",
						"#363439",
						"#232936",
						"#8f9293",
					][n % 7],
					"--shine": (n % 4) * 33.333 + "%",
					"--fade": [0.01, 0.108, 0.018, 0.04, 0.065][n % 5],
					"--gloss": 0.16 + ((n >>> 3) % 9) * 0.035,
					"--glint": (n % 13) + 4 + "%",
				} as CSSProperties
			}
		>
			<span className="dvdSpine">{movie.title}</span>
			<span className="dvdEdge" />
			{inspect && (
				<>
					<span className="dvdCap" />
					<span className="dvdFloor" />
				</>
			)}
			<span className="jacket">
				<Cover item={item} priority={rank} />
				{!inspect && <span className="nightJacket" />}
				{n % 4 === 1 && <b className="sticker">TT • {n % 10000}</b>}
			</span>
			{inspect && (
				<span className="dvdBack">
					<b>ROTTEN TASTE VIDEO</b>
					<strong>{movie.title}</strong>
					{movie.year} · {movie.genres}
					<br />
					{movie.creator}
					<span className="blurb">
						{(movie as Item & { overview?: string }).overview?.slice(0, 380) ||
							movie.detail.slice(0, 240)}
					</span>
					<i />
					DVD · {movie.id}
				</span>
			)}
		</span>
	);
});

function Inspect({
	movie,
	close,
	actions,
	rect,
	motion,
}: {
	movie: Item;
	close: () => void;
	actions: ReactNode;
	rect: DOMRect;
	motion: boolean;
}) {
	const dialog = useRef<HTMLDialogElement>(null);
	const [back, flip] = useState(false);
	useLayoutEffect(() => {
		const node = dialog.current;
		if (!node) return;
		node.showModal();
		const dvd = node.querySelector("button.turncase");
		if (dvd && motion) {
			const to = dvd.getBoundingClientRect();
			dvd.animate(
				[
					{
						transform:
							"translate(" +
							(rect.x + rect.width / 2 - to.x - to.width / 2) +
							"px," +
							(rect.y + rect.height / 2 - to.y - to.height / 2) +
							"px) scale(" +
							rect.width / to.width +
							") rotateY(23deg)",
					},
					{ transform: "none" },
				],
				{ duration: 290, easing: "cubic-bezier(.17,.73,.28,1)" },
			);
		}
		return () => node.close();
	}, [motion, rect]);
	return (
		<dialog
			ref={dialog}
			className="inspection"
			aria-label={movie.title}
			onCancel={close}
		>
			<button type="button" className="putback" onClick={close}>
				Return to shelf ×
			</button>
			<button
				type="button"
				aria-label="Turn DVD over"
				className={"turncase" + (back ? " flipped" : "")}
				onClick={() => flip(!back)}
			>
				<Case movie={movie} rank={0} inspect />
			</button>
			<small>Tap the case to turn it over</small>
			<h2>{movie.title}</h2>
			<p>
				{[movie.year, movie.genres, movie.creator].filter(Boolean).join(" · ")}{" "}
				<Source i={movie} />
			</p>
			{actions}
		</dialog>
	);
}

// Blender coordinates in metres, local browser geometry in millimetres.
// Project the case rail, its lip and the sleeves through the baked 25 mm lens.
const ca = Math.cos(0.48),
	sa = Math.sin(0.48),
	ct = Math.cos(0.11),
	st = Math.sin(0.11);
function project(t: number, d: number, z: number, lean = 0) {
	const forward = 1.19 + t * sa + d * ca,
		up = z - 1.47;
	const axis = (x: number, y: number, h: number, w = 0) => {
		const depth = y * ct - h * st;
		return [1125 * x, -1125 * (y * st + h * ct), w - depth, depth];
	};
	const c = Math.cos(lean),
		s = Math.sin(lean);
	return (
		"matrix3d(" +
		[
			...axis(ca * 0.001, sa * 0.001, 0),
			...axis(sa * s * 0.001, -ca * s * 0.001, -c * 0.001),
			...axis(sa * c * 0.001, -ca * c * 0.001, s * 0.001),
			...axis(t * ca - d * sa, forward, up, 1),
		].join(",") +
		")"
	);
}
function edge(x: number, d: number, z: number) {
	const slope = x / 1125;
	return (
		(slope * ((1.19 + d * ca) * ct - (z - 1.47) * st) + d * sa) /
		(ca - slope * sa * ct)
	);
}
// Camera-space crops from the two dimmed Blender light passes. Keep them
// behind the interactive cases and cast a softer shadow across the sleeves.
function Ballast({ scale, light }: { scale: number; light: Lighting }) {
	const lights = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const root = lights.current;
		if (!root) return;
		const reduce = matchMedia("(prefers-reduced-motion: reduce)");
		const timers = [0, 0, 0];
		const active = new Set<Animation>();
		const testing =
			["localhost", "127.0.0.1"].includes(location.hostname) &&
			new URLSearchParams(location.search).get("lamps") === "1";
		// Milliseconds and dim-pass opacity. Short steps follow the reference's
		// uneven restrikes, separated here by longer periods of steady light.
		const tube = [
			[
				[0, 0],
				[60, 1],
				[194, 0.98],
				[259, 0.16],
				[339, 0.83],
				[424, 0.69],
				[545, 0],
			],
			[
				[0, 0],
				[53, 0.97],
				[163, 1],
				[219, 0.22],
				[290, 0.68],
				[350, 0.37],
				[434, 0.96],
				[536, 0.89],
				[705, 0],
			],
			[
				[0, 0],
				[68, 0.49],
				[137, 0.2],
				[206, 0.38],
				[327, 0],
			],
			[
				[0, 0],
				[80, 1],
				[252, 0.96],
				[338, 0.68],
				[590, 0.8],
				[776, 0.65],
				[875, 0.88],
				[1090, 0],
			],
		];
		const neon = [
			[
				[0, 0],
				[64, 1],
				[271, 1],
				[345, 0.25],
				[446, 0.76],
				[535, 0.69],
				[710, 0],
			],
			[
				[0, 0],
				[75, 0.98],
				[238, 1],
				[402, 0.82],
				[504, 0.93],
				[780, 0],
			],
		];

		const pulse = (index: number, first = false) => {
			const lamp = root.children[index];
			if (
				document.hidden ||
				reduce.matches ||
				lamp?.getAnimations().length ||
				!(index === 0
					? lamp?.querySelector<HTMLImageElement>("img[src]")?.naturalWidth
					: (lamp as HTMLImageElement)?.naturalWidth)
			)
				return;
			const roll = Math.random();
			const pattern = index
				? neon[roll < 0.62 ? 0 : 1]
				: tube[
						first ? 0 : roll < 0.41 ? 0 : roll < 0.72 ? 1 : roll < 0.9 ? 2 : 3
					];
			const length = pattern[pattern.length - 1][0];
			const duration = length * (0.92 + Math.random() * 0.22);

			const frames = pattern.map(([ms, opacity]) => ({
				offset: ms / length,
				opacity,
				easing: "ease-in-out",
			}));
			for (const target of [
				lamp,
				root.parentElement?.querySelectorAll(".spill")[index],
			]) {
				if (!target) continue;
				const animation = target.animate(frames, { duration });
				active.add(animation);
				animation.onfinish = () => active.delete(animation);
			}
		};
		// Independent draws let the neon tubes occasionally dip together.
		const schedule = (index: number, first = false) => {
			const [min, spread] =
				index === 0
					? first
						? [1850, 1600]
						: [6700, 8200]
					: first
						? [4600, 7400]
						: [14800, 13600];
			timers[index] = window.setTimeout(
				() => {
					pulse(index, first);
					schedule(index);
				},
				min + Math.random() * spread,
			);
		};
		const stop = () => {
			for (const timer of timers) window.clearTimeout(timer);
			for (const animation of active) animation.cancel();
			active.clear();
		};
		const restart = () => {
			stop();
			if (!testing && !document.hidden && !reduce.matches) {
				schedule(0, true);
				schedule(1, true);
				schedule(2, true);
			}
		};
		const trigger = (e: KeyboardEvent) => {
			if (
				e.repeat ||
				e.altKey ||
				e.ctrlKey ||
				e.metaKey ||
				(e.target instanceof Element &&
					e.target.closest("input,textarea,select,[contenteditable]"))
			)
				return;
			if (e.code === "KeyT") pulse(0, true);
			if (e.code === "KeyN") pulse(1);
			if (e.code === "KeyO") pulse(2);
		};
		restart();
		if (testing) window.addEventListener("keydown", trigger);
		document.addEventListener("visibilitychange", restart);
		reduce.addEventListener("change", restart);
		return () => {
			stop();
			window.removeEventListener("keydown", trigger);
			document.removeEventListener("visibilitychange", restart);
			reduce.removeEventListener("change", restart);
		};
	}, []);
	return (
		<div
			className="ballast"
			ref={lights}
			style={{ transform: "scale(" + scale + ")" }}
			aria-hidden="true"
		>
			<div className="rightBank">
				<img
					src={
						light.both || light.phase === "day"
							? environments.movies.day.dip
							: undefined
					}
					alt=""
					fetchPriority="low"
				/>
				<img
					className="nightPlate"
					src={
						light.both || light.phase === "night"
							? environments.movies.night.dip
							: undefined
					}
					alt=""
					fetchPriority="low"
				/>
			</div>
			<img
				src="/video-letter.jpg"
				alt=""
				fetchPriority="low"
				width="432"
				height="324"
			/>
			<img
				src="/video-letter-o.jpg"
				alt=""
				fetchPriority="low"
				width="324"
				height="324"
			/>
		</div>
	);
}
type Props = {
	light: Lighting;
	rows: Item[];
	index: number;
	choose: (n: number) => void;
	dropped: number;
	motion: boolean;
	actions: (i: Item) => ReactNode;
	sound: () => void;
};
export default function VideoShop({
	light,
	rows,
	index,
	choose,
	dropped,
	motion,
	actions,
	sound,
}: Props) {
	const stage = useRef<HTMLDivElement>(null);
	motion = motion && !matchMedia("(prefers-reduced-motion: reduce)").matches;
	const [size, resize] = useState({ w: innerWidth, h: innerHeight * 0.72 });
	const [selected, pick] = useState<{ movie: Item; rect: DOMRect } | null>(
		null,
	);
	const origin = useRef({
		x: 0,
		y: 0,
		axis: "",
		target: null as HTMLButtonElement | null,
	});
	useLayoutEffect(() => {
		const node = stage.current;
		if (!node) return;
		const observer = new ResizeObserver(([e]) =>
			resize({ w: e.contentRect.width, h: e.contentRect.height }),
		);
		observer.observe(node);
		return () => observer.disconnect();
	}, []);
	const layers = 3;
	const scale = Math.max(size.w / 2160, size.h / 1080);
	const half = size.w / (2 * scale);
	// Keep the right aisle visible on portrait screens. Pan all camera layers together.
	const pan = Math.min(0, half - 820);
	const levels = [0, 1, 2].map((j) => {
		const z = 1.35 - j * 0.164,
			d = 0.035 - j * 0.062;
		const left = edge(-half - pan, d, z) + [0.024, 0.068, 0.038][j];
		const right = Math.min(0.659, edge(half - pan, d, z));
		return { z, d, left, right };
	});
	const cols = Math.max(
		2,
		Math.floor(Math.min(...levels.map((l) => (l.right - l.left) / 0.142))),
	);
	const max = Math.max(0, Math.ceil(rows.length / layers) - cols);
	const first = Math.max(0, Math.min(max, Math.floor(index / layers)));
	const { drive, controls } = useTVSpin(
		stage,
		selected ? "" : "rent" + cols,
		first,
		max + 1,
		dropped / layers,
		(n) => choose(n * layers),
	);
	const offset = motion ? drive.offset : 0;
	const start = Math.max(0, first - (drive.speed < -4 ? 5 : 2));
	const stop = Math.min(
		rows.length,
		(first + cols + (drive.speed > 4 ? 5 : 2)) * layers,
	);
	const open = (movie: Item, target: HTMLElement) => {
		controls.current.stop();
		sound();
		pick({ movie, rect: target.getBoundingClientRect() });
	};
	const move = (x: number, y: number) => {
		const o = origin.current;
		if (!o.axis && Math.max(Math.abs(x - o.x), Math.abs(y - o.y)) > 6)
			o.axis = Math.abs(x - o.x) > Math.abs(y - o.y) ? "x" : "y";
		return o.axis === "y" ? o.x + y - o.y : x;
	};
	return (
		<>
			<div
				className="storeFloor"
				style={{ "--pan": pan * scale + "px" } as CSSProperties}
			>
				<div
					className="rental"
					ref={stage}
					data-column={first}
					data-first={rows[first * layers]?.id}
					role="toolbar"
					aria-label="Rotten Taste Video. Scroll or swipe through DVDs"
					tabIndex={-1}
					onKeyDown={(e) => {
						if (
							![
								"ArrowRight",
								"ArrowLeft",
								"Home",
								"End",
								"PageUp",
								"PageDown",
							].includes(e.key)
						)
							return;
						e.preventDefault();
						controls.current.stop();
						const dest = (
							{
								ArrowRight: first + 1,
								ArrowLeft: first - 1,
								Home: 0,
								End: max,
								PageUp: first - cols,
								PageDown: first + cols,
							} as Record<string, number>
						)[e.key];
						choose(Math.max(0, Math.min(max, dest)) * layers);
						stage.current?.focus({ preventScroll: true });
					}}
					onPointerDown={(e) => {
						if (!e.isPrimary || e.button !== 0) return;
						origin.current = {
							x: e.clientX,
							y: e.clientY,
							axis: "",
							target: (e.target as HTMLElement).closest("button"),
						};
						e.currentTarget.setPointerCapture(e.pointerId);
						controls.current.down(e.clientX);
					}}
					onPointerMove={(e) => {
						if (e.currentTarget.hasPointerCapture(e.pointerId))
							controls.current.move(move(e.clientX, e.clientY));
					}}
					onPointerCancel={() => controls.current.stop()}
					onPointerUp={(e) => {
						if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
						const moved = controls.current.up(move(e.clientX, e.clientY));
						const { target, axis } = origin.current;
						if (moved || axis || !target?.isConnected) return;
						const movie = rows[Number(target.dataset.pos)];
						if (movie && target.dataset.movie === movie.id) open(movie, target);
					}}
				>
					<MovieAisle
						light={light}
						scale={scale}
						motion={motion && !selected}
					/>
					{motion && !selected && <Ballast light={light} scale={scale} />}
					<div
						className="sightline"
						style={{ transform: "scale(" + scale + ")" }}
					>
						{levels.map(({ d, z, left }, row) => {
							const base = left;
							const tilt = [0.21, 0.25, 0.22][row];
							const lip = project(-1.305, d - 0.024, z + 0.023);
							return (
								<div className="basket" key={z}>
									<div
										className="dvdRow"
										style={{
											width: 1965,
											transform: project(
												-1.305,
												d + 0.19 * Math.sin(tilt),
												z + 0.19 * Math.cos(tilt) + 0.003,
												tilt,
											),
										}}
									>
										<div
											className="rackSlide"
											style={{
												transform: "translateX(" + -offset * 142 + "px)",
											}}
										>
											{Array.from(
												{ length: Math.ceil(stop / layers) - start },
												(_, k) => {
													const col = start + k,
														i = col * layers + row,
														m = rows[i];
													if (!m) return null;
													const n = seed(m.id),
														x = col - first,
														visible = x >= 0 && x < cols;
													const gap = (n % 11) - 5;
													// Roll around the far post instead of cutting through the right edge.
													const u =
														(base + 1.305) * 1000 + (x - offset) * 142 + gap;
													const wrap = Math.max(
														0,
														Math.min(1, (u - 1828) / 135),
													);
													return (
														<button
															type="button"
															key={m.id}
															data-pos={i}
															data-movie={m.id}
															aria-label={m.title}
															tabIndex={visible ? 0 : -1}
															onClick={(e) => {
																if (!e.detail) open(m, e.currentTarget);
															}}
															className="rentalCase"
															style={
																{
																	left: (base + 1.305) * 1000 + x * 142 + gap,
																	transformOrigin: wrap
																		? "left center"
																		: undefined,
																	transform:
																		"rotate(" +
																		((n % 19) - 9) * 0.28 +
																		"deg) rotateY(" +
																		(((n % 15) - 7) * 0.8 + wrap * 77) +
																		"deg) rotateX(" +
																		((n % 9) - 4) * 0.7 +
																		"deg)",
																	// Project the left lamp onto moving cases, with less light on lower rows.
																	"--left-light":
																		Math.max(0, 1 - ((u - 700) / 480) ** 2) **
																			2 *
																		[0.12, 0.062, 0.022][row],
																	"--shine": (n % 4) * 33.333 + "%",
																	"--shadow": (n % 7) * 0.018 + 0.1,
																} as CSSProperties
															}
														>
															<Case
																movie={m}
																rank={
																	visible
																		? 1 +
																			Math.floor(Math.abs(x - cols * 0.5) / 2)
																		: 8
																}
															/>
														</button>
													);
												},
											)}
										</div>
									</div>
									<div className="basketLip" style={{ transform: lip }} />
								</div>
							);
						})}
						<div className="spill tubeShade" />
						<div className="spill letterShade" />
						<div className="spill oShade" />
					</div>
				</div>
			</div>
			{selected && (
				<Inspect
					{...selected}
					motion={motion}
					actions={actions(
						rows.find((i) => i.id === selected.movie.id) || selected.movie,
					)}
					close={() => pick(null)}
				/>
			)}
		</>
	);
}
