import { allowAhead, initialCase } from "./catalogue";
import { warmArt } from "./artwork";
import { useField, type useVisit } from "./visit";
import {
	useEffect,
	useState,
	useRef,
	type ReactNode,
	type CSSProperties,
} from "react";
import { api } from "./domain";
import type { Item } from "./schema";
import { Cover, Source } from "./Browse";
import { ChevronLeft, ChevronRight } from "lucide-react";

type Props = {
	visit: ReturnType<typeof useVisit>;
	rows: Item[];
	actions: (i: Item) => ReactNode;
	edit: (i: Item) => void;
};
const colors = [
	["#dfd5bf", "#23201f"],
	["#b8442a", "#fff2dc"],
	["#e2b34e", "#211f18"],
	["#2c3934", "#f3eadc"],
	["#c5c3be", "#191918"],
	["#e2dfd6", "#14181c"],
	["#313845", "#fff8ed"],
	["#774b57", "#ede6de"],
	["#c3cec8", "#20231e"],
	["#293d57", "#ded7c8"],
	["#c98455", "#181512"],
	["#191a1d", "#faf7e7"],
];
function hash(key: string) {
	let a = 0;
	for (const ch of key) a = (31 * a + ch.charCodeAt(0)) >>> 0;
	return a;
}
function Description({ item }: { item: Item }) {
	const [description, set] = useState<string | undefined>(
		/^ol:OL\d+W$/.test(item.id) ? undefined : "",
	);
	useEffect(() => {
		if (!/^ol:OL\d+W$/.test(item.id)) return;
		const abort = new AbortController();
		const timer = setTimeout(
			() =>
				api("book?id=" + item.id.slice(3), undefined, abort.signal)
					.then((r) => set(r.description))
					.catch(() => {
						if (!abort.signal.aborted) set("");
					}),
			530,
		);
		return () => {
			clearTimeout(timer);
			abort.abort();
		};
	}, [item.id]);
	return (
		<p>
			{description === undefined
				? "Looking up description…"
				: description || item.genres || "Description unavailable"}
		</p>
	);
}
// Preserve direction through unrelated renders and page appends.
function useDirection(index: number) {
	const [last, setLast] = useState({ index, step: 1 });
	if (index !== last.index) {
		const step =
			index < 0 || last.index < 0 ? 1 : Math.sign(index - last.index);
		setLast({ index, step });
		return step;
	}
	return last.step;
}
export function BookRows({ rows, actions, edit, visit }: Props) {
	const [active, choose] = useState(""),
		[pinned, pin] = useField(visit, "pinned", ""),
		[width, measure] = useState(innerWidth);
	const el = useRef<HTMLDivElement>(null);
	const hover = useRef(0);
	useEffect(() => {
		const ro = new ResizeObserver(([e]) => measure(e.contentRect.width));
		if (el.current) ro.observe(el.current);
		return () => {
			ro.disconnect();
			clearTimeout(hover.current);
		};
	}, []);
	const perRow = Math.max(6, Math.floor(width / 37));
	const pinnedHere = pinned && rows.some((i) => i.id === pinned) ? pinned : "";
	const current = pinnedHere || active;
	const pos = rows.findIndex((r) => r.id === current);
	const direction = useDirection(pos);
	const nearby = Array.from(
		{ length: 7 },
		(_, j) => rows[pos + (j === 6 ? -1 : j + 1) * direction]?.cover,
	)
		.filter((url) => url?.startsWith("https://covers.openlibrary.org/"))
		.join("\n");
	useEffect(() => {
		if (!allowAhead() || !nearby) return;
		const timer = setTimeout(
			() => {
				for (const [n, url] of nearby.split("\n").entries())
					warmArt(url, n < 3 ? 2 : 5);
			},
			pos < 0 ? 0 : 60,
		);
		return () => clearTimeout(timer);
	}, [nearby, pos]);
	const groups = Array.from(
		{ length: Math.ceil(rows.length / perRow) },
		(_, j) => rows.slice(j * perRow, j * perRow + perRow),
	);
	return (
		<div
			ref={el}
			className="bookroom"
			onPointerLeave={() => {
				clearTimeout(hover.current);
				choose("");
			}}
		>
			{groups.map((row) => (
				<section className="bookline" key={row[0].id} aria-label="Bookshelf">
					{row.map((item) => {
						const seed = hash(item.id),
							selected = current === item.id;
						const [bg, ink] = colors[seed % colors.length];
						const styles = {
							"--cloth": bg,
							"--print": ink,
							"--width": 23 + (seed % 21) + "px",
							"--height": 190 + (seed % 71) + "px",
							"--letter":
								seed % 4 === 0
									? "bold 15px Georgia, serif"
									: seed % 3 === 0
										? "600 13px Arial, sans-serif"
										: "16px Georgia, serif",
						} as CSSProperties;
						return (
							<div
								data-record={item.id}
								key={item.id}
								className={"volume" + (selected ? " expanded" : "")}
								style={styles}
								onPointerEnter={(e) => {
									if (pinnedHere || e.pointerType !== "mouse") return;
									clearTimeout(hover.current);
									hover.current = window.setTimeout(() => choose(item.id), 115);
								}}
								onPointerLeave={() => clearTimeout(hover.current)}
							>
								<button
									type="button"
									className="binding"
									onPointerDown={() => {
										if (
											item.cover.startsWith("https://covers.openlibrary.org/")
										)
											warmArt(item.cover, 0);
									}}
									aria-label={item.title}
									aria-expanded={selected}
									onFocus={(e) => {
										if (e.currentTarget.matches(":focus-visible")) {
											pin("");
											choose(item.id);
										}
									}}
									onKeyDown={(e) => {
										if (e.key === "Escape") {
											pin("");
											choose("");
										}
									}}
									onClick={() => {
										if (pinned === item.id) {
											pin("");
											choose("");
										} else {
											choose("");
											pin(item.id);
										}
									}}
								>
									<span>{item.title}</span>
									<small>{item.creator}</small>
								</button>
								<div className="opened" inert={!selected}>
									<button
										className="front"
										type="button"
										aria-label={"Open " + item.title}
										onClick={() => edit(item)}
									>
										{selected && <Cover item={item} eager />}
									</button>
									{selected && (
										<div className="booknote">
											<button
												className="fold"
												type="button"
												aria-label="Close book"
												onClick={() => {
													choose("");
													pin("");
												}}
											>
												×
											</button>
											<strong>{item.title}</strong>
											<small>
												{[item.creator, item.year].filter(Boolean).join(" · ")}
											</small>
											<Description item={item} />
											<small>
												{item.rating ? item.rating + "/10" : "Unrated"} ·{" "}
												{item.progress}
												{item.total ? " / " + item.total : ""} pages
											</small>
											<Source i={item} />
											{actions(item)}
										</div>
									)}
								</div>
							</div>
						);
					})}
				</section>
			))}
		</div>
	);
}

