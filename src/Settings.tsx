import type { ImportJob } from "./importJob";
import { readHomeMusic, saveHomeMusic } from "./homeMusic";
import { HistoryImport } from "./HistoryImport";
import { readMangaSound, saveMangaSound } from "./mangaSoundPrefs";
import {
	preference,
	preferenceKey,
	saveEnvironment,
	type Preference,
} from "./environment";
import { online, leaveCloud, configured } from "./cloud";
import { useEffect, useState, useSyncExternalStore } from "react";
import { api, builtins, day, empty, uid } from "./domain";
import { download, preview } from "./backup";
import { Upload } from "./Editor";
import type { Data, Prefs } from "./schema";
import { audio } from "./sound";
export function Login() {
	const [mode, M] = useState("login"),
		[google, G] = useState(false);
	useEffect(() => {
		api("options")
			.then((o) => G(o.google))
			.catch(() => G(false));
	}, []);
	return (
		<main className="narrow">
			{configured && <a href="#cloud">Sign in to a cloud journal</a>}
			<h1>
				{mode === "login"
					? "Sign in"
					: mode === "signup"
						? "Create account"
						: "Reset password"}
			</h1>
			<p>
				Local accounts on this Mac. Guest entries stay in this browser. Export
				them first to move them into an account.
			</p>
			<form
				onSubmit={async (e) => {
					e.preventDefault();
					try {
						const result = await api(
							mode,
							Object.fromEntries(new FormData(e.currentTarget)),
						);
						if (result.recovery)
							prompt(
								"Save this private recovery code securely. It is shown only once.",
								result.recovery,
							);
						history.replaceState(null, "", "#profile");
						location.reload();
					} catch (err) {
						alert(String(err));
					}
				}}
			>
				<label>
					Email
					<input type="email" required name="email" />
				</label>
				<label>
					{mode === "reset" ? "New password" : "Password"}
					<input
						type="password"
						minLength={10}
						maxLength={200}
						required
						name="password"
						autoComplete={
							mode === "login" ? "current-password" : "new-password"
						}
					/>
				</label>
				{mode === "reset" && (
					<label>
						Recovery code
						<input required name="code" />
					</label>
				)}
				<button type="submit" className="primary">
					Continue
				</button>
			</form>
			{google && (
				<p>
					<a href="/api/google">Continue with Google</a> · Separate journal from
					password accounts
				</p>
			)}
			<div className="line">
				{["login", "signup", "reset"]
					.filter((x) => x !== mode)
					.map((x) => (
						<button type="button" key={x} onClick={() => M(x)}>
							{x === "login"
								? "Sign in"
								: x === "signup"
									? "Create account"
									: "Forgot password"}
						</button>
					))}
			</div>
		</main>
	);
}
function subscribeEnvironment(refresh: () => void) {
	window.addEventListener("storage", refresh);
	window.addEventListener(preferenceKey, refresh);
	return () => {
		window.removeEventListener("storage", refresh);
		window.removeEventListener(preferenceKey, refresh);
	};
}

