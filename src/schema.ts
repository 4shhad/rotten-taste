import { z } from "zod";

// Use Zod's CSP-compatible parser without probing dynamic code generation.
z.config({ jitless: true });

const s = z.string().max(500),
	id = s.min(1),
	date = z.iso.date(),
	n = z.number().nonnegative().max(1e7);
const cover = z
	.string()
	.max(400000)
	.regex(
		/^(?:https:\/\/[^\s]+|data:image\/(?:jpeg|png|webp);base64,[a-zA-Z0-9+/=]+)?$/,
	);
const event = z.object({
	id,
	date,
	minutes: n.nullable(),
	estimate: z.boolean(),
	kind: s,
	quantity: n,
	context: s.optional(),
	entry: s.optional(),
	stars: n.max(10).optional(),
	logged: date.optional(),
	text: z.string().optional(),
	published: date.optional(),
	reviewRating: n.max(10).optional(),
	reviewSpoiler: z.boolean().optional(),
	episode: z.number().int().positive().optional(),
});
export const item = z.object({
	id,
	title: id,
	category: id,
	year: s,
	cover,
	source: s,
	url: s.regex(/^(https:\/\/[^\s]+)?$/),
	genres: s,
	creator: s,
	release: s.optional(),
	runtime: n.optional(),
	edition: s.optional(),
	history: z
		.object({
			keys: z.array(id),
			unknownEpisodes: z.boolean().optional(),
			format: s.optional(),
			started: s.optional(),
			finished: s.optional(),
			repeats: n.int().optional(),
			repeating: z.boolean().optional(),
			repeatProgress: n.optional(),
			volumes: n.optional(),
			volumeTotal: n.optional(),
			pages: n.optional(),
			pagesRead: n.optional(),
			completedOn: date.optional(),
			wordCount: n.optional(),
			readingMinutes: n.optional(),
			statusEdited: z.boolean().optional(),
			watchlist: z.boolean().optional(),
			profileRank: n.int().optional(),
			marked: date.optional(),
			imported: date.optional(),
			liked: date.optional(),
			listed: date.optional(),
			rated: date.optional(),
			aliases: z.array(s).optional(),
		})
		.optional(),
	albumId: id.optional(),
	trackNumber: z.number().int().positive().max(20000).optional(),
	tracks: z.string().max(20000).optional(),
	status: z.enum([
		"Saved",
		"Planned",
		"Active",
		"Completed",
		"Paused",
		"Dropped",
	]),
	rating: z.number().min(1).max(10).multipleOf(0.5).nullable(),
	progress: n,
	total: n.nullable(),
	detail: s,
	tags: s,
	fav: z.boolean(),
	review: z.string(),
	spoiler: z.boolean(),
	notes: z.string().max(30000),
	quote: z.string().max(10000),
	added: date,
	events: z.array(event),
	original: cover.optional(),
});
const list = z.object({
	id,
	title: id,
	description: s,
	public: z.boolean(),
	tiers: z.array(id),
	items: z.array(z.object({ id, tier: s })),
	cover,
});
export const journal = z
	.object({
		version: z.literal(1),
		items: z.array(item),
		lists: z.array(list),
		custom: z.array(
			z.object({ id, name: id, unit: id, verb: id, shape: s, field: s }),
		),
		prefs: z.object({
			name: s,
			bio: s,
			avatar: cover,
			public: z.boolean(),
			zone: s.refine((v) => {
				try {
					new Intl.DateTimeFormat("en", { timeZone: v });
					return true;
				} catch {
					return false;
				}
			}),
			view: z.enum(["Studio", "Grid", "List"]),
			motion: z.boolean(),
			lite: z.boolean(),
			sound: z.boolean(),
			volume: n.max(1),
			ambient: z.boolean(),
			effects: z.boolean(),
			originalRoom: z.boolean().default(false),
			plant: z.boolean(),
			light: n.min(0.5).max(1.5),
			art: z.boolean(),
			layout: z.boolean(),
			preferred: s,
			bookSpeed: n.min(1).max(3000).optional(),
			mangaSpeed: n.min(0.1).max(100).optional(),
		}),
	})
	.superRefine((v, c) => {
		const unique = (a: { id: string }[]) => {
			if (new Set(a.map((x) => x.id)).size !== a.length)
				c.addIssue({ code: "custom", message: "Duplicate identifier" });
		};
		unique(v.items);
		unique(v.lists);
		unique(v.custom);
		unique(v.items.flatMap((i) => i.events));
		const ids = new Set(v.items.map((i) => i.id));
		const albums = new Set(
			v.items.filter((i) => i.category === "albums").map((i) => i.id),
		);
		const slots = new Set<string>();
		for (const i of v.items) {
			if (!i.albumId && !i.trackNumber) continue;
			const slot = JSON.stringify([i.albumId, i.trackNumber]);
			if (
				!i.albumId ||
				!i.trackNumber ||
				!albums.has(i.albumId) ||
				i.category !== "songs" ||
				slots.has(slot)
			)
				c.addIssue({
					code: "custom",
					message: "Invalid or duplicate album track",
				});
			slots.add(slot);
		}
		for (const l of v.lists) {
			unique(l.items);
			if (
				l.items.some(
					(i) =>
						!ids.has(i.id) || (l.tiers.length && !l.tiers.includes(i.tier)),
				)
			)
				c.addIssue({ code: "custom", message: "Broken list link" });
		}
	});
export type Data = z.infer<typeof journal>;
export type Item = z.infer<typeof item>;
export type Prefs = Data["prefs"];
export type List = Data["lists"][number];
