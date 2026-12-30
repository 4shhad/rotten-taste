import { useLayoutEffect, useState } from "react";

// Only the random token goes in browser history. The values never survive
// a reload, a sign-out or a change of account.
type Visit = { route: string; values: Map<string, unknown>; y: number };
const entries = new Map<string, Visit>();
export function useVisit(route: string) {
	const [token] = useState(() => history.state?.visit ?? crypto.randomUUID());
	const [visit] = useState(() => {
		const old = entries.get(token);
		return old?.route === route
			? old
			: { route, values: new Map<string, unknown>(), y: 0 };
	});
	useLayoutEffect(() => {
		history.replaceState({ ...history.state, visit: token }, "");
		entries.set(token, visit);
		if (entries.size > 24)
			entries.delete(entries.keys().next().value as string);
		const remember = () => {
			if (history.state?.visit === token) visit.y = scrollY;
		};
		window.addEventListener("scroll", remember, { passive: true });
		return () => window.removeEventListener("scroll", remember);
	}, [token, visit]);
	return visit;
}
export function useField<T>(visit: Visit, name: string, initial: T) {
	const [value, set] = useState<T>(() =>
		visit.values.has(name) ? (visit.values.get(name) as T) : initial,
	);
	useLayoutEffect(() => {
		visit.values.set(name, value);
	}, [visit, name, value]);
	return [value, set] as const;
}
