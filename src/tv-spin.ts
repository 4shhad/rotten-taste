import { useLayoutEffect, useRef, useState, type RefObject } from "react";

// Distances are in poster pitches, independent of the screen's refresh rate.
export function useTVSpin(
	stage: RefObject<HTMLDivElement | null>,
	activeKey: string,
	index: number,
	count: number,
	dropped: number,
	choose: (n: number) => void,
) {
	const [drive, setDrive] = useState({ offset: 0, speed: 0, active: false });
	const bounds = useRef({ count, index, dropped, choose });
	const controls = useRef({
		stop: () => {},
		down: (_x: number) => {},
		move: (_x: number) => {},
		up: (_x: number): boolean => false,
	});
	useLayoutEffect(() => {
		bounds.current = { count, index, dropped, choose };
	});
	useLayoutEffect(() => {
		const node = stage.current;
		setDrive({ offset: 0, speed: 0, active: false });
		if (!node || !activeKey) return;
		let pos = bounds.current.index,
			removed = bounds.current.dropped,
			frame = 0,
			last = 0,
			tail = 0,
			frequency = 24,
			snapped = false;
		let wheelTime = -Infinity,
			direction = 0,
			remainder = 0;
		let finger = false,
			origin = 0,
			lastX = 0,
			lastMove = 0,
			velocity = 0,
			moved = false;
		const clamp = (x: number) =>
			Math.min(bounds.current.count - 1, Math.max(0, x));
		function sync() {
			pos = clamp(pos - (bounds.current.dropped - removed));
			removed = bounds.current.dropped;
		}
		function apply(x: number, speed: number) {
			pos = clamp(x);
			const center = Math.round(pos);
			if (bounds.current.index !== center) bounds.current.choose(center);
			setDrive({ offset: pos - center, speed, active: true });
		}
		function stop() {
			cancelAnimationFrame(frame);
			frame = tail = velocity = last = remainder = 0;
			finger = false;
			wheelTime = -Infinity;
			setDrive({ offset: 0, speed: 0, active: false });
		}
		function tick(now: number) {
			frame = 0;
			sync();
			const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
			last = now;
			// Carry velocity between events. Solve a critically damped spring
			// analytically so a long frame cannot flip the direction of travel.
			if (!snapped && now - wheelTime > 56) {
				tail = clamp(Math.round(pos + tail)) - pos;
				snapped = true;
			}
			const decay = Math.exp(-frequency * dt);
			const slope = frequency * tail - velocity;
			const remaining = (tail + slope * dt) * decay;
			const step = tail - remaining;
			velocity = (velocity + slope * frequency * dt) * decay;
			tail = remaining;
			const next = pos + step;
			apply(next, velocity);
			if (
				(snapped && Math.abs(tail) < 0.001 && Math.abs(velocity) < 0.025) ||
				next !== pos
			) {
				velocity = 0;
				tail = 0;
				pos = Math.round(pos);
				last = 0;
				setDrive({ offset: 0, speed: 0, active: false });
				return;
			}
			frame = requestAnimationFrame(tick);
		}
		function launch() {
			if (frame) return;
			last = performance.now();
			frame = requestAnimationFrame(tick);
		}
		function wheel(e: WheelEvent) {
			if (e.ctrlKey || finger) return;
			const delta =
				(Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) *
				(e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? window.innerWidth : 1);
			if (!delta) return;
			const now = performance.now(),
				dir = Math.sign(delta),
				gap = now - wheelTime;
			if (!frame) {
				pos = bounds.current.index;
				removed = bounds.current.dropped;
			}
			sync();
			if (dir !== direction || (gap > 180 && !frame)) {
				remainder = 0;
				velocity = 0;
				tail = 0;
			}
			if (
				(pos === 0 && dir < 0) ||
				(pos === bounds.current.count - 1 && dir > 0)
			) {
				if (frame) stop();
				return;
			}
			e.preventDefault();
			const burst = dir === direction && gap < 150;
			direction = dir;
			wheelTime = now;
			const pixels = Math.abs(delta);
			// A single wheel notch lands on one poster. Rapid impulses add travel
			// without a per-event step cap or a debounce interval.
			const rate = pixels / Math.max(12, burst ? gap : 120);
			const gain = 1 + Math.log1p(Math.max(0, rate - 1.4)) * 1.75;
			const distance = pixels >= 76 && pixels <= 155 ? 1 : pixels / 93;
			remainder += dir * distance * gain;
			if (Math.abs(remainder) < 0.55 && !frame) return;
			// Do not shorten the decay abruptly as trackpad deltas taper off.
			if (!frame || !velocity) frequency = 24;
			if (burst && rate > 1.4) frequency = 15.5;
			if (!velocity) velocity = frequency * remainder * 0.28;
			snapped = false;
			tail += remainder;
			remainder = 0;
			launch();
		}
		const down = (x: number) => {
			stop();
			finger = true;
			moved = false;
			origin = lastX = x;
			lastMove = performance.now();
			pos = bounds.current.index;
			removed = bounds.current.dropped;
		};
		const move = (x: number) => {
			if (!finger || x === lastX) return;
			if (!moved && Math.abs(origin - x) < 7) return;
			moved = true;
			sync();
			const now = performance.now(),
				dt = Math.max(8, now - lastMove);
			const dx = lastX - x;
			const speed = dx / dt;
			const step =
				(dx / Math.min(145, Math.max(80, node.clientWidth * 0.18))) *
				(1 + Math.log1p(Math.abs(speed)) * 0.65);
			const v = (step * 1000) / dt;
			velocity =
				Math.sign(v) !== Math.sign(velocity) || dt > 90
					? v
					: velocity * 0.4 + v * 0.6;
			lastMove = now;
			lastX = x;
			apply(pos + step, velocity);
		};
		const up = (x: number) => {
			if (!finger) return false;
			move(x);
			finger = false;
			if (!moved) return false;
			const fade = Math.exp(
				-Math.max(0, performance.now() - lastMove - 25) / 40,
			);
			velocity *= fade;
			frequency = 9;
			tail = clamp(Math.round(pos + velocity * 0.205)) - pos;
			snapped = true;
			if (Math.abs(tail) < 0.25) velocity = 0;
			launch();
			return true;
		};
		controls.current = { stop, down, move, up };
		node.addEventListener("wheel", wheel, { passive: false });
		return () => {
			cancelAnimationFrame(frame);
			node.removeEventListener("wheel", wheel);
			controls.current = {
				stop: () => {},
				down: () => {},
				move: () => {},
				up: () => false,
			};
		};
	}, [activeKey, stage]);
	return { drive, controls };
}
