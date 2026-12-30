import { createHash, randomBytes, createPublicKey, verify } from "node:crypto";
const client = process.env.GOOGLE_CLIENT_ID || "",
	secret = process.env.GOOGLE_CLIENT_SECRET || "";
export const googleReady =
	/^[a-zA-Z0-9-]+\.apps\.googleusercontent\.com$/.test(client) &&
	secret.length >= 12;
const challenge = () => randomBytes(32).toString("base64url");
const pending = new Map();
const redirect = (host) => "http://" + host + "/api/google/callback";
const stateCookie =
	"tt_state=; Path=/api/google; HttpOnly; SameSite=Lax; Max-Age=0";
export function begin(host, res) {
	const state = challenge(),
		nonce = challenge(),
		verifier = challenge();
	for (const [k, v] of pending) if (v.expiry < Date.now()) pending.delete(k);
	if (pending.size >= 32) throw Error("Please wait");
	pending.set(state, { nonce, verifier, expiry: Date.now() + 300000 });
	const params = new URLSearchParams({
		response_type: "code",
		scope: "openid email",
		client_id: client,
		redirect_uri: redirect(host),
		state,
		nonce,
		code_challenge_method: "S256",
		code_challenge: createHash("sha256").update(verifier).digest("base64url"),
	});
	res.writeHead(302, {
		"Set-Cookie":
			"tt_state=" +
			state +
			"; Path=/api/google; HttpOnly; SameSite=Lax; Max-Age=300",
		Location: "https://accounts.google.com/o/oauth2/v2/auth?" + params,
		"Cache-Control": "no-store",
	});
	res.end();
}
export function verifyIdentity(jwt, keys, nonce, audience) {
	const parts = jwt.split(".");
	if (parts.length !== 3) throw Error("Token");
	const read = (s) => JSON.parse(Buffer.from(s, "base64url"));
	const header = read(parts[0]),
		jwk = keys.find(
			(k) => k.kid === header.kid && k.kty === "RSA" && k.use === "sig",
		);
	if (
		header.alg !== "RS256" ||
		!jwk ||
		!verify(
			"RSA-SHA256",
			Buffer.from(parts.slice(0, 2).join(".")),
			createPublicKey({ key: jwk, format: "jwk" }),
			Buffer.from(parts[2], "base64url"),
		)
	)
		throw Error("Signature");
	const claims = read(parts[1]);
	if (
		!["accounts.google.com", "https://accounts.google.com"].includes(
			claims.iss,
		) ||
		claims.aud !== audience ||
		claims.nonce !== nonce ||
		!(claims.exp > Date.now() / 1000) ||
		!claims.email_verified ||
		!claims.email ||
		!claims.sub
	)
		throw Error("Claims");
	return claims;
}
export async function complete(host, cookie, query) {
	const state = query.get("state"),
		entry = pending.get(state);
	if (
		!entry ||
		entry.expiry < Date.now() ||
		!cookie?.split("; ").includes("tt_state=" + state) ||
		!query.get("code")
	)
		throw Error("State");
	pending.delete(state);
	const body = new URLSearchParams({
		code: query.get("code"),
		client_id: client,
		client_secret: secret,
		redirect_uri: redirect(host),
		grant_type: "authorization_code",
		code_verifier: entry.verifier,
	});
	const opt = { signal: AbortSignal.timeout(12000), redirect: "error" };
	const [tokens, keys] = await Promise.all([
		fetch("https://oauth2.googleapis.com/token", {
			...opt,
			method: "POST",
			body,
		}),
		fetch("https://www.googleapis.com/oauth2/v3/certs", opt),
	]);
	if (!tokens.ok || !keys.ok) throw Error("Authentication");
	return verifyIdentity(
		(await tokens.json()).id_token,
		(await keys.json()).keys,
		entry.nonce,
		client,
	);
}
export { stateCookie };
