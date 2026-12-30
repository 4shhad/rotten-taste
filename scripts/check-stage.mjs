#!/usr/bin/env node
// Read-only structural preflight before linking. Still review new assets and run tests/preview.mjs.
import { hasLogo, stagedProvider } from "./tmdb-logo.mjs";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, lstatSync, realpathSync } from "node:fs";
import { resolve, relative, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = realpathSync(fileURLToPath(new URL("../", import.meta.url)));
const arg = process.argv[2];
if (!arg || arg === "--help") {
	console.log(
		"scripts/check-stage.mjs .tools/preview-NUMBER   (before linking, no uploads)",
	);
	process.exit(arg ? 0 : 2);
}
const stage = resolve(arg);
if (
	!/^\.tools\/preview-\d+$/.test(relative(root, stage)) ||
	realpathSync(stage) !== stage
)
	throw Error("Expected a real .tools/preview-NUMBER directory");
const assets = execFileSync("git", ["ls-files", "-z", "--", "public/"], {
	cwd: root,
	encoding: "utf8",
})
	.split("\0")
	.filter((key) => key && key !== "public/tmdb.svg");
const logo = hasLogo(join(root, "public/tmdb.svg"));
if (logo) assets.push("public/tmdb.svg");
if (readFileSync(join(stage, "tmdb.mjs"), "utf8") !== stagedProvider(logo))
	throw Error("Staged TMDB provider differs from the reviewed configuration");
const required = new Set([
	...assets,
	".vercelignore",
	"api/catalogue.js",
	"providers.mjs",
	"tmdb.mjs",
	"package.json",
	"vercel.json",
	"public/index.html",
]);
const dirs = new Set(["api", "public", "public/assets"]);
for (const file of assets) {
	const parts = file.split("/");
	for (let n = 2; n < parts.length; n++) dirs.add(parts.slice(0, n).join("/"));
}
let count = 0;
function walk(folder) {
	for (const name of readdirSync(folder)) {
		const path = join(folder, name),
			key = relative(stage, path),
			info = lstatSync(path);
		if (info.isDirectory() && dirs.has(key)) {
			walk(path);
			continue;
		}
		if (
			!info.isFile() ||
			!info.size ||
			/(^|\/)(\.env|\.git|\.data|references|refrences)|\.(map|sqlite|db|pem|key|log|blend)$/i.test(
				key,
			)
		)
			throw Error(`Unexpected entry: ${key}`);
		if (/^public\/assets\/clair-de-lune-[\w-]{8,}\.mp3$/.test(key)) {
			if (
				!readFileSync(path).equals(
					readFileSync(join(root, "src/audio/clair-de-lune.mp3")),
				)
			)
				throw Error("Homepage recording differs from the local source");
		} else if (
			!required.delete(key) &&
			!/^public\/assets\/[\w.-]+-[\w-]{8,}\.(js|css)$/.test(key)
		)
			throw Error(`Unreviewed path: ${key}`);
		if (
			key === "providers.mjs" ||
			(key.startsWith("public/") &&
				key !== "public/index.html" &&
				!key.startsWith("public/assets/"))
		) {
			if (!readFileSync(path).equals(readFileSync(join(root, key))))
				throw Error(`Stage differs from workspace: ${key}`);
		}
		count++;
	}
}
walk(stage);
if (required.size) throw Error(`Missing: ${[...required].join(", ")}`);
const handler = readFileSync(join(stage, "api/catalogue.js"), "utf8");
const source = readFileSync(join(root, "scripts/preview-api.mjs"), "utf8");
if (!handler.startsWith(source))
	throw Error("Staged gateway differs from workspace");
for (const line of handler
	.slice(source.length)
	.trim()
	.split("\n")
	.filter(Boolean)) {
	const match = /^initialPages\.set\("(books|songs|manga)",(.+)\);$/.exec(line);
	if (
		!match ||
		!JSON.parse(match[2]).rows?.every((row) => row.category === match[1])
	)
		throw Error("Unexpected gateway snapshot");
}
const html = readFileSync(join(stage, "public/index.html"), "utf8");
const entries = [...html.matchAll(/(?:src|href)="\/(assets\/[^"]+)"/g)].map(
	(m) => m[1],
);
if (
	!entries.some((s) => s.endsWith(".js")) ||
	entries.some(
		(s) =>
			!/^assets\/[\w.-]+$/.test(s) ||
			!lstatSync(join(stage, "public", s)).isFile(),
	)
)
	throw Error("Invalid client entry points");
console.log(
	count,
	"files checked,",
	assets.length,
	"reviewed public assets. Structural check only.",
);
