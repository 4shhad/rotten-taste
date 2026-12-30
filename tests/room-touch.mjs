import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const origin = process.env.TEST_ORIGIN || "http://127.0.0.1:4173/";
const output =
	"test-results/room-" + (origin.startsWith("https:") ? "preview" : "local");
await mkdir(output, { recursive: true });
const b = await chromium.launch({
	args: ["--use-angle=metal", "--enable-gpu", "--enable-unsafe-swiftshader"],
});
try {
	for (const phone of [false, true]) {
		const p = await b.newPage({
			viewport: phone
				? { width: 390, height: 844 }
				: { width: 1320, height: 860 },
			hasTouch: phone,
			isMobile: phone,
		});

		const failures = [],
			assets = new Set();
		p.on("pageerror", (e) => failures.push(e.message));
		p.on("console", (m) => {
			if (
				/Couldn't load texture|violates.*Content Security Policy|WebGL.*ERROR/i.test(
					m.text(),
				)
			)
				failures.push(m.text().slice(0, 120));
		});
		p.on("response", (r) => {
			if (/\/(room|models)\//.test(r.url())) {
				if (!r.ok()) failures.push(r.status());
				assets.add(new URL(r.url()).pathname);
			}
		});
		const response = await p.goto(origin);
		assert.equal(response.status(), 200);
		await p.locator(".room[data-ready]").waitFor();
		await p.waitForTimeout(450);
		assert.deepEqual(failures, []);
		assert.equal(
			[...assets].filter((path) => path.endsWith(".glb")).length,
			12,
		);
		assert.ok(assets.has("/models/margaery-rest.glb"));
		assert.equal(await p.locator(".room[data-missing]").count(), 0);
		const shot = (name) => p.screenshot({ path: output + "/" + name + ".png" });
		await shot(phone ? "portrait" : "desktop");
		console.log(
			phone ? "Portrait" : "Desktop",
			assets.size,
			"unique assets, no texture errors",
		);
		if (phone) {
			const dev = await p.context().newCDPSession(p);
			const touch = (type, x) =>
				dev.send("Input.dispatchTouchEvent", {
					type,
					touchPoints: x ? [{ x, y: 410 }] : [],
				});
			await touch("touchStart", 350);
			for (let x = 340; x >= 30; x -= 10) await touch("touchMove", x);
			await touch("touchEnd");
			await p.waitForTimeout(250);
			assert.equal(new URL(p.url()).hash, "");
			await shot("right");
			await p.setViewportSize({ width: 844, height: 390 });
			await p.waitForTimeout(450);
			await shot("landscape");
			await p.setViewportSize({ width: 390, height: 844 });
			await p.waitForTimeout(450);
			await p.touchscreen.tap(184, 410);
			const stats = await p.evaluate(async () => {
				const t = [];
				await new Promise((resolve) => {
					function step(now) {
						t.push(now);
						if (now - t[0] < 740) requestAnimationFrame(step);
						else resolve();
					}
					requestAnimationFrame(step);
				});
				return Math.round((1000 * (t.length - 1)) / (t.at(-1) - t[0]));
			});
			await p.waitForURL(origin + "#tv");
			await p.locator(".tvApartment .ribbon").waitFor();
			console.log(
				"Swipe, rotation and touch CRT transition passed. Animation frame callbacks/s",
				stats,
			);
		}
		await p.close();
	}
} finally {
	await b.close();
}