export function JewelCases({
	rows,
	actions,
	edit,
	visit,
	moved,
	dropped,
}: Props & { moved: (n: number) => void; dropped: number }) {
	const [center, setCenter] = useField(
		visit,
		"album",
		initialCase(rows.length),
	);
	const previous = useRef(dropped);
	useEffect(() => {
		const delta = dropped - previous.current;
		previous.current = dropped;
		if (delta) setCenter((n) => Math.max(0, n - delta));
		else moved(center);
	}, [center, dropped, moved, setCenter]);
	const [over, hover] = useState<number | null>(null),
		[drag, move] = useState(0);
	const band = useRef<HTMLDivElement>(null),
		start = useRef({ x: 0, y: 0, held: false, dragged: false });
	const clamp = (n: number) => Math.max(0, Math.min(rows.length - 1, n));
	const idx = clamp(center),
		selected = clamp(over ?? idx),
		focus = rows[selected];
	const direction = useDirection(idx + dropped);
	useEffect(() => {
		const node = band.current;
		if (!node) return;
		let distance = 0;
		function wheel(e: WheelEvent) {
			const d = (e.deltaY + e.deltaX) * (e.deltaMode ? 20 : 1);
			if ((idx === 0 && d < 0) || (idx === rows.length - 1 && d > 0)) return;
			e.preventDefault();
			distance += d;
			if (Math.abs(distance) > 38) {
				hover(null);
				const steps =
					Math.sign(distance) *
					Math.min(3, Math.ceil(Math.abs(distance) / 110));
				setCenter((n) =>
					Math.max(
						0,
						Math.min(rows.length - 1, Math.min(n, rows.length - 1) + steps),
					),
				);
				distance = 0;
			}
		}
		node.addEventListener("wheel", wheel, { passive: false });
		return () => node.removeEventListener("wheel", wheel);
	}, [idx, rows.length, setCenter]);
	if (!focus) return null;
	const select = (j: number) => {
		hover(null);
		setCenter(clamp(j));
	};
	return (
		<section className="musicroom">
			<div
				className="caseband"
				ref={band}
				onPointerLeave={() => hover(null)}
				onPointerDown={(e) => {
					start.current = {
						x: e.clientX,
						y: e.clientY,
						held: true,
						dragged: false,
					};
				}}
				onPointerMove={(e) => {
					const s = start.current;
					if (!s.held) return;
					const d = e.clientX - s.x - (e.clientY - s.y) * 0.65;
					if (Math.abs(d) > 7) {
						if (!s.dragged) e.currentTarget.setPointerCapture(e.pointerId);
						s.dragged = true;
						hover(null);
						move(Math.max(idx - rows.length + 1, Math.min(idx, d / 36)));
					}
				}}
				onPointerCancel={() => {
					start.current.held = false;
					move(0);
				}}
				onPointerUp={() => {
					start.current.held = false;
					if (start.current.dragged) select(Math.round(idx - drag));
					move(0);
				}}
			>
				{rows.map((item, j) => {
					const n = j - idx + drag;
					if (Math.abs(n) > 32) return null;
					const gap = Math.abs(j - selected);
					const ahead = (j - Math.round(idx - drag)) * direction;
					const priority =
						gap === 0
							? 0
							: ahead >= 0 && ahead <= 8
								? 1 + ahead / 10
								: ahead === -1
									? 2
									: 5 + Math.abs(ahead);
					const advance = drag
						? 0
						: gap === 0
							? 1.03
							: gap === 1
								? 0.26
								: gap === 2
									? 0.068
									: 0;
					const style = {
						"--x": n * 0.092 + advance * 0.92 + "em",
						"--y": -n * 0.074 + advance * 0.237 + "em",
						"--z": -n * 0.06 + "em",
						zIndex: rows.length - j,
						"--tint": colors[hash(item.id) % colors.length][0],
					} as CSSProperties;
					return (
						<button
							key={item.id}
							style={style}
							className="jewel"
							data-index={j}
							data-count={rows.length}
							aria-label={item.title}
							type="button"
							aria-pressed={selected === j}
							tabIndex={j === idx ? 0 : -1}
							onPointerMove={(e) => {
								if (!start.current.held && e.pointerType === "mouse") hover(j);
							}}
							onFocus={(e) => {
								if (e.currentTarget.matches(":focus-visible")) select(j);
							}}
							onKeyDown={(e) => {
								if (e.key.startsWith("Arrow")) {
									e.preventDefault();
									const k = clamp(
										j + (["ArrowUp", "ArrowRight"].includes(e.key) ? 1 : -1),
									);
									select(k);
									band.current
										?.querySelectorAll("button")
										[k - Math.max(0, idx - 32)]?.focus();
								}
							}}
							onClick={(e) => {
								if (!e.detail || !start.current.dragged) select(j);
							}}
						>
							<span className="tray">
								<Cover
									item={item}
									priority={Math.abs(ahead) <= 16 ? priority : undefined}
								/>
							</span>
							<span className="hinge" />
							<span className="cap" />
						</button>
					);
				})}
			</div>
			<div className="case-reading">
				<button
					type="button"
					aria-label="Previous album"
					disabled={!idx}
					onClick={() => select(idx - 1)}
				>
					<ChevronLeft />
				</button>
				<button
					type="button"
					className="album-name"
					onClick={() => edit(focus)}
				>
					<strong>{focus.title}</strong>
					<small>
						{[focus.creator, focus.year].filter(Boolean).join(" · ")}
					</small>
				</button>
				<button
					type="button"
					aria-label="Next album"
					disabled={idx >= rows.length - 1}
					onClick={() => select(idx + 1)}
				>
					<ChevronRight />
				</button>
			</div>
			<div className="center">
				<Source i={focus} />
			</div>
			<div className="center">{actions(focus)}</div>
		</section>
	);
}
