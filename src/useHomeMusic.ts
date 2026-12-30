import { useEffect, useRef } from "react";
import { createHomeMusic } from "./homeMusic";

import homeTrack from "./audio/clair-de-lune.mp3?url";

export function useHomeMusic(home: boolean) {
	const controller = useRef<ReturnType<typeof createHomeMusic> | null>(null);
	useEffect(() => {
		const music = createHomeMusic(homeTrack);
		controller.current = music;
		return () => {
			controller.current = null;
			music.dispose();
		};
	}, []);
	useEffect(() => {
		controller.current?.setHome(home);
	}, [home]);
}
