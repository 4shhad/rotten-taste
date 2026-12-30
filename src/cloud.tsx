import { useEffect, useState } from "react";
import { journal, type Data } from "./schema";
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const configured = !!(
	/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) &&
	/^sb_publishable_/.test(key)
);
const callback = location.origin + "/";
const connect = async () => {
	const { createClient } = await import("@supabase/supabase-js");
	return createClient(url, key, {
		auth: { flowType: "pkce", detectSessionInUrl: false },
	});
};
let client: ReturnType<typeof connect> | undefined;
const db = () => (client ??= connect());
let owner = "";
let issue = "";
export const online = () => !!owner;
function check(error: { message: string } | null) {
	if (error) throw Error(error.message);
}
export async function startCloud() {
	if (!configured || sessionStorage.getItem("localOnly") === "1") return null;
	const c = await db();
	const params = new URLSearchParams(location.search);
	const hash = new URLSearchParams(location.hash.slice(1));
	const denied = params.get("error") || hash.get("error");
	const reason = params.get("error_code") || hash.get("error_code");
	const description =
		params.get("error_description") || hash.get("error_description") || "";
	if (denied || reason) {
		const emailLink =
			reason === "otp_expired" ||
			/expired|invalid.*link|email link|one.time|otp/i.test(description);
		const google = sessionStorage.getItem("google-pending");
		if (emailLink) {
			issue =
				"This email link has expired or was already used. Try signing in with your password. If needed, request a new confirmation or password reset.";
		} else if (
			denied === "access_denied" &&
			google &&
			Date.now() - Number(google) < 15 * 60 * 1000
		) {
			issue = "Google sign-in cancelled. You can try again.";
		} else {
			issue =
				"Sign-in could not finish. If you confirmed your email, try signing in with your password. For recovery, request a new link.";
		}
		history.replaceState(null, "", "/#cloud");
	}
	if (denied || reason || params.has("code"))
		sessionStorage.removeItem("google-pending");
	const code = denied || reason ? null : params.get("code");
	if (code) {
		// Recovery emails often open in a new tab. The PKCE verifier carries
		// the flow type across tabs, unlike a tab-local flag.
		let recovery = false;
		const { data: listener } = c.auth.onAuthStateChange((event) => {
			if (event === "PASSWORD_RECOVERY") recovery = true;
		});
		const { error } = await c.auth.exchangeCodeForSession(code).finally(() => {
			listener.subscription.unsubscribe();
		});
		history.replaceState(null, "", recovery ? "/#cloud" : "/#settings");
		if (error) {
			issue =
				"This link could not start a session. Your email may already be confirmed. Try signing in with your password. For recovery, request and open a fresh link in the same browser.";
			history.replaceState(null, "", "/#cloud");
		}
	}
	const { data, error } = await c.auth.getSession();
	check(error);
	if (!data.session) return null;
	const u = await c.auth.getUser();
	check(u.error);
	if (!u.data.user) throw Error("Sign in again");
	owner = u.data.user.id;
	c.auth.onAuthStateChange((event, session) => {
		if (
			event === "SIGNED_OUT" ||
			(event === "SIGNED_IN" && session?.user.id !== owner)
		) {
			document.getElementById("root")?.replaceChildren();
			history.replaceState(null, "", "/");
			location.reload();
		}
	});
	const result = await c
		.from("journals")
		.select("data,revision")
		.eq("owner", owner)
		.maybeSingle();
	check(result.error);
	return {
		id: owner,
		email: u.data.user.email,
		google: false,
		data: result.data ? journal.parse(result.data.data) : null,
		revision: result.data?.revision || 0,
	};
}
export async function cloudRevision() {
	if (!owner) return 0;
	const c = await db();
	const result = await c
		.from("journals")
		.select("revision")
		.eq("owner", owner)
		.maybeSingle();
	check(result.error);
	return Number(result.data?.revision || 0);
}
export async function writeCloud(data: Data, revision: number) {
	const c = await db();
	const auth = await c.auth.getUser();
	check(auth.error);
	if (!owner || auth.data.user?.id !== owner)
		throw Error("Account changed. Reload before saving.");
	const record = { data: journal.parse(data), revision: revision + 1 };
	const table = c.from("journals");
	const result = await (revision
		? table.update(record).eq("owner", owner).eq("revision", revision)
		: table.insert({ ...record, owner })
	)
		.select("revision")
		.maybeSingle();
	if (result.error?.code === "23505" || (!result.error && !result.data))
		throw Error("Another device saved first. Reload to see its changes.");
	check(result.error);
	return record;
}
export async function leaveCloud(remove = false) {
	const c = await db();
	if (remove) check((await c.rpc("remove_own_account")).error);
	const { error } = await c.auth.signOut({ scope: "local" });
	if (!remove) check(error);
	history.replaceState(null, "", "/");
	location.reload();
}
export function Cloud() {
	const [msg, set] = useState(issue);
	const [google, enable] = useState(false);
	useEffect(() => {
		if (!configured || online()) return;
		const controller = new AbortController();
		fetch(url + "/auth/v1/settings", {
			headers: { apikey: key },
			signal: controller.signal,
			cache: "no-store",
		})
			.then((response) => (response.ok ? response.json() : null))
			.then((result) => {
				if (!controller.signal.aborted)
					enable(result?.external?.google === true);
			})
			.catch(() => {});
		return () => controller.abort();
	}, []);
	const [busy, wait] = useState(false);
	if (sessionStorage.getItem("localOnly") === "1")
		return (
			<main>
				<p>
					Cloud access is paused in this tab.{" "}
					<a href="#settings">Reconnect in Settings</a>
				</p>
			</main>
		);
	if (!configured)
		return (
			<main>
				Cloud access is unconfigured. <a href="#settings">Local settings</a>
			</main>
		);
	return (
		<main className="narrow">
			<h1>Cloud journal</h1>
			<p>
				Local journals stay on this device. To move a copy, export JSON in local
				Settings first, then import it into your empty cloud journal. The export
				includes private notes.
			</p>
			<form
				onSubmit={async (e) => {
					e.preventDefault();
					const f = new FormData(e.currentTarget);
					const action = (e.nativeEvent as SubmitEvent).submitter?.getAttribute(
						"value",
					);
					const email = String(f.get("email") || "");
					const password = String(f.get("password") || "");
					wait(true);
					try {
						const { auth } = await db();
						if (action === "google" && google) {
							sessionStorage.setItem("google-pending", String(Date.now()));
							check(
								(
									await auth.signInWithOAuth({
										provider: "google",
										options: { redirectTo: callback },
									})
								).error,
							);
							return;
						}
						sessionStorage.removeItem("google-pending");
						if (action === "resend") {
							if (!email) throw Error("Enter your email");
							check(
								(
									await auth.resend({
										type: "signup",
										email,
										options: { emailRedirectTo: callback },
									})
								).error,
							);
							set(
								"If confirmation is pending, open the newest email in this browser.",
							);
							return;
						}
						if (action === "recover") {
							if (!email) throw Error("Enter your email");
							check(
								(
									await auth.resetPasswordForEmail(email, {
										redirectTo: callback,
									})
								).error,
							);
							set("Open the recovery email in this browser.");
							return;
						}
						if (password.length < 10)
							throw Error("Use at least ten characters.");
						if (online()) {
							check((await auth.updateUser({ password })).error);
						} else if (action === "register") {
							const r = await auth.signUp({
								email,
								password,
								options: { emailRedirectTo: callback },
							});
							check(r.error);
							if (!r.data.session) {
								set("Check your email and verify in this browser.");
								return;
							}
						} else
							check((await auth.signInWithPassword({ email, password })).error);
						location.replace(callback + "#settings");
						location.reload();
					} catch (e) {
						set(String(e));
					} finally {
						wait(false);
					}
				}}
			>
				{!online() && (
					<label>
						Email
						<input name="email" type="email" autoComplete="email" />
					</label>
				)}
				<label>
					{online() ? "New password" : "Password"}
					<input
						type="password"
						name="password"
						autoComplete={online() ? "new-password" : "current-password"}
					/>
				</label>
				<div className="line">
					<button type="submit" disabled={busy}>
						{online() ? "Change password" : "Sign in"}
					</button>
					{!online() && (
						<>
							<button type="submit" disabled={busy} value="register">
								Register
							</button>
							<button type="submit" disabled={busy} value="resend">
								Resend confirmation
							</button>
							<button type="submit" disabled={busy} value="recover">
								Reset password
							</button>
							{google && (
								<button
									type="submit"
									formNoValidate
									disabled={busy}
									value="google"
								>
									Continue with Google
								</button>
							)}
						</>
					)}
				</div>
				<p role="status">{msg}</p>
			</form>
		</main>
	);
}

// Derived snapshots are disposable. Missing migration must never block a journal save.
import { version, type Checkpoint } from "./timeStore";
export function timeSync() {
	const id = owner;
	let disabled = false;
	return {
		async read(): Promise<Checkpoint | undefined> {
			const c = await db();
			const { data, error } = await c
				.from("lifetime_cache")
				.select("payload")
				.eq("owner", id)
				.maybeSingle();
			if (error?.code === "PGRST205" || error?.code === "42P01")
				disabled = true;
			if (error || owner !== id || data?.payload?.version !== version) return;
			return data.payload;
		},
		async write(cp: Checkpoint) {
			if (disabled || owner !== id) return;
			const c = await db();
			const { error } = await c
				.from("lifetime_cache")
				.upsert({
					owner: id,
					revision: Number(cp.revision),
					payload: { ...cp, version },
				});
			check(error);
		},
	};
}