export function Settings({
	job,
	fromMovies,
	d,
	save,
	email,
	google,
	previewRoom,
}: {
	google: boolean;
	job: ImportJob;
	d: Data;
	save: (d: Data) => Promise<boolean | undefined>;
	email: string;
	fromMovies: boolean;
	previewRoom: (p: Prefs) => void;
}) {
	const [music, setMusic] = useState(readHomeMusic);
	function changeMusic(change: Partial<typeof music>) {
		const next = { ...music, ...change };
		setMusic(next);
		saveHomeMusic(next);
	}
	const [ambience, setAmbience] = useState(readMangaSound);
	function changeAmbience(change: Partial<typeof ambience>) {
		const next = { ...ambience, ...change };
		saveMangaSound(next);
		setAmbience(next);
	}
	const environment = useSyncExternalStore(subscribeEnvironment, preference);
	const [p, P] = useState(d.prefs),
		[imported, H] = useState<ReturnType<typeof preview>>();
	function check(k: keyof Prefs, label: string) {
		return (
			<label>
				<input
					type="checkbox"
					checked={!!p[k]}
					onChange={() => P({ ...p, [k]: !p[k] })}
				/>{" "}
				{label}
			</label>
		);
	}
	function range(k: "volume" | "light", min: number, max: number) {
		return (
			<label>
				{k === "volume" ? "Volume" : "Daylight"}
				<input
					type="range"
					step=".05"
					min={min}
					max={max}
					value={p[k]}
					onChange={(e) => P({ ...p, [k]: +e.target.value })}
				/>
			</label>
		);
	}
	return (
		<main className="narrow">
			<h1>Settings</h1>
			<HistoryImport d={d} job={job} />
			{sessionStorage.getItem("localOnly") && (
				<button
					type="button"
					onClick={() => {
						sessionStorage.removeItem("localOnly");
						location.reload();
					}}
				>
					Reconnect cloud
				</button>
			)}
			{configured && (
				<a href="#cloud">
					{online()
						? "Cloud journal · Change password"
						: "Sign in to a cloud journal"}
				</a>
			)}
			<p>
				{email || "Guest · stored in this browser only"} ·{" "}
				{email ? (
					<button
						type="button"
						onClick={async () => {
							if (online()) return leaveCloud();
							await api("logout", {});
							history.replaceState(null, "", "#");
							location.reload();
						}}
					>
						Sign out
					</button>
				) : (
					<a href="#login">Sign in or create account</a>
				)}
			</p>
			<form
				onSubmit={(e) => {
					e.preventDefault();
					save({ ...d, prefs: p });
					audio(p);
				}}
			>
				<h2>Reading speed</h2>
				<div className="fields">
					<label>
						Books · words per minute
						<input
							type="number"
							min="1"
							max="3000"
							value={p.bookSpeed ?? 250}
							onChange={(e) => P({ ...p, bookSpeed: +e.target.value })}
						/>
					</label>
					<label>
						Manga · pages per minute
						<input
							type="number"
							min=".1"
							max="100"
							step=".1"
							value={p.mangaSpeed ?? 3}
							onChange={(e) => P({ ...p, mangaSpeed: +e.target.value })}
						/>
					</label>
				</div>
				<label>
					Display name
					<input
						value={p.name}
						onChange={(e) => P({ ...p, name: e.target.value })}
					/>
				</label>
				<label>
					Bio
					<textarea
						value={p.bio}
						onChange={(e) => P({ ...p, bio: e.target.value })}
					/>
				</label>
				<Upload label="Avatar" set={(avatar) => P({ ...p, avatar })} />
				{email &&
					!online() &&
					check(
						"public",
						"Share display name, bio and favourite covers on this Mac",
					)}
				<label>
					Time zone
					<select
						value={p.zone}
						onChange={(e) => P({ ...p, zone: e.target.value })}
					>
						{[
							...new Set([
								p.zone,
								"UTC",
								...Intl.supportedValuesOf("timeZone"),
							]),
						].map((z) => (
							<option key={z}>{z}</option>
						))}
					</select>
				</label>
				<div className="fields">
					<label>
						Default view
						<select
							value={p.view}
							onChange={(e) =>
								P({ ...p, view: e.target.value as Prefs["view"] })
							}
						>
							{["Studio", "Grid", "List"].map((v) => (
								<option key={v}>{v}</option>
							))}
						</select>
					</label>
					<label>
						Preferred category
						<select
							value={p.preferred}
							onChange={(e) => P({ ...p, preferred: e.target.value })}
						>
							<option value="">None</option>
							{[...builtins, ...d.custom].map((c) => (
								<option key={c.id} value={c.id}>
									{c.name}
								</option>
							))}
						</select>
					</label>
				</div>
				<h2>Homepage Music</h2>
				<div className="fields">
					<label>
						<input
							type="checkbox"
							checked={music.muted}
							onChange={(e) => changeMusic({ muted: e.target.checked })}
						/>
						Mute homepage music
					</label>
					<label>
						Homepage Music volume · {music.volume}%
						<input
							type="range"
							min="0"
							max="100"
							step="1"
							value={music.volume}
							aria-valuetext={music.volume + "%"}
							onChange={(e) => changeMusic({ volume: e.target.valueAsNumber })}
						/>
					</label>
					<small>
						Clair de Lune plays only on the homepage. Preferences are saved on
						this device.
					</small>
				</div>
				<h2>Manga store</h2>
				<div className="fields">
					<label>
						<input
							type="checkbox"
							checked={ambience.enabled}
							onChange={(e) => changeAmbience({ enabled: e.target.checked })}
						/>
						Manga ambience
					</label>
					<label>
						Ambient volume · {ambience.volume}%
						<input
							type="range"
							min="0"
							max="100"
							value={ambience.volume}
							onChange={(e) =>
								changeAmbience({ volume: e.target.valueAsNumber })
							}
						/>
					</label>
					<small>
						Saved on this device. Tap inside Manga to start sound if needed.
					</small>
					<a href="#manga">Open Manga</a>
				</div>
				<h2>Room</h2>
				<div className="fields">
					<label>
						Environment Mode
						<select
							value={environment}
							onChange={(e) => saveEnvironment(e.target.value as Preference)}
						>
							<option value="auto">Automatic</option>
							<option value="day">Always Day</option>
							<option value="night">Always Night</option>
						</select>
						<small>
							Movies and TV shows · Saved immediately on this device. Automatic uses day
							mode from 7 AM to 7 PM local time.
						</small>
					</label>
					{fromMovies && <a href="#movies">Back to Movies</a>}
					{check("motion", "Camera and browsing motion")}
					{check("lite", "Low power · skip 3D room")}
					{check("originalRoom", "Use original room (11 Dec backup)")}
					{check("plant", "Plant on television")}
					{check("art", "Alternate prints")}
					{check("layout", "Cup on right")}
					{range("light", 0.5, 1.5)}
					{check("sound", "Enable sound")}
					<label>
						<input type="checkbox" disabled checked={false} />
						Ambient hum (disabled)
					</label>
					{check("effects", "Interaction sounds")}
					{range("volume", 0, 1)}
				</div>
				<div className="line">
					<button type="button" onClick={() => previewRoom(p)}>
						Preview room
					</button>
					<button
						type="button"
						onClick={() => {
							const { originalRoom, plant, art, layout, light, lite, motion } =
								empty().prefs;
							P({
								...p,
								originalRoom,
								plant,
								art,
								layout,
								light,
								lite,
								motion,
							});
						}}
					>
						Reset room
					</button>
					<button type="submit" className="primary">
						Save settings
					</button>
				</div>
			</form>
			<h2>Custom categories</h2>
			<form
				onSubmit={(e) => {
					e.preventDefault();
					const f = new FormData(e.currentTarget);
					const get = (k: string) => String(f.get(k)).trim();
					if (
						!get("name") ||
						[...builtins, ...d.custom].some(
							(c) => c.name.toLowerCase() === get("name").toLowerCase(),
						)
					)
						return alert("Choose a unique name");
					save({
						...d,
						custom: [
							...d.custom,
							{
								id: uid(),
								name: get("name"),
								unit: get("unit"),
								verb: get("verb"),
								field: get("field"),
								shape: get("shape"),
							},
						],
					});
					e.currentTarget.reset();
				}}
			>
				<div className="fields">
					{["name", "unit", "verb", "field"].map((k, j) => (
						<label key={k}>
							{
								[
									"Category name",
									"Progress unit",
									"Active status",
									"Extra field name",
								][j]
							}
							<input required name={k} />
						</label>
					))}
					<label>
						Cover format
						<select name="shape">
							<option>Portrait</option>
							<option>Square</option>
						</select>
					</label>
				</div>
				<button type="submit">Create category</button>
			</form>

			<h2>Your data</h2>
			<p>
				JSON includes private notes and replaces the full journal on import. CSV
				is a title summary.
			</p>
			<div className="line">
				<button type="button" onClick={() => download(d)}>
					Export JSON
				</button>
				<button type="button" onClick={() => download(d, true)}>
					Export CSV
				</button>
			</div>
			<label>
				Restore JSON, Goodreads CSV or manual CSV
				<input
					type="file"
					accept=".json,.csv"
					onChange={async (e) => {
						const f = e.target.files?.[0];
						H(undefined);
						if (!f) return;
						try {
							if (f.size > 8000000) throw Error("Maximum 8 MB");
							const input = await f.text();
							if (
								input.trimStart().startsWith("<") ||
								(/Letterboxd URI/i.test(input.split("\n", 1)[0]) &&
									!input.trimStart().startsWith("{"))
							)
								return alert(
									"Use Import Media History above to review this export.",
								);
							H(preview(input, d, day(p)));
						} catch {
							alert("Invalid or oversized import. Nothing was changed.");
						}
					}}
				/>
			</label>
			{imported && (
				<p>
					{imported.message}{" "}
					<button
						type="button"
						onClick={() => {
							if (confirm("Apply this import?")) {
								save(imported.data);
								P(imported.data.prefs);
								H(undefined);
							}
						}}
					>
						Apply import
					</button>
				</p>
			)}
			<button
				type="button"
				onClick={async () => {
					if (
						!confirm(
							"Permanently delete this " +
								(email ? "account" : "guest journal") +
								" and all entries?",
						)
					)
						return;
					try {
						if (online()) return await leaveCloud(true);
						if (email) {
							const password = prompt(
								google
									? "Type DELETE to confirm account deletion"
									: "Confirm your password",
							);
							if (!password) return;
							await api("delete", { password });
						} else localStorage.removeItem("guest-v1");
						history.replaceState(null, "", "#");
						location.reload();
					} catch (err) {
						alert(String(err));
					}
				}}
			>
				Delete {email ? "account" : "guest data"}
			</button>
		</main>
	);
}
