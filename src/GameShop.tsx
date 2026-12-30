import {
	memo,
	useLayoutEffect,
	useRef,
	useState,
	type ReactNode,
	type CSSProperties,
} from "react";
import { Cover, Source } from "./Browse";
import { Dialog } from "./Editor";
import type { Item } from "./schema";
import { useTVSpin } from "./tv-spin";
import "./game-shop.css";
import { GameElectronics } from "./GameElectronics";

// Project millimetres along the three ledges in game-shop.py, into the
// 2160 x 1260 exposure. One compositor translation per row during motion.
const focal = 1450,
	principalX = 1000,
	principalY = 552;
const pitch = 151;
const cos = 1 / Math.hypot(1, 0.54),
	sin = 0.54 * cos;
const levels = [
	{ base: 1535, d: 57 },
	{ base: 1300, d: 0 },
	{ base: 1063, d: -66 },
];
function projection({ base, d }: (typeof levels)[number]) {
	const x = -655 - d * sin,
		y = 1033 + d * cos;
	return (
		"matrix3d(" +
		[
			focal * cos + principalX * sin,
			principalY * sin,
			0,
			sin,
			0,
			focal,
			0,
			0,
			0,
			0,
			1,
			0,
			principalX * y + focal * x,
			principalY * y + focal * (1535 - base - 226),
			0,
			y,
		].join(",") +
		")"
	);
}
// RAWG exposes landscape artwork. These are custom shop inserts. Never
// infer a console from the genre, shelf position or a user's notes.
const formats = [
	{ match: /^PlayStation [345]$/, shell: "#154677", width: 135, height: 171 },
	{
		match: /^Xbox (One|Series S\/X|360)$/,
		shell: "#427615",
		width: 135,
		height: 179,
	},
	{ match: /^Nintendo Switch$/, shell: "#ccc8b8", width: 105, height: 170 },
	{ match: /^(PC|Linux|macOS)$/, shell: "#342d24", width: 140, height: 206 },
	{
		match: /^(Nintendo (3DS|DS)|PSP|PS Vita|Game Boy.*)$/,
		shell: "#c0bfb5",
		width: 131,
		height: 123,
	},
	{
		match: /^(NES|SNES|Nintendo 64|Genesis|Game Boy)$/,
		shell: "#55534d",
		width: 135,
		height: 126,
	},
	{
		match: /^(PlayStation|Dreamcast)$/,
		shell: "#464845",
		width: 137,
		height: 125,
	},
	{
		match: /^(PlayStation 2|Wii|Wii U|GameCube|Xbox)$/,
		shell: "#282528",
		width: 135,
		height: 190,
	},
];
function packaging(game: Item, row: number) {
	const labels = game.source === "RAWG" ? game.detail.split(", ") : [];
	const order = [
		[0, 6, 7, 4, 1, 2, 3, 5],
		[1, 7, 5, 2, 3, 0, 4, 6],
		[2, 4, 5, 6, 3, 7, 1, 0],
	][row];
	for (const k of order) {
		const platform = labels.find((n) => formats[k].match.test(n));
		if (platform) return { ...formats[k], platform, k };
	}
	return { shell: "#25262a", width: 133, height: 185, k: -1, platform: "" };
}
const Pack = memo(function Pack({
	game,
	rank,
	row,
}: {
	game: Item;
	rank: number;
	row: number;
}) {
	const hash = Array.from(game.id).reduce(
		(n, c) => (31 * n + c.charCodeAt(0)) >>> 0,
		0,
	);
	const { width, height, shell, platform, k } = packaging(game, row);
	const longest = Math.max(
		...game.title.split(/[\s-]+/).map((word) => word.length),
	);
	const size = Math.max(
		10,
		Math.min(
			game.title.length > 27 ? 13 : game.title.length > 15 ? 16 : 21,
			(width - 16) / (longest * 0.74),
		),
	);
	const style = {
		"--shell": shell,
		"--wear": ((hash % 4) * 100) / 3 + "%",
		"--gloss": k === 3 ? 0.07 : 0.16 + (hash % 8) * 0.035,
		"--lean": (hash % 11 === 3 ? -4.3 : ((hash % 23) - 11) * 0.117) + "deg",
		"--shift": ((hash >> 5) % 9) + "px",
		"--thick": (k === 3 ? 13 : k === 2 ? 5 : 8) + "px",
		width,
		height: height + (hash % 4),
	} as CSSProperties;
	return (
		<span
			className="gamePack"
			style={style}
			data-format={k}
			data-print={(hash >>> 4) % 5}
		>
			<span className="hinge" aria-hidden="true">
				{game.title}
			</span>
			<span className="insert">
				{platform && <b>{platform}</b>}
				<Cover item={game} priority={rank} />
				<strong style={{ fontSize: size }}>{game.title}</strong>
				{hash % 9 === 2 && <em>Pre-owned</em>}
			</span>
		</span>
	);
});
type Props = {
	rows: Item[];
	index: number;
	choose: (i: number) => void;
	dropped: number;
	motion: boolean;
	actions: (i: Item) => ReactNode;
	sound: () => void;
};
export default function GameShop({
	rows,
	index,
	choose,
	dropped,
	motion,
	actions,
	sound,
}: Props) {
	const stage = useRef<HTMLDivElement>(null);
	const [width, resize] = useState(innerWidth);
	const [selected, pick] = useState<Item | null>(null);
	const origin = useRef({
		x: 0,
		y: 0,
		axis: "",
		target: null as HTMLButtonElement | null,
	});
	useLayoutEffect(() => {
		const node = stage.current;
		if (!node) return;
		const observer = new ResizeObserver(([e]) => resize(e.contentRect.width));
		observer.observe(node);
		return () => observer.disconnect();
	}, []);
	const scale = Math.max(
		width / 2160,
		Math.min(0.61, Math.max(0.41, width / 905)),
	);
	const span = width / scale;
	const edge = span - principalX;
	const cols = Math.max(
		1,
		Math.min(
			8,
			Math.floor(
				(1033 * edge + 655 * focal) / (focal * cos - sin * edge) / pitch,
			),
		),
	);
	const max = Math.max(0, Math.ceil(rows.length / 3) - cols);
	const first = Math.max(0, Math.min(max, Math.floor(index / 3)));
	const { drive, controls } = useTVSpin(
		stage,
		selected ? "" : "games" + cols,
		first,
		max + 1,
		dropped / 3,
		(n) => choose(n * 3),
	);
	const offset = motion ? drive.offset : 0;
	const start = Math.max(0, first - 2);
	const stop = Math.min(Math.ceil(rows.length / 3), first + cols + 3);
	const open = (game: Item) => {
		controls.current.stop();
		sound();
		pick(game);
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
				className="gameAisle"
				ref={stage}
				data-column={first}
				style={{ height: scale * 1090 }}
				role="toolbar"
				aria-label="Game shop. Scroll or swipe through games"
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
					choose(Math.max(0, Math.min(max, dest)) * 3);
					stage.current?.focus({ preventScroll: true });
				}}
				onPointerDown={(e) => {
					if (
						!e.isPrimary ||
						e.button !== 0 ||
						!(e.target as HTMLElement).closest(".gameLedge")
					)
						return;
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
					const game = rows[Number(target.dataset.pos)];
					if (game && target.dataset.game === game.id) open(game);
				}}
			>
				<div
					className="gameRoom"
					style={{
						transform: "scale(" + scale + ") translateY(-170px)",
					}}
				>
					{span > 1310 && <GameElectronics motion={motion && !selected} />}
					{levels.map((level, row) => (
						<div
							className="gameLedge"
							key={level.base}
							style={{ transform: projection(level), width: pitch * 8 }}
						>
							<div
								className="gameTrack"
								style={{
									transform:
										"translateX(" + -(first - start + offset) * pitch + "px)",
								}}
							>
								{Array.from({ length: stop - start }, (_, i) => {
									const col = start + i;
									const pos = col * 3 + row;
									const game = rows[pos];
									if (!game) return null;
									const visible = col >= first && col < first + cols;
									return (
										<button
											type="button"
											key={game.id}
											data-game={game.id}
											data-pos={pos}
											aria-label={game.title}
											tabIndex={visible ? 0 : -1}
											style={{ left: i * pitch }}
											onClick={(e) => {
												if (!e.detail) open(game);
											}}
										>
											<Pack
												row={row}
												game={game}
												rank={
													visible
														? 1
														: drive.speed > 0 && col >= first + cols
															? 3
															: 8
												}
											/>
										</button>
									);
								})}
							</div>
						</div>
					))}
				</div>
			</div>
			{selected && (
				<Dialog close={() => pick(null)}>
					<div className="gameDetails">
						<Cover item={selected} eager />
						<h2>{selected.title}</h2>
						<p>
							{[selected.year, selected.genres].filter(Boolean).join(" · ")}
						</p>
						<p>{selected.detail}</p>
						<Source i={selected} />
						{actions(rows.find((i) => i.id === selected.id) || selected)}
					</div>
				</Dialog>
			)}
		</>
	);
}
