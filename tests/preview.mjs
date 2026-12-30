// Run the staged handler and SPA together on a disposable loopback origin.
import { createServer } from "node:http";
import { readFile, readdir } from "node:fs/promises";
import { resolve, extname } from "node:path";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const stage = resolve(process.argv[2]);
assert.ok(stage.startsWith(resolve(".tools") + "/preview-"));
const { default: handler } = await import(stage + "/api/catalogue.js");
const config = JSON.parse(await readFile(stage + "/vercel.json", "utf8"));
const files = await readdir(stage, { recursive: true });
assert.ok(
	files.every(
		(x) => !/\.sqlite|\.env|references|\.mp4|\.map$|\.data\//i.test(x),
	),
);
const server = createServer(async (req, res) => {
	const u = new URL(req.url, "http://localhost");
	for (const { key, value } of config.headers.find((h) => h.source === "/(.*)")
		.headers)
		res.setHeader(key, value);
	if (u.pathname.startsWith("/api/")) {
		req.query = {
			...Object.fromEntries(u.searchParams),
			route: u.pathname.slice(5),
		};
		res.status = (n) => {
			res.statusCode = n;
			return res;
		};
		res.json = (data) => {
			res.setHeader("Content-Type", "application/json");
			res.end(JSON.stringify(data));
		};
		return handler(req, res);
	}
	const path = u.pathname === "/" ? "/index.html" : u.pathname;
	try {
		const body = await readFile(stage + "/public" + path);
		res.setHeader(
			"Content-Type",
			{
				".html": "text/html",
				".css": "text/css",
				".js": "text/javascript",
				".svg": "image/svg+xml",
			}[extname(path)] || "application/octet-stream",
		);
		res.end(body);
	} catch {
		res.writeHead(404).end();
	}
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const origin = "http://127.0.0.1:" + server.address().port;
const browser = await chromium.launch({
	args: ["--use-angle=metal", "--enable-gpu", "--enable-unsafe-swiftshader"],
});
try {
	const page = await browser.newPage({
		viewport: { width: 360, height: 740 },
		isMobile: true,
		hasTouch: true,
	});
	page.setDefaultTimeout(6500);
	const errors = [];
	await page.addInitScript(() => {
		document.addEventListener("securitypolicyviolation", (event) => {
			if (event.blockedURI === "eval") console.error("CSP dynamic code blocked");
		});
	});
	page.on("pageerror", (e) => errors.push(e.message));
	await page.route("**/auth/v1/settings", (route) =>
		route.fulfill({ json: { external: { google: true } } }),
	);
	page.on("console", (msg) => {
		if (
			/CSP dynamic code blocked|Couldn.t load texture|violates.*Content Security Policy|WebGL.*ERROR/i.test(
				msg.text(),
			)
		)
			errors.push(msg.text().slice(0, 180));
	});
	page.on("response", (res) => {
		if (/\/(models|room)\//.test(res.url()) && !res.ok())
			errors.push(res.url());
	});
	await page.goto(origin);
	await page.locator(".room[data-ready]").waitFor({ timeout: 30000 });
	assert.equal(await page.locator(".room[data-missing]").count(), 0);
	assert.deepEqual(errors, []);
	await page.goto(origin + "/#login");
	await page.getByText("Continue with Google").waitFor();
	await page.goto(origin + "/#settings");
	await page.getByLabel("Display name").fill("Guest fixture");
	for (const [width, height] of [
		[320, 640],
		[844, 390],
		[430, 932],
	]) {
		await page.setViewportSize({ width, height });
		for (const route of ["collections", "settings", "cloud"]) {
			await page.goto(origin + "/#" + route);
			await page.waitForTimeout(160);
			assert.ok(
				await page.evaluate(
					() => document.documentElement.scrollWidth <= innerWidth,
				),
				route + " " + width,
			);
		}
	}
	if (process.argv.includes("--history"))
		await (await import("./history-browser.mjs")).verifyHistory(
			browser,
			origin,
		);
	for (const path of [
		"/.env.local",
		"/.data/journal.sqlite",
		"/api/share",
		"/api/signup",
		"/server.mjs",
	])
		assert.equal((await fetch(origin + path)).status, 404);
	assert.deepEqual(errors, []);
	console.log(
		"Staged cloud sign-in, mobile settings, collections, private file and route checks passed",
		files.length,
	);
} finally {
	await browser.close();
	server.close();
}
