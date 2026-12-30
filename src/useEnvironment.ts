import { useLayoutEffect, useState } from "react";
import {
	type CategoryEnvironment,
	environments,
	localPhase,
	nextCheck,
	preference,
	preferenceKey,
} from "./environment";

export type Lighting = {
	phase: "day" | "night";
	both: boolean;
	moving: boolean;
};
export function useEnvironment(
	category: CategoryEnvironment | null,
	motion: boolean,
) {
	const [state, set] = useState<Lighting>(() => ({
		phase: category ? localPhase(category) : "day",
		both: false,
		moving: false,
	}));
	useLayoutEffect(() => {
		if (!category) return;
		const key = category,
			config = environments[key],
			media = matchMedia("(prefers-reduced-motion: reduce)");
		let phase = localPhase(key),
			target = phase,
			clock = 0,
			finish = 0,
			frame = 0,
			generation = 0;
		function cancel() {
			generation++;
			clearTimeout(finish);
			cancelAnimationFrame(frame);
		}
		function settle() {
			cancel();
			phase = target;
			set({ phase, both: false, moving: false });
		}
		function refresh() {
			clearTimeout(clock);
			const now = new Date(),
				mode = preference(),
				next = localPhase(key, now, mode);
			if (document.hidden) {
				target = next;
				settle();
				return;
			}
			if (mode === "auto")
				clock = window.setTimeout(refresh, nextCheck(key, now));
			if (next === target) {
				if (finish && (!motion || media.matches)) settle();
				return;
			}
			target = next;
			cancel();
			const ticket = generation;
			// Keep the outgoing plates until the entire incoming lighting set is decoded.
			const images = Object.values(config[next]).map((src) => {
				const image = new Image();
				image.fetchPriority = "low";
				image.src = src;
				return image;
			});
			Promise.all(images.map((image) => image.decode()))
				.then(() => {
					if (ticket !== generation) return;
					if (!motion || media.matches) {
						settle();
						return;
					}
					set({ phase, both: true, moving: true });
					frame = requestAnimationFrame(() => {
						frame = requestAnimationFrame(() => {
							if (ticket !== generation) return;
							phase = next;
							set({ phase, both: true, moving: true });
							finish = window.setTimeout(settle, config.fadeMs + 100);
						});
					});
				})
				.catch(() => {
					if (ticket === generation) {
						target = phase;
						settle();
						clearTimeout(clock);
						clock = window.setTimeout(refresh, 15000);
					}
				});
		}
		settle();
		refresh();
		const events = ["focus", "pageshow", "storage", preferenceKey];
		for (const e of events) window.addEventListener(e, refresh);
		document.addEventListener("visibilitychange", refresh);
		document.addEventListener("resume", refresh);
		media.addEventListener("change", refresh);
		return () => {
			cancel();
			clearTimeout(clock);
			for (const e of events) window.removeEventListener(e, refresh);
			document.removeEventListener("visibilitychange", refresh);
			document.removeEventListener("resume", refresh);
			media.removeEventListener("change", refresh);
		};
	}, [category, motion]);
	return state;
}
