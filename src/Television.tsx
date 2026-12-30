import { ScreenLight } from "./ScreenLight";
import { type ReactNode, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { environments } from "./environment";
import { useEnvironment } from "./useEnvironment";

export function Television({
	motion,
	children,
}: {
	motion: boolean;
	children: ReactNode;
}) {
	// Compare both renders locally without writing the visitor's saved preference.
	const forced =
		location.hostname === "127.0.0.1"
			? new URLSearchParams(location.search).get("office")
			: null;
	const preview = forced === "day" || forced === "night" ? forced : null;
	const lighting = useEnvironment(preview ? null : "tv", motion);
	const { both, moving } = lighting;
	const phase = preview ?? lighting.phase;
	const [expanded, expand] = useState(false);
	const photo = useRef<HTMLDivElement>(null);
	const glass = useRef<HTMLDivElement>(null);
	const zoom = useRef<Animation | null>(null);

	function toggleSize() {
		const room = photo.current;
		const screen = glass.current;
		if (!room || !screen) return;
		if (zoom.current) {
			zoom.current.reverse();
			return;
		}
		if (!motion || matchMedia("(prefers-reduced-motion: reduce)").matches) {
			expand(!expanded);
			return;
		}
		// Measure the compact bezel on every toggle, including after a resize.
		// Zoom the photo and live catalogue together using an affine transform.
		if (expanded) flushSync(() => expand(false));
		const frame = room.getBoundingClientRect();
		const panel = screen.getBoundingClientRect();
		const scale = frame.width / panel.width;
		const x = (frame.left - panel.left) * scale;
		const y = 56 + (frame.top - panel.top) * scale;
		const animation = room.animate(
			[
				{ transform: "translate(0px, 0px) scale(1)" },
				{ transform: `translate(${x}px, ${y}px) scale(${scale})` },
			],
			{
				duration: 520,
				easing: "cubic-bezier(.45, 0, .2, 1)",
				direction: expanded ? "reverse" : "normal",
				fill: "both",
			},
		);
		zoom.current = animation;
		animation.onfinish = () => {
			zoom.current = null;
			flushSync(() => expand((animation.playbackRate > 0) !== expanded));
			animation.cancel();
		};
	}
	return (
		<div className="tvApartment" data-phase={phase} data-expanded={expanded}>
			<div className="tvPhoto" ref={photo}>
				{(["day", "night"] as const).map(
					(key) =>
						(both || key === phase) && (
							<img
								key={key}
								alt=""
								data-light={key}
								src={environments.tv[key].room}
								style={{
									opacity: key === "day" || phase === "night" ? 1 : 0,
									transitionDuration: moving
										? `${environments.tv.fadeMs}ms`
										: "0ms",
								}}
							/>
						),
				)}
				{(both || phase === "night") && (
					<ScreenLight
						active={phase === "night"}
						fade={moving ? environments.tv.fadeMs : 0}
					/>
				)}
				<div className="tvGlass" ref={glass}>
					<div className="tvDisplay">{children}</div>
				</div>
			</div>
			<button
				type="button"
				className="tvSize"
				aria-pressed={expanded}
				onClick={toggleSize}
			>
				{expanded ? "Show office" : "Enlarge controls"}
			</button>
		</div>
	);
}
