import { useMangaSound } from "./useMangaSound";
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
import { MangaStory } from "./MangaStory";
import "./manga-shop.css";

const seed = (s: string) =>
	Array.from(s).reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

const Volume = memo(function Volume({
	item,
	rank,
	coast = false,
}: {
	item: Item;
	rank: number;
	coast?: boolean;
}) {
	const n = seed(item.id);
	return (
		<span
			className="tankobon"
			style={
				{
					"--depth": 13 + (n % 11) + "px",
					"--tint": ["#cdbc9f", "#f1e7d6", "#d9cdae", "#ebe1cb"][n % 4],
					"--gleam": 8 + (n % 58) + "%",
				} as CSSProperties
			}
		>
			<span className="mangaLeaves" />
			<span className="mangaHead" />
			<span className="mangaCover">
				<Cover item={item} priority={rank} coast={coast} />
				{n % 17 === 4 && <small className="usedLabel">古本</small>}
			</span>
		</span>
	);
});
function Inspect({
	item,
	close,
	actions,
	rect,
	motion,
}: {
	item: Item;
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
		const book = node.querySelector("button.openVolume");
		if (book && motion) {
			const to = book.getBoundingClientRect();
			book.animate(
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
			className="mangaInspect"
			aria-label={item.title}
			onCancel={close}
		>
			<button type="button" className="putback" onClick={close}>
				Return to shelf ×
			</button>
			<button
				type="button"
				aria-label="Open or close volume"
				aria-expanded={back}
				className={"openVolume" + (back ? " flipped" : "")}
				onClick={() => flip(!back)}
			>
				<span className="insideVolume">
					<b>{item.title}</b>
					{item.creator}
					<br />
					{item.year}
				</span>
				<Volume item={item} rank={0} />
			</button>
			<small>Tap the cover to open or close</small>
			<h2>{item.title}</h2>
			<p>
				{[item.year, item.genres, item.creator].filter(Boolean).join(" · ")}{" "}
				<Source i={item} />
			</p>
			{actions}
		</dialog>
	);
}

// Blender coordinates in metres, local browser geometry in millimetres.
// Project the shelf and dust jackets through the baked 25 mm lens.
const ca = Math.cos(0.48),
	sa = Math.sin(0.48),
	ct = Math.cos(0.11),
	st = Math.sin(0.11);
function project(t: number, d: number, z: number, lean = 0) {
	const forward = 1.19 + t * sa + d * ca,
		up = z - 1.56;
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
		(slope * ((1.19 + d * ca) * ct - (z - 1.56) * st) + d * sa) /
		(ca - slope * sa * ct)
	);
}
type Props = {
	rows: Item[];
	index: number;
	choose: (n: number) => void;
	dropped: number;
	motion: boolean;
	actions: (i: Item) => ReactNode;
	sound: () => void;
};
export default function MangaShop({
	rows,
	index,
	choose,
	dropped,
	motion,
	actions,
	sound,
}: Props) {
	useMangaSound();
	const stage = useRef<HTMLDivElement>(null);
	const [preference] = useState(() =>
		matchMedia("(prefers-reduced-motion: reduce)"),
	);
	const [reduced, setReduced] = useState(preference.matches);
	useEffect(() => {
		const update = () => setReduced(preference.matches);
		preference.addEventListener("change", update);
		update();
		return () => preference.removeEventListener("change", update);
	}, [preference]);
	motion = motion && !reduced;
	const [size, resize] = useState({ w: innerWidth, h: innerHeight * 0.72 });
	const [selected, pick] = useState<{ item: Item; rect: DOMRect } | null>(null);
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
	const layers = 2;
	const [paused, pause] = useState(false);
	const [hidden, hide] = useState(document.hidden);
	useEffect(() => {
		const change = () => hide(document.hidden);
		document.addEventListener("visibilitychange", change);
		return () => document.removeEventListener("visibilitychange", change);
	}, []);
	const scale = Math.max(size.w / 2160, size.h / 1260);
	const half = size.w / (2 * scale);
	// Keep the left stock station and doorway in the same portrait crop.
	const levels = [0, 1].map((j) => {
		const z = 1.142 - j * 0.22,
			d = 0.008;
		const left = edge(-half, d, z) + 0.022;
		const right = Math.min(0.659, edge(half, d, z));
		return { z, d, left, right };
	});
	const cols = Math.max(
		2,
		Math.floor(Math.min(...levels.map((l) => (l.right - l.left) / 0.137))),
	);
	const max = Math.max(0, Math.ceil(rows.length / layers) - cols);
	const first = Math.max(0, Math.min(max, Math.floor(index / layers)));
	const { drive, controls } = useTVSpin(
		stage,
		selected ? "" : "books" + cols,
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
	const open = (item: Item, target: HTMLElement) => {
		controls.current.stop();
		sound();
		pick({ item, rect: target.getBoundingClientRect() });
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
				className="mangaFloor"
				style={
					{
						"--axis": 540 * scale + "px",
					} as CSSProperties
				}
			>
				<div
					className="mangaRail"
					data-moving={drive.active}
					ref={stage}
					data-column={first}
					data-first={rows[first * layers]?.id}
					role="toolbar"
					aria-label="Scroll or swipe to browse manga"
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
						const item = rows[Number(target.dataset.pos)];
						if (item && target.dataset.item === item.id) open(item, target);
					}}
				>
					<div
						className="mangaView"
						style={{ transform: "scale(" + scale + ")" }}
					>
						{motion && <MangaStory stopped={paused || hidden || !!selected} />}
						<div
							className="shopBreeze"
							aria-hidden="true"
							data-stop={paused || hidden || !!selected || !motion}
						>
							<i />
							<i />
							<i />
							<span className="noren">
								<b />
								<b />
								<b />
								<b />
							</span>
						</div>
						{levels.map(({ d, z, left }, row) => {
							const tilt = 0.135;
							return (
								<div
									key={z}
									className="bookRail"
									style={{
										transform: project(
											-1.305,
											d + 0.184 * Math.sin(tilt),
											z + 0.184 * Math.cos(tilt),
											tilt,
										),
									}}
								>
									<div
										className="bookRun"
										style={{ transform: "translateX(" + -offset * 137 + "px)" }}
									>
										{Array.from(
											{ length: Math.ceil(stop / layers) - start },
											(_, k) => {
												const col = start + k,
													i = col * layers + row,
													item = rows[i];
												if (!item) return null;
												const n = seed(item.id),
													x = col - first,
													visible = x >= 0 && x < cols;
												return (
													<button
														type="button"
														className="shelfVolume"
														key={item.id}
														data-pos={i}
														data-item={item.id}
														aria-label={item.title}
														tabIndex={visible ? 0 : -1}
														onClick={(e) => {
															if (!e.detail) open(item, e.currentTarget);
														}}
														style={{
															left: (left + 1.305) * 1000 + x * 137 + (n % 5),
															transform:
																"rotate(" +
																((n % 11) - 5) * 0.16 +
																"deg) scaleY(" +
																(1 - (n % 5) * 0.008) +
																")",
														}}
													>
														<Volume
															item={item}
															rank={visible ? (x < 3 ? 1 : 2) : 8}
															coast={!visible && Math.abs(drive.speed) > 5}
														/>
													</button>
												);
											},
										)}
									</div>
								</div>
							);
						})}
					</div>
				</div>
				{motion && (
					<button
						type="button"
						className="windControl"
						aria-pressed={paused}
						onClick={() => pause(!paused)}
					>
						{paused ? "Resume motion" : "Pause motion"}
					</button>
				)}
			</div>
			{selected && (
				<Inspect
					{...selected}
					motion={motion}
					actions={actions(
						rows.find((i) => i.id === selected.item.id) || selected.item,
					)}
					close={() => pick(null)}
				/>
			)}
		</>
	);
}
