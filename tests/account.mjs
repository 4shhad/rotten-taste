import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const port = 44181;
const child = spawn(process.execPath, ["server.mjs"], {
	env: { ...process.env, DB_PATH: ":memory:", PORT: String(port) },
});
await once(child.stdout, "data");
const b = await chromium.launch(),
	p = await b.newPage({ viewport: { width: 390, height: 844 } });
const base = "http://127.0.0.1:" + port + "/";
const password = randomUUID(),
	email = "local@example.test";
let code = "";
p.on("dialog", async (d) => {
	if (d.message().includes("recovery code")) {
		code = d.defaultValue();
		await d.accept();
	} else if (d.message().includes("Confirm your password"))
		await d.accept(password);
	else if (d.type() === "confirm") await d.accept();
	else {
		console.error("Unexpected dialog", d.type());
		await d.dismiss();
	}
});
const click = async (label) =>
	p.getByText(label, { exact: true }).first().click();
async function credentials() {
	await p.getByLabel("Email").fill(email);
	await p.locator("input[type=password]").fill(password);
	await Promise.all([p.waitForEvent("load"), click("Continue")]);
	await p.waitForURL("**/#profile");
	await p.getByText("Edit profile").waitFor();
}
try {
	await p.goto(base + "#login");
	await click("Create account");
	await credentials();
	assert.equal(code.length, 64);
	await p.goto(base + "#movies");
	await click("Manual entry");
	await p.getByLabel("Title", { exact: true }).fill("Account fixture");
	await click("Save to library");
	await p.getByRole("dialog").waitFor({ state: "detached" });
	await p.goto(base + "#settings");
	await Promise.all([p.waitForEvent("load"), click("Sign out")]);
	await p.waitForURL(base + "#");
	await p.goto(base + "#login");
	await credentials();
	await p.goto(base + "#library");
	await p.getByText("Account fixture", { exact: true }).first().waitFor();
	await click("Edit / log");
	await click("Delete");
	await p.getByRole("button", { name: "Undo" }).click();
	await p.reload();
	await p.getByText("Account fixture", { exact: true }).first().waitFor();
	await p.goto(base + "#albums");
	await p.getByLabel("View", { exact: true }).selectOption("List");
	await p.locator("article .card").first().click();
	await p.locator("dialog summary").filter({ hasText: "Track list" }).click();
	await p
		.getByRole("checkbox", { name: "Blowin' in the Wind", exact: true })
		.check();
	await click("Save to library");
	await p.getByRole("dialog").waitFor({ state: "detached" });
	await p.reload();
	await p.getByLabel("My library only").check();
	await click("Edit / log");
	await p.locator("dialog summary").filter({ hasText: "Track list" }).click();
	assert.ok(
		await p.getByRole("checkbox", { name: /Blowin' in the Wind/ }).isDisabled(),
	);
	await click("Delete");
	await p.getByRole("dialog").waitFor({ state: "detached" });
	await p.goto(base + "#songs");
	await p.getByText("Blowin' in the Wind", { exact: true }).first().waitFor();
	const me = await (await p.request.get(base + "api/me")).json();
	const song = me.data.items.find((i) => i.category === "songs");
	assert.equal(song.albumId, undefined);
	assert.equal(song.events.length, 0);
	await p.goto(base + "#settings");
	await Promise.all([p.waitForEvent("load"), click("Delete account")]);
	await p.waitForURL(base + "#");
	assert.equal(await (await p.request.get(base + "api/me")).json(), null);
	console.log(
		"Account signup, private save, sign out, sign in, delete, undo, reload and account removal passed on temporary in-memory database",
	);
} finally {
	await b.close();
	child.kill();
}
