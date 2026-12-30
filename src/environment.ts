export type Preference = "auto" | "day" | "night";
export const environments = {
	tv: {
		dayStart: 7,
		nightStart: 19,
		fadeMs: 12000,
		day: { room: "/tv-day.webp" },
		night: { room: "/tv-night.webp" },
	},
	movies: {
		dayStart: 7,
		nightStart: 19,
		fadeMs: 12000,
		day: {
			room: "/video-shop.jpg",
			ceiling: "/video-ceiling.jpg",
			rest: "/video-aisle0.webp",
			inhale: "/video-aisle1.webp",
			dip: "/video-tube.jpg",
		},
		night: {
			room: "/video-night-shop.jpg",
			ceiling: "/video-night-ceiling.jpg",
			rest: "/video-night-aisle0.webp",
			inhale: "/video-night-aisle1.webp",
			dip: "/video-night-right.jpg",
		},
	},
};
export type CategoryEnvironment = keyof typeof environments;
export const preferenceKey = "trash-taste.environment";
let fallback: Preference = "auto";
export function preference(): Preference {
	try {
		const v = localStorage.getItem(preferenceKey);
		return v === "day" || v === "night" ? v : "auto";
	} catch {
		return fallback;
	}
}
export function saveEnvironment(value: Preference) {
	fallback = value;
	try {
		localStorage.setItem(preferenceKey, value);
	} catch {
		/* Session-only in private storage. */
	}
	window.dispatchEvent(new Event(preferenceKey));
}
export function localPhase(
	category: CategoryEnvironment,
	now = new Date(),
	mode = preference(),
) {
	if (mode !== "auto") return mode;
	const { dayStart, nightStart } = environments[category];
	return now.getHours() >= dayStart && now.getHours() < nightStart
		? "day"
		: "night";
}
export function nextCheck(category: CategoryEnvironment, now: Date) {
	const { dayStart, nightStart } = environments[category];
	const boundary = new Date(now);
	const hour = now.getHours();
	boundary.setHours(
		hour < dayStart ? dayStart : hour < nightStart ? nightStart : dayStart + 24,
		0,
		0,
		0,
	);
	// Also catch clock and timezone changes without a focus event.
	return Math.max(1, Math.min(60000, boundary.getTime() - now.getTime()));
}
