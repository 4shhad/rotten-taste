import { test } from "node:test";
import { generateKeyPairSync, sign } from "node:crypto";
import assert from "node:assert/strict";
import { verifyIdentity } from "../google.mjs";
test("Google token validation rejects wrong issuer, replay nonce, forged signature and expired claims", () => {
	const { publicKey, privateKey } = generateKeyPairSync("rsa", {
		modulusLength: 2048,
	});
	const keys = [
		{ ...publicKey.export({ format: "jwk" }), use: "sig", kid: "test" },
	];
	const encode = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
	function token(change = {}) {
		const s =
			encode({ kid: "test", alg: "RS256" }) +
			"." +
			encode({
				email: "a@example.test",
				email_verified: true,
				sub: "test-sub",
				nonce: "one",
				aud: "client",
				iss: "https://accounts.google.com",
				exp: Date.now() / 1000 + 300,
				...change,
			});
		return (
			s +
			"." +
			sign("RSA-SHA256", Buffer.from(s), privateKey).toString("base64url")
		);
	}
	const verify = (t) => verifyIdentity(t, keys, "one", "client");
	assert.equal(verify(token()).sub, "test-sub");
	for (const change of [
		{ iss: "bad" },
		{ aud: "wrong" },
		{ nonce: "wrong" },
		{ email_verified: false },
		{ exp: 0 },
	])
		assert.throws(() => verify(token(change)));
	assert.throws(() => verify(token().slice(0, -15)));
});
