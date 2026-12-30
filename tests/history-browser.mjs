import assert from "node:assert/strict";
import { packageZip } from "./history-package.mjs";
export async function verifyHistory(browser, origin) {
	for (const width of [360, 1366]) {
		const page = await browser.newPage({
			viewport: { width, height: 840 },
			isMobile: width === 360,
			hasTouch: width === 360,
		});
		try {
			page.setDefaultTimeout(22000);
			const errors = [];
			page.on("pageerror", (e) => errors.push(e.message));
			await page.addInitScript(() => sessionStorage.setItem("localOnly", "1"));
			await page.route("**/api/search?*", (r) => {
				const u = new URL(r.request().url()),
					cat = u.searchParams.get("cat");
				return r.fulfill({
					json:
						u.searchParams.get("page") === "1"
							? Array.from({ length: 12 }, (_, n) => ({
									id: cat + "-fixture-" + n,
									title: "Fixture " + cat + " " + n,
									category: cat,
									source: "Fixture",
									year: "2025",
									creator: "",
									genres: "",
									url: "",
									cover: origin + "/video-aisle0.webp",
								}))
							: [],
				});
			});
			let recovering = false;
			const metadata = [];
			await page.route("**/api/history?*", async (r) => {
				const u = new URL(r.request().url());
				const first = u.searchParams.get("q") === "Test Film";
				const id = u.searchParams.get("id");
				// Exercise unavailable artwork without waiting for 200 throttled batches.
				if (id?.startsWith("art:")) return r.fulfill({ status: 503, json: {} });
				if (id) metadata.push(id);
				while (!id && !recovering && !page.isClosed())
					await new Promise((resolve) => setTimeout(resolve, 100));
				if (!id) await new Promise((resolve) => setTimeout(resolve, 450));
				await r.fulfill({
					json: id
						? { runtime: id.startsWith("mal:") ? 25 : 120 }
						: [
								{
									id: "tmdb:movie:" + (first ? 1 : 2),
									title: first ? "Test Film" : "Later",
									year: first ? "1999" : "2020",
									category: "movies",
									source: "TMDB",
								},
							],
				});
			});
			const goto = (hash) => page.goto(origin + "/#" + hash);
			await goto("settings");
			const panel = page.locator("#history-import");
			const choose = panel.getByRole("button", { name: "Choose files" });
			await choose.waitFor();
			assert.ok((await choose.boundingBox()).y < 800);
			const fits = async () =>
				assert.ok(
					await page.evaluate(
						() => document.documentElement.scrollWidth <= innerWidth,
					),
					"overflow " + width,
				);
			const count = width === 360 ? 4 : 2004;
			const upload = () =>
				panel.getByLabel("Media history file").setInputFiles({
					name: "all.zip",
					mimeType: "application/zip",
					buffer: Buffer.from(packageZip(count - 4)),
				});
			await page.evaluate(() => {
				window.framesSeen = [];
				function sample(t) {
					window.framesSeen.push(t);
					if (window.framesSeen.length < 600) requestAnimationFrame(sample);
				}
				requestAnimationFrame(sample);
			});
			await upload();
			await panel
				.getByRole("status")
				.filter({ hasText: /Importing/ })
				.waitFor();
			for (const route of ["movies", "manga", "anime", "profile"]) {
				await goto(route);
				await page.locator(".import-status a").waitFor();
				await page.waitForTimeout(140);
			}
			const timings = await page.evaluate(() => {
				const delta = window.framesSeen
					.slice(1)
					.map((t, n) => t - window.framesSeen[n])
					.sort((a, b) => a - b);
				return {
					frames: delta.length,
					p95ms: delta[Math.floor(0.95 * delta.length)],
					posters: performance
						.getEntriesByType("resource")
						.filter((r) => r.name.includes("video-aisle0.webp")).length,
				};
			});
			console.log("Background navigation sample", width, timings);
			assert.ok(timings.frames > 0);
			recovering = true;
			await page.reload();
			await page.locator(".import-status a").click();
			await panel.getByText("Import complete").waitFor();
			await fits();
			await goto("anime");
			await page.waitForFunction(
				() =>
					JSON.parse(localStorage.getItem("time-v4:guest") || "null")?.totals
						?.total === 18540,
			);
			// Manga metadata can finish after the watch-time total is final.
			for (let n = 0; n < 220 && !metadata.includes("mal:manga:18"); n++)
				await page.waitForTimeout(100);
			assert.ok(metadata.includes("mal:manga:18"));
			const requests = metadata.length;
			await goto("profile");
			await page.getByText(new RegExp("Imported " + count + " ")).waitFor();
			await page.getByText("5.15 hours", { exact: true }).waitFor();
			await page.getByText("(5 hours and 9 minutes)").waitFor();
			await fits();
			await goto("stats");
			await page.getByText("5.15 hours", { exact: true }).waitFor();
			await fits();
			await page.reload();
			await page.getByText("5.15 hours", { exact: true }).waitFor();
			await page.waitForTimeout(500);
			assert.equal(metadata.length, requests);
			await goto("settings");
			await upload();
			await panel.getByText("Import complete").waitFor();
			await panel.getByText("Import report").click();
			await panel
				.getByText(new RegExp("Imported 0 · " + count + " skipped"))
				.waitFor();
			await panel.getByText("Import another export").click();
			await choose.waitFor();
			assert.deepEqual(errors, []);
			console.log(
				"Guest ZIP, background navigation, recovery, statistics and duplicate checks passed",
				width,
				count,
			);
		} finally {
			await page.close();
		}
	}
}
