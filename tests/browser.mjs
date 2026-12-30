import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
mkdirSync("test-results", { recursive: true });
const browser = await chromium.launch({
	args: ["--enable-unsafe-swiftshader"],
});
const base = "http://127.0.0.1:" + (process.env.PORT || 4173) + "/";
const page = await browser.newPage({ viewport: { width: 1320, height: 860 } });
page.setDefaultTimeout(20000);
const button = (name) => page.getByRole("button", { name, exact: true });
const shot = (name) =>
	page.screenshot({ path: "test-results/" + name + ".jpg", quality: 88 });
const errors = [];
page.on("requestfailed", (r) => console.log(r.url().slice(0, 60), r.failure()));
page.on("pageerror", (e) => errors.push(e.message));
page.on("dialog", (d) => {
	console.log("dialog", d.message().slice(0, 180));
	d.accept("All media");
});
try {
	await page.goto(base);
	await page.waitForSelector("canvas");
	await page.waitForFunction(
		() =>
			performance
				.getEntriesByType("resource")
				.filter((r) => r.name.endsWith(".glb")).length >= 10,
	);
	await page.waitForTimeout(2400);
	await shot("room");
	console.log(
		"performance",
		await page.evaluate(() => {
			const all = performance.getEntriesByType("resource");
			return {
				paint: performance
					.getEntriesByType("paint")
					.map((e) => [e.name, e.startTime]),
				size: all.reduce((a, r) => a + r.transferSize, 0),
				last: Math.max(...all.map((e) => e.responseEnd)),
			};
		}),
	);
	const hits = [];
	for (const [x, y] of [
		[576, 433],
		[371, 564],
		[199, 472],
		[192, 636],
		[486, 692],
		[878, 519],
		[853, 647],
		[1290, 625],
		[846, 239],
	]) {
		await page.mouse.move(x, y);
		await page.waitForTimeout(180);
		hits.push(await page.locator(".tip").innerText());
	}
	assert.deepEqual(
		hits,
		[
			"TV shows",
			"Movies",
			"Albums",
			"Books",
			"Manga",
			"Songs",
			"Video games",
			"Comics",
			"Anime",
		].map((s) => s + " ↗"),
	);
	console.log(hits);
	await page.mouse.click(580, 420);
	await page.waitForURL("**/#tv");
	await page.locator(".stage").waitFor();
	await page.waitForFunction(
		() =>
			Array.from(document.images).filter((i) => i.naturalWidth > 0).length >= 3,
		null,
		{ timeout: 60000 },
	);
	await button("Next").click();
	await button("Next").click();
	await page.waitForTimeout(1000);
	await shot("spiral");
	await page.locator(".stage").focus();
	await page.keyboard.press("ArrowLeft");
	assert.equal(await page.locator(".stage").getAttribute("aria-valuenow"), "2");
	await page.getByLabel("Search catalogue").fill("Severance");
	await page.getByRole("heading", { name: "Severance", exact: true }).waitFor();
	await button("Quick Add").click();
	await page.locator("dialog select").first().selectOption("Active");
	await page.getByLabel("Progress · episodes").fill("4");
	await button("Save to library").click();
	await button("Edit / log").click();
	await page.getByLabel("Rating / 10").selectOption("8.5");
	await page.locator("dialog textarea").first().fill("Test review");
	await page.getByText("Log a diary event").click();
	await page.getByRole("button", { name: /^Find an episode( on TVmaze)?$/ }).click();
	const picker = page.getByLabel("Episode", { exact: true });
	await picker.waitFor();
	await page.getByLabel("Season", { exact: true }).selectOption("1");
	await picker.selectOption({ index: 1 });
	const minutes = page.getByLabel("Minutes · blank if unknown");
	assert.equal(await minutes.inputValue(), "");
	await page.getByRole("button", { name: /Use episode runtime/ }).click();
	assert.ok(Number(await minutes.inputValue()) > 0);
	await picker.selectOption({ index: 2 });
	assert.equal(await minutes.inputValue(), "");
	await picker.selectOption({ index: 1 });
	await minutes.fill("49");
	await shot("episode");
	await button("Save changes").click();
	await page.locator("dialog").waitFor({ state: "detached" });
	await page.reload();
	await button("Edit / log").click();
	assert.equal(await page.getByLabel("Progress · episodes").inputValue(), "4");
	assert.equal(await page.getByLabel("Rating / 10").inputValue(), "8.5");
	assert.equal(
		await page.locator("dialog textarea").first().inputValue(),
		"Test review",
	);
	await button("Close").click();
	await page.getByRole("link", { name: "Diary", exact: true }).click();
	await page.getByText(/Severance · Session · 49 min · S1 E1/).waitFor();
	await shot("diary");
	await page.getByLabel("Broadcast market").selectOption("US");
	await page.getByLabel("Saved series only").check();
	await page.goto(base + "#recap");
	await page.locator(".yearprint").waitFor();
	await shot("recap");
	await page.getByRole("link", { name: "Collections", exact: true }).click();
	await button("New tier list").click();
	await button("+ Severance").click();
	await page.getByLabel("Tier", { exact: true }).selectOption("A");
	await page.reload();
	assert.equal(
		await page.getByLabel("Tier", { exact: true }).inputValue(),
		"A",
	);
	await button("Library").click();
	await page.getByRole("link", { name: "Books", exact: true }).click();
	await button("Manual entry").click();
	await page.getByLabel("Title", { exact: true }).fill("Browser test book");
	await button("Save to library").click();
	await page.getByRole("link", { name: "Collections", exact: true }).click();
	await page.getByText("All media", { exact: true }).click();
	await button("+ Browser test book").click();
	await page.reload();
	assert.equal(await page.locator("fieldset").count(), 2);
	await page.goBack();
	assert.match(page.url(), /#collections$/);
	const mobile = await browser.newPage({
		viewport: { width: 390, height: 844 },
		isMobile: true,
		hasTouch: true,
		reducedMotion: "reduce",
	});
	await mobile.goto(base);
	await mobile.getByRole("button", { name: "Library", exact: true }).tap();
	await mobile.getByRole("link", { name: "Movies", exact: true }).tap();
	await mobile.getByText("Manual entry").tap();
	await mobile.getByLabel("Title", { exact: true }).fill("Mobile film");
	await mobile.getByText("Save to library").tap();
	// Popular movies omit personal entries. Verify persistence in My library.
	await mobile.goto(base + "#library");
	await mobile.getByText("Mobile film", { exact: true }).last().waitFor();
	assert.ok(
		await mobile.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth,
		),
	);
	await mobile.screenshot({ path: "test-results/mobile.jpg" });
	await mobile.goto(base + "#movies");
	await mobile.route("**/api/search*", (r) => r.abort());
	await mobile.getByLabel("Search catalogue").fill("no network");
	await mobile.getByText(/Unavailable ·/).waitFor();
	assert.deepEqual(errors, []);
	console.log("Browser assertions passed");
} catch (e) {
	console.log(
		errors,
		await page
			.locator("body")
			.innerText()
			.then((v) => v.slice(0, 650)),
	);
	await shot("failure");
	throw e;
} finally {
	await browser.close();
}
