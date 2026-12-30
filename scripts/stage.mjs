// Create a new allowlisted preview directory. Never copy the working tree.
import { hasLogo, stagedProvider } from "./tmdb-logo.mjs";
import { appendFile, cp, mkdir, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
if (
	process.env.VITE_SUPABASE_PUBLISHABLE_KEY &&
	!process.env.VITE_SUPABASE_PUBLISHABLE_KEY.startsWith("sb_publishable_")
)
	throw Error("A publishable client key is required");
const stage = ".tools/preview-" + Date.now();
await mkdir(stage, { recursive: true });
const url = process.env.VITE_SUPABASE_URL || "";
if (url && !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url))
	throw Error("Invalid cloud origin");
execFileSync(
	"node_modules/.bin/vite",
	["build", "--outDir", stage + "/public"],
	{ env: { ...process.env, VITE_HOSTED: "1" }, stdio: "inherit" },
);
// Linking a Vercel project can create a local OIDC .env file.
await writeFile(stage + "/.vercelignore", ".env*\n.git*\n.vercel/\n");
await mkdir(stage + "/api");
await cp("providers.mjs", stage + "/providers.mjs");
await writeFile(stage + "/tmdb.mjs", stagedProvider(hasLogo(stage + "/public/tmdb.svg")));
await cp("scripts/preview-api.mjs", stage + "/api/catalogue.js");
// Optional cold-start cache for slow public listings only. No image bytes,
// saved items, searches, credentials or movies go into the snapshot.
if (process.argv.includes("--warm-shelves")) {
	const { search } = await import("../providers.mjs");
	for (const cat of ["books", "songs", "manga"]) {
		try {
			const rows = await search(cat, "", 1);
			const source = cat === "songs" ? "Wikidata" : "Open Library";
			if (
				rows.length &&
				rows.every((r) => r.category === cat && r.source === source)
			) {
				await appendFile(
					stage + "/api/catalogue.js",
					"\ninitialPages.set(" +
						JSON.stringify(cat) +
						"," +
						JSON.stringify({ time: Date.now(), rows }) +
						");\n",
				);
				console.log("Cached public page", cat, rows.length);
			}
		} catch {
			console.warn("Using live lookup for", cat);
		}
	}
}
await writeFile(
	stage + "/package.json",
	JSON.stringify({ private: true, type: "module", engines: { node: "24.x" } }),
);
await writeFile(
	stage + "/vercel.json",
	JSON.stringify({
		framework: null,
		outputDirectory: "public",
		rewrites: [
			{
				source:
					"/api/:path(me|options|history|book|episodes|television|schedule|search)",
				destination: "/api/catalogue?route=:path",
			},
		],
		headers: [
			{
				source: "/assets/(.*)",
				headers: [
					{ key: "Cache-Control", value: "public,max-age=31536000,immutable" },
				],
			},
			{
				source: "/(.*)",
				headers: [
					{ key: "X-Content-Type-Options", value: "nosniff" },
					{ key: "Referrer-Policy", value: "no-referrer" },
					{
						key: "Content-Security-Policy",
						value:
							"default-src 'self'; img-src 'self' https: data: blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' blob: " +
							url +
							"; frame-ancestors 'none'; worker-src 'self' blob:",
					},
				],
			},
		],
	}),
);
console.log(stage);
