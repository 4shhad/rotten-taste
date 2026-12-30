import { useLayoutEffect, useRef, useEffect } from "react";
import type { Item } from "./schema";
import { Cover } from "./Browse";
import { warmArt } from "./artwork";
import { allowAhead, posterPath } from "./catalogue";

type Props = {
	rows: Item[];
	index: number;
	offset: number;
	held: boolean;
	speed: number;
	motion: boolean;
	edit: (i: Item) => void;
};
// Project every jacket from the same moving curve. The leading arc passes in
// front of the title, the far branch wraps up and behind the lettering.
export function Ribbon({
	rows,
	index,
	offset,
	held,
	motion,
	speed,
	edit,
}: Props) {
	const holder = useRef<HTMLDivElement>(null);
	const lastLead = useRef(0);
	const fast = Math.abs(speed) > 18;
	const predicted =
		rows[
			Math.max(0, Math.min(rows.length - 1, index + Math.round(speed * 0.16)))
		]?.cover;
	useEffect(() => {
		if (
			!fast ||
			!predicted ||
			!allowAhead() ||
			performance.now() - lastLead.current < 165
		)
			return;
		lastLead.current = performance.now();
		warmArt(posterPath(predicted), 1);
	}, [fast, predicted]);
	const state = useRef({
		position: index,
		velocity: 0,
		first: true,
		entry: 0,

		previous: "",
		selected: "",
		lastIndex: 0,
		searchStart: 0,
	});
	const selectedId = rows[index]?.id || "";
	const sequence = rows
		.slice(0, 1)
		.map((i) => i.id)
		.join("|");
	useLayoutEffect(() => {
		const root = holder.current;
		if (!root) return;
		const s = state.current,
			now = performance.now();
		if (s.first) {
			s.entry = now;
			s.first = false;
		} else if (sequence !== s.previous && selectedId === s.selected) {
			s.position += index - s.lastIndex;
		} else if (sequence !== s.previous) {
			s.searchStart = now;
			s.position = index + Math.min(2.5, (rows.length - 1) * 0.7);
			s.velocity = 0;
		}
		s.previous = sequence;
		s.selected = selectedId;
		s.lastIndex = index;
		let target = index + offset;
		// Take the nearest turn when the user clicks a jacket across the seam.
		if (rows.length >= 7)
			target += rows.length * Math.round((s.position - target) / rows.length);
		let raf = 0,
			prev = now;
		const cards = Array.from(
			root.querySelectorAll<HTMLButtonElement>("[data-idx]"),
		);
		const count = rows.length;
		const render = (time: number) => {
			const dt = Math.max(0.001, Math.min(0.04, (time - prev) / 1000));
			prev = time;
			const w = root.clientWidth,
				h = root.clientHeight;
			const size = Math.min(Math.max(w * 0.128, 114), h * 0.421);
			const radius = Math.max(size * 3.26, w * 0.585);
			const pitch = Math.max(0.205, Math.min(0.29, (size * 1.01) / radius));
			const intro = motion
				? Math.min(1, Math.max(0, (time - s.entry) / 1750))
				: 1;
			const rolling =
				motion && s.searchStart ? Math.min(1, (time - s.searchStart) / 600) : 1;
			if (held || !motion) {
				s.position = target;
				s.velocity = 0;
			} else {
				const freq = rolling < 1 ? 16 : 12;
				const delta = s.position - target,
					v = s.velocity + freq * delta,
					decay = Math.exp(-freq * dt);
				s.position = target + (delta + v * dt) * decay;
				s.velocity = (s.velocity - v * freq * dt) * decay;
			}
			for (const card of cards) {
				const j = Number(card.dataset.idx);
				let n = j - s.position;
				if (count >= 7) {
					n -= Math.floor(n / count + 0.415) * count;
				}
				const angle = n * pitch + 0.00068 * n * n * n;
				const back = 1 - Math.cos(angle);
				const pop = Math.exp(-n * n * 1.86);
				const z = -back * 875 + pop * 94;
				const x = radius * Math.sin(angle);
				const y =
					h * (0.128 - 0.355 * back - 0.061 * n) - Math.sin(angle) * h * 0.108;
				const a = Math.max(0, Math.min(1, (intro - 0.018 * (8 - n)) / 0.69));
				const ease = a * a * (3 - 2 * a);
				const lead = 1 - ease;
				const lift = 1 - rolling;
				const px =
					x * ease -
					w * lead * 0.85 +
					w * 0.17 * Math.sin(lead * Math.PI) +
					lift * w * 0.11;
				const py =
					y * ease +
					h * (lead * 0.88 - 0.23 * Math.sin(lead * Math.PI)) +
					lift * h * 0.18;
				const depth = z * ease - 470 * lead - 130 * lift;
				const yaw = -Math.sin(angle) * (59 - 20 * back) + 12 * lead;
				const tilt = -10 * Math.sin(angle * 1.43) + 34 * lead;
				card.style.width = size + "px";
				card.style.height = size * (1443 / 1000) + "px";
				card.style.transform =
					"translate(-50%,-50%) translate3d(" +
					px +
					"px," +
					py +
					"px," +
					depth +
					"px) rotateZ(" +
					tilt +
					"deg) rotateY(" +
					yaw +
					"deg) rotateX(" +
					back * -4 +
					"deg)";
				card.style.zIndex = String(Math.round(depth + 2100));
				card.style.opacity = String(
					Math.min(1, a * 4) *
						Math.max(0, 1 - Math.max(0, Math.abs(n) - 8.6) * 1.6),
				);
				card.style.setProperty(
					"--dim",
					String(Math.min(0.38, back * 0.15 + 0.05 * (1 - pop))),
				);
			}
			if (
				motion &&
				(intro < 1 ||
					rolling < 1 ||
					Math.abs(s.position - target) > 0.001 ||
					Math.abs(s.velocity) > 0.01)
			)
				raf = requestAnimationFrame(render);
		};
		render(now);
		const resize = new ResizeObserver(() => {
			cancelAnimationFrame(raf);
			render(performance.now());
		});
		resize.observe(root);
		return () => {
			cancelAnimationFrame(raf);
			resize.disconnect();
		};
	}, [sequence, selectedId, rows.length, index, offset, held, motion]);
	return (
		<div className="ribbon" ref={holder}>
			<div aria-hidden="true" className="backtype">
				TV <em>Shows</em>
			</div>
			{rows.map((item, j) => {
				const distance = Math.abs(index - j);
				const ahead = Math.sign(speed) * (j - index);
				const lookahead = Math.min(11, Math.abs(speed) * 0.28);
				if (Math.min(distance, rows.length - distance) > 12) return null;
				return (
					<button
						type="button"
						key={item.id}
						data-idx={j}
						aria-label={item.title}
						aria-pressed={index === j}
						tabIndex={-1}
						onClick={(e) => {
							if (!e.detail) edit(item);
						}}
					>
						<Cover
							item={item}
							coast={fast}
							priority={
								Math.abs(speed) > 8 && ahead > 0
									? Math.min(distance, Math.abs(ahead - lookahead) + 0.5)
									: Math.min(distance, rows.length - distance)
							}
						/>
					</button>
				);
			})}
		</div>
	);
}
