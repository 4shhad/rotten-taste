import { createHash } from "node:crypto";
import { lstatSync, readFileSync } from "node:fs";

// Pin the approved unmodified blue short SVG. Never download during a build.
export function hasLogo(path) {
	let info;
	try {
		info = lstatSync(path);
	} catch (error) {
		if (error.code === "ENOENT") return false;
		throw error;
	}
	if (
		!info.isFile() ||
		createHash("sha256").update(readFileSync(path)).digest("hex") !==
			"4698ff4b3cf7244ae04c08866c59bf86602cbe21bffe7ac72a4ddfe44552fcb9"
	)
		throw Error("Unexpected TMDB logo. See README.md for the approved SVG.");
	return true;
}

// The hosted server has no dependable filesystem access at request time.
export function stagedProvider(logo) {
	const source = readFileSync(new URL("../tmdb.mjs", import.meta.url), "utf8");
	return logo ? source : source + "\ndisableTMDB();\n";
}
