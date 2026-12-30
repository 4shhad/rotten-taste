import { gzipSync } from "node:zlib";
import { zipSync, strToU8 } from "three/examples/jsm/libs/fflate.module.js";
export function packageFiles(extra = 0) {
	const header = "Date,Name,Year,Letterboxd URI";
	const film = "2025-01-01,Test Film,1999,https://boxd.it/f";
	const diary = header + ",Rating,Rewatch,Tags,Watched Date";
	const first = film + ",4,,tag,2024-12-31";
	const anime =
		"<anime><series_animedb_id>12</series_animedb_id><series_title><![CDATA[Season A]]></series_title><series_type>TV</series_type><series_episodes>8</series_episodes><my_status>Watching</my_status><my_watched_episodes>2</my_watched_episodes><my_score>8</my_score><my_start_date>2024-11-01</my_start_date></anime>";
	const manga =
		"<manga><manga_mangadb_id>18</manga_mangadb_id><manga_title><![CDATA[Example]]></manga_title><my_status>Reading</my_status><my_read_chapters>3</my_read_chapters><manga_chapters>40</manga_chapters></manga>";
	return Object.fromEntries(
		Object.entries({
			"export/watched.csv": header + "\n" + film,
			"export/ratings.csv": header + ",Rating\n" + film + ",4.5",
			"export/watchlist.csv":
				header + "\n2026-02-03,Later,2020,https://boxd.it/p",
			"export/likes/films.csv": header + "\n" + film,
			"export/diary.csv": [
				diary,
				first,
				first,
				film + ",4,Yes,,2025-01-01",
			].join("\n"),
			"export/reviews.csv":
				diary + ",Review\n" + first + ',"Very good, indeed"',
			"export/lists/films.csv":
				"Letterboxd list export v7\nDate,Name,Tags,URL,Description\n2025-02-01,My picks,,https://letterboxd.com/guest/list/picks/,Weekend\n\nPosition,Name,Year,URL,Description\n1,Test Film,1999,https://boxd.it/f,\n2,Later,2020,https://boxd.it/p,",
			"export/deleted/watched.csv":
				header + "\n2025-01-01,Deleted,1999,https://boxd.it/k",
			"export/profile.csv": "Name\nIgnored",
			"nested/mal/anime.xml.gz": gzipSync(
				"<myanimelist>" +
					anime +
					Array.from({ length: extra }, (_, n) =>
						anime
							.replace(">12<", ">" + (100 + n) + "<")
							.replace("Season A", "Plan " + n)
							.replace("<my_watched_episodes>2<", "<my_watched_episodes>0<")
							.replace("Watching", "Plan to Watch"),
					).join("") +
					"</myanimelist>",
			),
			"nested/mal/manga.xml": "<myanimelist>" + manga + "</myanimelist>",
		}).map(([k, v]) => [k, typeof v === "string" ? strToU8(v) : v]),
	);
}
export const packageZip = (extra = 0) => zipSync(packageFiles(extra));
