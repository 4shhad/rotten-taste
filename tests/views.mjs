import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { empty, blank } from "../src/domain.ts";
globalThis.matchMedia = () => ({ matches: false });
const d = empty();
d.items = [
	"movies",
	"manga",
	"anime",
	"albums",
	"books",
	"games",
	"comics",
	"songs",
].flatMap((c) =>
	Array.from({ length: c === "movies" ? 96 : 6 }, (_, n) => ({
		...blank(c, "2026-01-02"),
		title: "Fixture " + c + " " + (n + 1),
		creator: "Test creator",
	})),
);
mkdirSync("test-results", { recursive: true });
const b = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
p.setDefaultTimeout(16000);
const base = "http://127.0.0.1:" + (process.env.PORT || 4173) + "/";
const shot = async (name) => {
	await p.waitForTimeout(630);
	await p.screenshot({ path: "test-results/" + name + ".jpg" });
};
try {
	await p.goto(base);
	await p.waitForSelector(".room[data-ready]");
	console.log(
		"scene ready ms",
		await p.evaluate(
			() => performance.getEntriesByName("room-assets-ready").at(-1).startTime,
		),
	);
	await p.evaluate(() => {
		window.raf = [];
		const sample = (t) => {
			window.raf.push(t);
			if (window.raf.length < 100) requestAnimationFrame(sample);
		};
		requestAnimationFrame(sample);
	});
	await p.mouse.move(100, 400);
	await p.waitForTimeout(2200);
	console.log(
		"Frame timings",
		await p.evaluate(() => {
			const gl = document.querySelector("canvas").getContext("webgl2"),
				ext = gl.getExtension("WEBGL_debug_renderer_info");
			const a = window.raf;
			return [
				a.length,
				a.at(-1) - a[0],
				(1000 * (a.length - 1)) / (a.at(-1) - a[0]),
				ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "unavailable",
			];
		}),
	);
	await p.evaluate(
		(data) => localStorage.setItem("guest-v1", JSON.stringify(data)),
		d,
	);
	await p.goto(base + "#movies");
	await p.reload();
	await p.waitForSelector(".rental");
	await p.getByLabel("My library only").check();
	await p.locator(".rental").hover();
	await p.mouse.wheel(0, 190);
	await p.waitForFunction(
		() => document.querySelector(".rental").getAttribute("data-column") !== "0",
	);
	await p.mouse.move(640, 442);
	await p.mouse.down();
	await p.mouse.move(412, 442, { steps: 10 });
	await p.mouse.up();
	assert.ok(
		Number(await p.locator(".rental").getAttribute("data-column")) >= 3,
	);
	await shot("rental-fixtures");
	for (const name of [
		"books",
		"manga",
		"albums",
		"games",
		"comics",
		"songs",
		"anime",
	]) {
		await p.goto(base + "#" + name);
		if (["albums", "books", "manga"].includes(name))
			await p.getByLabel("My library only").check();
		else if (name === "games") await p.locator(".gamePack").first().waitFor();
		else await p.locator(".card").first().waitFor();
		if (name === "manga") {
			await p.locator(".tankobon").first().click();
			await p.locator(".mangaInspect").waitFor();
			await p.locator(".putback").click();
		}
		if (name === "books") {
			await p.locator(".binding").first().press("Enter");
			await p.locator(".expanded .booknote").waitFor();
			await p.locator(".expanded .front").click();
			await p.getByRole("dialog").waitFor();
			await p.keyboard.press("Escape");
		}
		if (name === "albums") {
			const target = p.locator(".jewel").nth(1);
			const before = await target.evaluate(
				(e) => getComputedStyle(e).transform,
			);
			await target.press("ArrowRight");
			await p.locator(".jewel").nth(2).press("ArrowRight");
			await p.waitForTimeout(620);
			assert.notEqual(
				await target.evaluate((e) => getComputedStyle(e).transform),
				before,
			);
			await p.locator(".album-name").click();
			const cover = p.locator(".vinylDetail .cover");
			await cover.hover();
			await p.waitForTimeout(620);
			assert.notEqual(
				await cover.evaluate((e) => getComputedStyle(e, "::before").transform),
				"none",
			);
			await p.keyboard.press("Escape");
		}
		await shot(name + "-fixtures");
	}
	await p.goto(base + "#settings");
	await p.getByLabel("Media history file").setInputFiles({
		name: "anime.xml",
		mimeType: "application/xml",
		buffer: Buffer.from(
			"<myanimelist><anime><series_animedb_id>1</series_animedb_id><series_title>Import fixture</series_title><my_score>9</my_score><my_watched_episodes>3</my_watched_episodes><my_status>Watching</my_status></anime></myanimelist>",
		),
	});
	await p.getByText("Import complete", { exact: true }).waitFor();

	await p.getByLabel("Category name").fill("Theatre");
	await p.getByLabel("Progress unit").fill("acts");
	await p.getByLabel("Active status").fill("Watching");
	await p.getByLabel("Extra field name").fill("Venue");
	await p.getByText("Create category").click();
	await p.getByRole("button", { name: "Library" }).click();
	await p.getByRole("link", { name: "Theatre" }).click();
	await p.getByText("Manual entry").click();
	await p.getByLabel("Title", { exact: true }).fill("Play");
	await p.getByText("Save to library").click();
	await p.reload();
	await p.getByText("Play", { exact: true }).last().waitFor();
	await p.goto(base + "#settings");
	await p.getByLabel("Low power", { exact: false }).check();
	await p.getByText("Save settings").click();
	await p.getByRole("link", { name: "Room", exact: true }).click();
	await p.getByText("Theatre ↗", { exact: true }).waitFor();
	const fallback = await b.newPage();
	await fallback.addInitScript(() => {
		HTMLCanvasElement.prototype.getContext = () => null;
	});
	await fallback.goto(base);
	await fallback.getByText(/3D unavailable/).waitFor();
	console.log(
		"category fixture tests, input controls, import preview and WebGL fallback passed",
	);
} finally {
	await b.close();
}
