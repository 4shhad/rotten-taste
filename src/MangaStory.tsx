import { memo, useEffect, useRef } from "react";

// Both characters, the hinged book and its shelf position share one clock.
// The lower half of each video frame is synchronized alpha coverage.
const width = 960,
	height = 480;
export const MangaStory = memo(function MangaStory({
	stopped,
}: {
	stopped: boolean;
}) {
	const output = useRef<HTMLCanvasElement>(null);
	const player = useRef<HTMLVideoElement | null>(null);
	useEffect(() => {
		const surface = output.current?.getContext("2d");
		const video = document.createElement("video");
		const buffer = document.createElement("canvas");
		buffer.width = width;
		buffer.height = height * 2;
		const ctx = buffer.getContext("2d", { willReadFrequently: true });
		if (!surface || !ctx || !video.canPlayType('video/webm; codecs="vp9"'))
			return;
		video.playsInline = true;
		video.loop = true;
		video.muted = true;
		video.preload = "none";
		video.src = "/manga-story.webm";
		player.current = video;
		let id = 0;
		let previous = -1;
		const native = typeof video.requestVideoFrameCallback === "function";
		const paint = () => {
			if (video.paused) return;
			if (video.readyState >= 2 && video.currentTime !== previous) {
				if (video.currentTime < previous)
					video.playbackRate = 0.967 + Math.random() * 0.066;
				previous = video.currentTime;
				ctx.drawImage(video, 0, 0);
				const frame = ctx.getImageData(0, 0, width, height * 2);
				const bytes = frame.data;
				const end = width * height * 4;
				for (let i = 3, j = end; i < end; i += 4, j += 4) {
					const alpha = bytes[j];
					bytes[i] = alpha < 9 ? 0 : alpha > 247 ? 255 : alpha;
				}
				surface.putImageData(frame, 0, 0, 0, 0, width, height);
			}
			id = native
				? video.requestVideoFrameCallback(paint)
				: requestAnimationFrame(paint);
		};
		const stop = () => {
			if (native) video.cancelVideoFrameCallback(id);
			else cancelAnimationFrame(id);
		};
		video.onplaying = () => {
			stop();
			paint();
		};
		video.onpause = stop;
		return () => {
			video.onplaying = video.onpause = null;
			stop();
			player.current = null;
			video.pause();
			video.removeAttribute("src");
			video.load();
		};
	}, []);
	useEffect(() => {
		const video = player.current;
		if (!video) return;
		if (stopped) video.pause();
		else
			void video.play().catch(() => {
				/* Autoplay may be disabled. */
			});
	}, [stopped]);
	return (
		<canvas
			ref={output}
			className="mangaStory"
			width={width}
			height={height}
			aria-label="Sendagaya catches Bibi reading, gives chase and returns to work"
		/>
	);
});
