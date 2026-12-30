import Papa from "papaparse";
import { journal, type Data, type Item } from "./schema.ts";
import { blank, builtins, uid } from "./domain.ts";
export function download(d: Data, csv = false) {
	const data = csv
		? Papa.unparse(
				d.items.map((i) => ({
					id: i.id,
					title: i.title,
					category: i.category,
					year: i.year,
					creator: i.creator,
					status: i.status,
					rating: i.rating,
					progress: i.progress,
					added: i.added,
					tags: i.tags,
					genres: i.genres,
					review: i.review,
				})),
				{ escapeFormulae: true },
			)
		: JSON.stringify(d, null, 2);
	const a = document.createElement("a");
	a.href = URL.createObjectURL(
		new Blob([data], { type: csv ? "text/csv" : "application/json" }),
	);
	a.download = "rotten-taste." + (csv ? "csv" : "json");
	a.click();
	setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function preview(
	text: string,
	d: Data,
	date: string,
): { data: Data; message: string } {
	if (text.trimStart().startsWith("<")) {
		const doc = new DOMParser().parseFromString(text, "application/xml");
		if (
			doc.querySelector("parsererror") ||
			!doc.querySelector("myanimelist anime")
		)
			throw Error("Unsupported XML");
		const records = Array.from(
			doc.querySelectorAll("myanimelist anime"),
			(a) => {
				const value = (key: string) =>
					a.querySelector(key)?.textContent?.trim() || "";
				return {
					id: "mal-" + value("series_animedb_id"),
					title: value("series_title"),
					category: "anime",
					rating: Number(value("my_score")) || "",
					progress: value("my_watched_episodes"),
					status:
						(
							{
								Watching: "Active",
								Completed: "Completed",
								Dropped: "Dropped",
								"On-Hold": "Paused",
							} as Record<string, string>
						)[value("my_status")] || "Planned",
					added:
						/^\d{4}-\d{2}-\d{2}$/.test(value("my_start_date")) &&
						!value("my_start_date").includes("-00")
							? value("my_start_date")
							: date,
				};
			},
		);
		const result = preview(Papa.unparse(records), d, date);
		return {
			...result,
			message:
				"MyAnimeList anime → title, ID, watched episodes, status, start date and score / 10. Other XML fields excluded. " +
				result.message,
		};
	}
	if (text.trimStart().startsWith("{")) {
		const data = journal.parse(JSON.parse(text));
		return {
			data,
			message:
				"Replace the journal with " +
				data.items.length +
				" titles and " +
				data.lists.length +
				" lists, including preferences and private notes.",
		};
	}
	const rows = Papa.parse<Record<string, string>>(text, {
		header: true,
		skipEmptyLines: "greedy",
		transformHeader: (s) => s.trim(),
	});
	if (rows.errors.length) throw Error(rows.errors[0].message);
	const fields = rows.meta.fields || [],
		good = fields.includes("Book Id"),
		film = fields.includes("Name"),
		items = structuredClone(d.items);
	if (
		fields.includes("Letterboxd URI") ||
		(film && !fields.includes("Watched Date"))
	)
		throw Error("Use Import Media History for Letterboxd");
	let skipped = 0,
		added = 0,
		events = 0;
	for (const r of rows.data) {
		const title = (good ? r.Title : film ? r.Name : r.title)?.trim(),
			category = good ? "books" : film ? "movies" : r.category;
		if (!title || ![...builtins, ...d.custom].some((c) => c.id === category)) {
			skipped++;
			continue;
		}
		const year = (good ? r["Year Published"] : film ? r.Year : r.year) || "",
			creator = (good ? r.Author : r.creator) || "";
		const key =
			r["Letterboxd URI"] ||
			r["Book Id"] ||
			r.id ||
			JSON.stringify([category, title, year, creator]);
		const id = (film ? "letterboxd:" : good ? "goodreads:" : "csv:") + key;
		const watched = (
			film ? r["Watched Date"] : good ? r["Date Read"] : ""
		)?.replaceAll("/", "-");
		const rating = Number(good ? r["My Rating"] : film ? r.Rating : r.rating);
		let i = items.find((i) => i.id === id || (!good && !film && r.id === i.id));
		if (!i) {
			i = {
				...blank(category, date),
				id,
				title,
				year,
				creator,
				added: (r.added || r["Date Added"] || r.Date || date).replaceAll(
					"/",
					"-",
				),
				rating: rating ? rating * (film || good ? 2 : 1) : null,
				review: r.review || r.Review || r["My Review"] || "",
				tags: r.tags || r.Tags || "",
				genres: r.genres || "",
				progress: Number(r.progress || 0),
				status: (watched || r["Exclusive Shelf"] === "read"
					? "Completed"
					: r["Exclusive Shelf"] === "currently-reading"
						? "Active"
						: r.status || "Planned") as Item["status"],
			};
			if (
				(!film && !good && r.rating?.trim() && rating === 0) ||
				(!Number.isFinite(rating) && (r.rating || r.Rating || r["My Rating"]))
			) {
				skipped++;
				continue;
			}
			if (!journal.safeParse({ ...d, lists: [], items: [i] }).success) {
				skipped++;
				continue;
			}
			items.push(i);
			added++;
		}
		if (
			watched &&
			!i.events.some((e) => e.date === watched) &&
			/^\d{4}-\d\d-\d\d$/.test(watched)
		) {
			i.events.push({
				id: uid(),
				date: watched,
				kind: "Completed",
				quantity: 1,
				estimate: false,
				minutes: null,
			});
			events++;
		}
	}
	const allowed =
		"id,title,category,year,creator,status,rating,progress,added,tags,genres,review,Name,Year,Rating,Review,Watched Date,Date,Letterboxd URI,Tags,Book Id,Title,Author,Year Published,My Rating,Date Read,Date Added,Exclusive Shelf,My Review".split(
			",",
		);
	return {
		data: journal.parse({ ...d, items }),
		message:
			(good
				? "Goodreads → books, rating × 2"
				: film
					? "Letterboxd → movies, rating × 2"
					: "CSV → category, rating / 10") +
			" · " +
			added +
			" new titles, " +
			events +
			" dated logs, " +
			skipped +
			" invalid rows. Matching IDs and same-day logs kept once. Ignored columns: " +
			(fields.filter((f) => !allowed.includes(f)).join(", ") || "none"),
	};
}
