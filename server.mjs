import { hasLogo } from "./scripts/tmdb-logo.mjs";
import { disableTMDB, filmToken, tmdbLogo } from "./tmdb.mjs";
import { poster } from "./poster-cache.mjs";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, mkdirSync, createReadStream, statSync } from "node:fs";
import { createServer } from "node:http";
import { randomBytes, scrypt, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
import { journal } from "./src/schema.ts";
import { begin, complete, googleReady, stateCookie } from "./google.mjs";
import { z } from "zod";
process.umask(0o077);
if (!hasLogo("dist/tmdb.svg")) disableTMDB();
mkdirSync(".data", { recursive: true });
const db = new DatabaseSync(process.env.DB_PATH || ".data/journal.sqlite");
db.exec(readFileSync("migrations/001.sql", "utf8"));
db.exec(readFileSync("migrations/002.sql", "utf8"));
const sql = (q) => db.prepare(q),
	key = () => randomBytes(32).toString("hex"),
	hash = (v) => createHash("sha256").update(v).digest("hex");
const derive = async (p, salt) =>
	Buffer.from(await promisify(scrypt)(p, salt, 64));
const cloud = /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(
	process.env.VITE_SUPABASE_URL,
)
	? process.env.VITE_SUPABASE_URL
	: "";
const port = Number(process.env.PORT || 4173);
let attempts = 0,
	requests = 0;
setInterval(() => {
	attempts = 0;
	requests = 0;
	sql("delete from sessions where expires<?").run(Date.now());
}, 60000).unref();
createServer(async (req, res) => {
	const send = (data, status = 200) => {
		res.writeHead(status, {
			"Content-Type": "application/json",
			"Cache-Control": "no-store",
		});
		res.end(JSON.stringify(data));
	};
	res.setHeader("X-Content-Type-Options", "nosniff");
	res.setHeader("Referrer-Policy", "no-referrer");
	res.setHeader(
		"Content-Security-Policy",
		"default-src 'self'; img-src 'self' https: data: blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' blob: data: " +
			cloud +
			"; frame-ancestors 'none'; worker-src blob: 'self'",
	);
	try {
		const host = req.headers.host;
		if (!["localhost:" + port, "127.0.0.1:" + port].includes(host))
			return send("Invalid host", 403);
		const u = new URL(req.url, "http://" + host),
			p = u.pathname;
		if (!p.startsWith("/api/")) {
			const file = "dist" + (p === "/" ? "/index.html" : p);
			if (!/^dist\/[a-zA-Z0-9_./-]+$/.test(file) || file.includes(".."))
				return send("Invalid path", 400);
			const info = statSync(file);
			if (!info.isFile()) return send("Missing file", 404);
			const size = info.size;
			res.writeHead(200, {
				"Content-Type":
					{
						mp3: "audio/mpeg",
						txt: "text/plain; charset=utf-8",
						html: "text/html",
						js: "text/javascript",
						css: "text/css",
						jpg: "image/jpeg",
						glb: "model/gltf-binary",
						svg: "image/svg+xml",
					}[file.split(".").pop()] || "application/octet-stream",
				"Content-Length": size,
				"Cache-Control":
					p.startsWith("/models/") || p.startsWith("/room/")
						? "private,max-age=3600"
						: "no-cache",
			});
			return createReadStream(file).pipe(res);
		}
		if (req.method === "GET" && p.startsWith("/api/poster/")) {
			try {
				const data = await poster(p.slice(12));
				res.writeHead(200, {
					"Content-Type": "image/jpeg",
					"Cache-Control": "private,max-age=604800",
				});
				return res.end(data);
			} catch {
				return send("Image not available", 404);
			}
		}
		if (req.method === "GET" && p === "/api/history") {
			if (++requests > 100) return send("Please wait a minute", 429);
			const provider = await import("./providers.mjs");
			try {
				return send(
					await (u.searchParams.has("id")
						? provider.historyMetadata(u.searchParams.get("id"))
						: provider.historySearch(
								u.searchParams.get("q"),
								u.searchParams.get("year"),
							)),
				);
			} catch {
				return send("Catalogue busy. Try again later.", 503);
			}
		}
		if (req.method === "GET" && p === "/api/book") {
			if (++requests > 100) return send("Try later", 429);
			const work = z
				.string()
				.regex(/^OL[0-9]+W$/)
				.parse(u.searchParams.get("id"));
			try {
				return send(
					await (await import("./providers.mjs")).bookDescription(work),
				);
			} catch {
				return send("Description unavailable", 503);
			}
		}
		if (
			req.method === "GET" &&
			(p === "/api/episodes" || p === "/api/television")
		) {
			if (++requests > 100) return send("Try later", 429);
			const show = z
				.string()
				.regex(/^[1-9]\d{0,8}$/)
				.parse(u.searchParams.get("show"));
			try {
				const provider = await import("./providers.mjs");
				return send(
					await (p === "/api/television"
						? u.searchParams.get("art") === "1"
							? provider.televisionArt(show)
							: provider.televisionDetails(show)
						: provider.episodes(show)),
				);
			} catch {
				return send("Episode guide unavailable", 503);
			}
		}
		if (req.method === "GET" && p === "/api/schedule") {
			if (++requests > 100) return send("Try later", 429);
			const date = z.iso.date().parse(u.searchParams.get("date"));
			const country = z
				.string()
				.regex(/^[A-Z]{2}$/)
				.parse(u.searchParams.get("country"));
			try {
				return send(
					await (await import("./providers.mjs")).schedule(country, date),
				);
			} catch {
				return send("Schedule unavailable", 503);
			}
		}
		if (req.method === "GET" && p === "/api/search") {
			if (++requests > 100) return send("Please wait a minute", 429);
			const q = u.searchParams.get("q")?.trim(),
				cat = u.searchParams.get("cat");
			if (
				q == null ||
				q.length > 120 ||
				![
					"tv",
					"movies",
					"anime",
					"manga",
					"games",
					"books",
					"comics",
					"songs",
					"albums",
				].includes(cat)
			)
				return send("Manual search only", 400);
			try {
				const page = Number(u.searchParams.get("page") || 1);
				const rows = await (await import("./providers.mjs")).search(
					cat,
					q,
					page,
					u.searchParams.get("genre") || "",
				);
				return send(rows.skip ? { skip: true } : rows);
			} catch {
				return send(
					"Catalogue unavailable. Search saved titles or add manually.",
					503,
				);
			}
		}
		const token = hash(
			req.headers.cookie?.match(/(?:^|; )tt=([a-f0-9]{64})/)?.[1] || "",
		);
		if (req.method === "GET" && p === "/api/options")
			return send({ google: googleReady, tmdb: !!filmToken(), tmdbLogo });
		if (googleReady && req.method === "GET" && p === "/api/google")
			return begin(host, res);
		if (googleReady && req.method === "GET" && p === "/api/google/callback") {
			try {
				const { sub, email } = await complete(
					host,
					req.headers.cookie,
					u.searchParams,
				);
				let id = sql("select owner from google_identities where subject=?").get(
					sub,
				)?.owner;
				if (!id) {
					id = key();
					db.exec("BEGIN IMMEDIATE");
					try {
						sql(
							"insert into accounts(id,email,hash,recovery) values(?,?,?,?)",
						).run(id, "google:" + id, key() + key(), key());
						sql("insert into google_identities values(?,?,?)").run(
							sub,
							id,
							email,
						);
						db.exec("COMMIT");
					} catch (error) {
						db.exec("ROLLBACK");
						throw error;
					}
				}
				const t = key();
				sql("insert into sessions values(?,?,?)").run(
					hash(t),
					id,
					Date.now() + 2592000000,
				);
				res.writeHead(303, {
					Location: "/#profile",
					"Set-Cookie": [
						stateCookie,
						"tt=" + t + "; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000",
					],
					"Cache-Control": "no-store",
				});
				return res.end();
			} catch {
				return send(
					"Google authentication failed or expired. Return to Sign in and try again.",
					401,
				);
			}
		}
		const user = sql(
			"select a.* from accounts a join sessions s on a.id=s.owner where s.token=? and expires>?",
		).get(token, Date.now());
		if (req.method === "GET" && p === "/api/me")
			return send(
				user
					? {
							id: user.id,
							email:
								sql("select address from google_identities where owner=?").get(
									user.id,
								)?.address || user.email,
							google: user.email.startsWith("google:"),
							revision: user.revision,
							data: JSON.parse(user.journal),
						}
					: null,
			);
		if (req.method === "GET" && p === "/api/share") {
			const row = sql("select journal from accounts where id=?").get(
				u.searchParams.get("user"),
			);
			const d = JSON.parse(row?.journal || "null"),
				lid = u.searchParams.get("list"),
				l = d?.lists.find((x) => x.id === lid && x.public);
			if (!(lid ? l : d?.prefs.public)) return send("Private or missing", 404);
			const items = (
				l
					? l.items.map((x) => d.items.find((i) => i.id === x.id))
					: d.items.filter((i) => i.fav)
			).map(({ title, year, category, cover }) => ({
				title,
				year,
				category,
				cover,
			}));
			return send({
				title: l?.title || d.prefs.name,
				description: l?.description || d.prefs.bio,
				items,
			});
		}
		if (
			req.method !== "POST" ||
			req.headers.origin !== "http://" + host ||
			req.headers["content-type"] !== "application/json"
		)
			return send("Forbidden", 403);
		let raw = "";
		req.setEncoding("utf8");
		for await (const chunk of req) {
			raw += chunk;
			if (raw.length > 8000000) return send("Backup exceeds 8 MB", 413);
		}
		const b = JSON.parse(raw);
		if (["/api/login", "/api/signup", "/api/reset"].includes(p)) {
			if (++attempts > 20) return send("Try again in a minute", 429);
			const email = z.email().max(254).parse(b.email.toLowerCase().trim()),
				password = z.string().min(10).max(200).parse(b.password);
			const a = sql("select * from accounts where email=?").get(email);
			const id = a?.id || key(),
				secret = await derive(password, id);
			let recovery;
			if (p === "/api/login") {
				if (!a || !timingSafeEqual(secret, Buffer.from(a.hash, "hex")))
					return send("Check your email and password", 401);
			} else {
				recovery = key();
				if (p === "/api/signup") {
					if (a) return send("Email already registered", 409);
					sql(
						"insert into accounts(id,email,hash,recovery) values(?,?,?,?)",
					).run(id, email, secret.toString("hex"), hash(recovery));
				} else {
					if (!a || a.recovery !== hash(b.code || ""))
						return send("Invalid recovery code", 401);
					sql("update accounts set hash=?,recovery=? where id=?").run(
						secret.toString("hex"),
						hash(recovery),
						id,
					);
					sql("delete from sessions where owner=?").run(id);
				}
			}
			const t = key();
			sql("insert into sessions values(?,?,?)").run(
				hash(t),
				id,
				Date.now() + 2592000000,
			);
			res.setHeader(
				"Set-Cookie",
				"tt=" + t + "; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000",
			);
			return send({ recovery });
		}
		if (!user) return send("Sign in again", 401);
		if (p === "/api/save") {
			const data = journal.parse(b.data);
			if (
				!sql(
					"update accounts set journal=?, revision=revision+1 where id=? and revision=?",
				).run(JSON.stringify(data), user.id, b.revision).changes
			)
				return send("Journal changed elsewhere. Reload before saving.", 409);
			return send({ revision: user.revision + 1 });
		}
		if (p === "/api/logout" || p === "/api/delete") {
			if (p.endsWith("delete")) {
				if (
					user.email.startsWith("google:")
						? b.password !== "DELETE"
						: !timingSafeEqual(
								await derive(b.password, user.id),
								Buffer.from(user.hash, "hex"),
							)
				)
					return send("Incorrect password", 403);
				sql("delete from accounts where id=?").run(user.id);
			}
			sql("delete from sessions where token=?").run(token);
			res.setHeader(
				"Set-Cookie",
				"tt=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/",
			);
			return send(true);
		}
		return send("Missing route", 404);
	} catch (e) {
		return send(
			e.code === "ENOENT" ? "Missing file" : "Invalid request or journal data",
			e.code === "ENOENT" ? 404 : 400,
		);
	}
}).listen(port, "127.0.0.1", () => console.log("http://127.0.0.1:" + port));
