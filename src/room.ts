import {
	localPhase,
	nextCheck,
	preference,
	preferenceKey,
} from "./environment";
import { bakedLight, finishModel } from "./room-finishes";
import { furnishShelf } from "./anime-shelf";
import { separateLead } from "./controller";
import { printSheet, fitPrint } from "./print-paper";
import { prime } from "./catalogue";
import { paperback } from "./paperback";
import { cases } from "./cases";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import type { Prefs } from "./schema";
type XYZ = [number, number, number];
export const anchors: Record<string, XYZ> = {
	tv: [-0.09, 0.255, 0.06],
	songs: [0.413, 0.127, -0.035],
	albums: [-0.635, 0.2, -0.1],
	movies: [-0.42, 0.09, 0.09],
	anime: [0.343, 0.515, -0.29],
	comics: [0.889, 0.04, 0.165],
	games: [0.181, 0.045, 0.228],
	books: [-0.553, 0.101, 0.275],
	manga: [-0.16, 0.016, 0.296],
};
// Retain the part of the desk the visitor was looking at on return.
let deskX = 0;
export function mount(
	el: HTMLDivElement,
	p: Prefs,
	open: (id: string) => void,
	hover: (id: string, x: number, y: number) => void,
	fail: () => void,
	back: string,
) {
	const refined = !p.originalRoom;
	const mobile = matchMedia("(pointer: coarse)").matches || innerWidth < 720;
	const motion =
		p.motion && !matchMedia("(prefers-reduced-motion: reduce)").matches;
	let pan = back ? deskX : 0,
		limit = 0;
	const scene = new T.Scene(),
		cam = new T.PerspectiveCamera(34, 1, 0.006, 9),
		renderer = new T.WebGLRenderer({
			antialias: !mobile,
			powerPreference: "high-performance",
		});
	const canvas = renderer.domElement;
	const title = el.querySelector<HTMLElement>(".roomTitle");
	el.append(canvas);
	canvas.setAttribute(
		"aria-label",
		"Interactive desk. All sections are also available in Library.",
	);
	canvas.addEventListener("webglcontextlost", fail);
	const maxRatio = Math.min(
		devicePixelRatio,
		Math.max(
			1,
			Math.sqrt((mobile ? 800000 : 2650000) / (innerWidth * innerHeight)),
		),
		1.65,
	);
	const gl = renderer.getContext(),
		info = gl.getExtension("WEBGL_debug_renderer_info");
	const software =
		!!info &&
		/SwiftShader|llvmpipe|software/i.test(
			gl.getParameter(info.UNMASKED_RENDERER_WEBGL),
		);
	let lastFrame = 0,
		slowFrames = 0;
	renderer.setPixelRatio(maxRatio);
	renderer.shadowMap.enabled = true;
	renderer.shadowMap.autoUpdate = false;
	renderer.shadowMap.needsUpdate = true;
	renderer.shadowMap.type = T.PCFShadowMap;
	scene.background = new T.Color(0x999991);
	// Compiling transient lighting variants while textures arrive delays the
	// full shadow map and environment. Batch initial draws, retaining a
	// progressive paint on slower connections.
	let loading = true,
		painted = false;
	const firstPaint = performance.now();
	let wake = 0;
	const manager = new T.LoadingManager();
	manager.onError = (url) => {
		if (url.startsWith("blob:")) el.dataset.missing = "embedded texture";
	};
	manager.onLoad = () => {
		if (!disposed) {
			loading = false;
			clearTimeout(wake);
			performance.mark("room-assets-loaded");
			changed();
		}
	};
	const V = T.Vector3,
		loader = new GLTFLoader(manager),
		textures = new T.TextureLoader(manager);
	const preview = ["localhost", "127.0.0.1"].includes(location.hostname)
		? new URLSearchParams(location.search).get("desk")
		: null;
	const phase = () =>
		preview === "day" || preview === "night" ? preview : localPhase("tv");
	const night = { value: Number(phase() === "night") };
	let bulb: T.MeshStandardMaterial | undefined;
	let flank: number[] | undefined;
	let breathTimer = 0;
	let disposed = false,
		frame = 0,
		tx = 0,
		ty = 0,
		x = 0,
		y = 0,
		chosen = "",
		start = 0,
		returning = false;
	const changed = () => {
		if (disposed || frame) return;
		if (loading && !chosen && performance.now() - firstPaint < 240) {
			if (!wake)
				wake = window.setTimeout(() => {
					wake = 0;
					changed();
				}, 245);
			return;
		}
		frame = requestAnimationFrame(draw);
	};
	const textureCache = new Map<string, T.Texture>();
	const tex = (name: string, color = true) => {
		const hit = textureCache.get(name);
		if (hit) return hit;
		const a = textures.load("/room/" + name + ".jpg", changed);
		if (color) a.colorSpace = T.SRGBColorSpace;
		a.anisotropy = mobile ? 4 : 8;
		textureCache.set(name, a);
		return a;
	};
	const mat = (color: number, map?: T.Texture) =>
		new T.MeshStandardMaterial({ color, map: map || null, roughness: 0.78 });
	const wood = mat(0x998473, tex("wood_table_001Diffuse")),
		wall = mat(0xb6b4ac, tex("plastered_wall_02Diffuse")),
		dark = mat(0x191919),
		paper = mat(0xeee7d4);
	for (const [m, k] of [
		[wood, "wood_table_001"],
		[wall, "plastered_wall_02"],
	] as const) {
		m.normalMap = tex(
			refined && m === wall ? "plaster-mid" : k + "nor_gl",
			false,
		);
		m.normalScale.setScalar(0.36);
	}
	if (refined) {
		bakedLight(wall, tex("wall-bounce", false), false);
		bakedLight(wood, tex("table-bounce", false), true);
	}
	function add(o: T.Object3D, pos: XYZ, cat = "", parent: T.Object3D = scene) {
		o.position.set(...pos);
		o.userData.cat = cat;
		parent.add(o);
		o.traverse((c) => {
			if (c instanceof T.Mesh) c.castShadow = c.receiveShadow = true;
		});
		return o;
	}
	function mesh(
		g: T.BufferGeometry,
		m: T.Material,
		pos: XYZ,
		cat = "",
		parent: T.Object3D = scene,
	) {
		return add(new T.Mesh(g, m), pos, cat, parent);
	}
	function box(
		size: XYZ,
		m: T.Material,
		pos: XYZ,
		cat = "",
		parent: T.Object3D = scene,
	) {
		return mesh(new T.BoxGeometry(...size), m, pos, cat, parent);
	}

	function group(cat: string, pos: XYZ, a = 0) {
		const g = add(new T.Group(), pos, cat);
		g.rotation.y = a;
		return g;
	}
	function model(name: string, pos: XYZ, scale: number, angle = 0, cat = "") {
		const g = group(cat, pos, angle);
		loader.load(
			"/models/" +
				name +
				(refined && (name === "stack" || name === "magazines")
					? "-paper"
					: "") +
				".glb",
			({ scene: o }) => {
				if (disposed) return;
				o.scale.setScalar(scale);
				if (name === "margaery-rest") {
					o.traverse((part) => {
						if (!(part instanceof T.Mesh)) return;
						part.raycast = () => {};
						flank = part.morphTargetInfluences;
					});
					const contact = mesh(
						new T.PlaneGeometry(0.48, 0.5),
						shade.clone(),
						[0.562, 0.0005, 0.176],
					);
					contact.rotation.x = -Math.PI / 2;
					contact.castShadow = false;
					contact.raycast = () => {};
				} else if (refined) finishModel(name, o);
				if (name === "lamp" && refined)
					o.traverse((part) => {
						if (!(part instanceof T.Mesh)) return;
						if (part.material.name.endsWith("_light")) bulb = part.material;
						else
							part.material.onBeforeCompile = (
								s: T.WebGLProgramParametersWithUniforms,
							) => {
								// Diffuse reflection inside the opaque enamel shade.
								s.uniforms.deskNight = night;
								s.uniforms.bulbCenter = { value: lamp.position };
								s.fragmentShader =
									"uniform float deskNight; uniform vec3 bulbCenter;\n" +
									s.fragmentShader.replace(
										"#include <emissivemap_fragment>",
										`#include <emissivemap_fragment>
vec3 toBulb=(viewMatrix*vec4(bulbCenter,1.)).xyz+vViewPosition;
float inner=max(0.,dot(normal,normalize(toBulb)))*(1.-smoothstep(.031,.122,length(toBulb)));
totalEmissiveRadiance+=deskNight*inner*vec3(.76,.45,.21);`,
									);
							};
					});
				if (refined && name === "gamepad")
					o.traverse((m) => {
						if (m instanceof T.Mesh) separateLead(m.geometry);
					});
				if (name === "tv")
					o.traverse((m) => {
						if (!(m instanceof T.Mesh)) return;
						m.material.onBeforeCompile = (
							s: T.WebGLProgramParametersWithUniforms,
						) => {
							s.uniforms.deskNight = night;
							s.vertexShader =
								"varying vec3 roomPoint;\n" +
								s.vertexShader.replace(
									"#include <worldpos_vertex>",
									"#include <worldpos_vertex>\n roomPoint=(modelMatrix*vec4(transformed,1.)).xyz;",
								);
							s.fragmentShader =
								"uniform float deskNight; varying vec3 roomPoint;\n" +
								s.fragmentShader.replace(
									"#include <map_fragment>",
									`#include <map_fragment>
vec2 offset=abs(roomPoint.xy-vec2(-.077,.281));
float glass=1.-smoothstep(.976,1.,length(pow(offset/vec2(.179,.137),vec2(9.))));
// One atlas covers the entire set. Remap linear albedo before lighting,
// retaining the scanned wear, lettering and two-tone lower fascia.
float front=smoothstep(.002,.03,roomPoint.z);
float fascia=front*(1.-smoothstep(.094,.098,roomPoint.y));
float controls=front*smoothstep(.099,.101,roomPoint.y)*(1.-smoothstep(.115,.118,roomPoint.y));
float buttons=controls*smoothstep(-.096,-.09,roomPoint.x);
float bezel=front*(1.-smoothstep(1.02,1.12,length(pow(offset/vec2(.194,.151),vec2(9.)))));
float dust=smoothstep(.459,.465,roomPoint.y)*smoothstep(.055,.084,length(roomPoint.xz-vec2(-.182,-.06)));
float tone=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
float ink=controls*smoothstep(.043,.16,tone);
float graphite=mix(.59,.086,fascia)+.22*buttons+.064*dust;
vec3 casing=diffuseColor.rgb*vec3(1.03,.975,.902)*mix(graphite,1.65,ink);
casing*=1.-.46*bezel;
// Soft spill from the lamp side and the tube lip, confined to the ABS.
float rightEdge=smoothstep(.055,.14,roomPoint.x);
totalEmissiveRadiance+=deskNight*(1.-glass)*casing*(vec3(.21,.122,.066)*rightEdge+vec3(.11,.16,.19)*bezel);
// A broad left window reflected across the bowed tube, fading at its edge.
vec2 panel=(roomPoint.xy-vec2(-.077,.281))/vec2(.179,.137);
vec3 eye=normalize(cameraPosition-roomPoint);
float u=panel.x+.21*eye.x-.13*panel.y*panel.y;
float v=panel.y+.19*eye.y+.12*panel.x*panel.x;
float daylight=(1.-smoothstep(.20,.37,abs(u+.68)))*(1.-smoothstep(.54,.79,abs(v-.42)));
float mullion=smoothstep(.014,.045,abs(u+.61))*smoothstep(.018,.055,abs(v-.37));
vec3 tube=diffuseColor.rgb*vec3(.65,.96,1.03)+vec3(.057,.079,.084)*daylight*(.21+.79*mullion);
${
	refined
		? `vec3 curved=normalize(vec3(panel.x*.36,panel.y*.28,1.));
vec3 reflected=reflect(-eye,curved);
float rim=pow(clamp(1.-dot(eye,curved),0.,1.),2.);
float edgeDust=smoothstep(.73,1.,abs(panel.y))*(1.-smoothstep(-.88,-.66,panel.y));
vec2 pane=reflected.xy/max(.2,reflected.z);
float sky=(1.-smoothstep(.22,.34,abs(pane.x+.71)))*(1.-smoothstep(.38,.67,abs(pane.y-.19)));
float frame=smoothstep(.006,.032,abs(pane.x+.72))*smoothstep(.008,.036,abs(pane.y-.226));
tube=diffuseColor.rgb*vec3(.71,.95,1.04)+vec3(.067,.093,.108)*sky*(.19+.81*frame)+vec3(.010,.009,.008)*edgeDust+vec3(.081,.095,.11)*rim+vec3(.01,.014,.015)*(1.-smoothstep(.0,1.,length(panel)));
`
		: ""
}
diffuseColor.rgb=mix(casing,tube,glass);
totalEmissiveRadiance += deskNight*glass*smoothstep(.015,.04,roomPoint.z)*tube*vec3(.32,.42,.46);
`,
								);
							s.fragmentShader = s.fragmentShader.replace(
								"#include <metalnessmap_fragment>",
								`#include <metalnessmap_fragment>
metalnessFactor *= glass;
float plastic=clamp(.59+.24*roughnessFactor+.08*dust-.19*buttons-.05*bezel,.46,.92);
roughnessFactor=mix(plastic,roughnessFactor,glass);`,
							);
							s.fragmentShader = s.fragmentShader.replace(
								"#include <lights_fragment_end>",
								`#include <lights_fragment_end>
reflectedLight.directSpecular *= 1.-.985*glass*deskNight;`,
							);
						};
					});
				add(o, [0, 0, 0], "", g);
				renderer.shadowMap.needsUpdate = true;
				changed();
			},
			undefined,
			() => {
				el.dataset.missing = name;
			},
		);
		return g;
	}
	// Keep the same plaster scale beyond the desk on wide landscape phones.
	if (mobile) {
		for (const map of [wall.map, wall.normalMap]) {
			if (!map) continue;
			map.wrapS = T.RepeatWrapping;
			map.repeat.x = 2;
			map.offset.x = -0.5;
		}
	}
	box([mobile ? 7 : 3.5, 2.7, 0.05], wall, [0, 0.31, -0.42]);
	box([2.05, 0.041, 0.86], wood, [0, -0.021, 0.033]);
	box([1.96, 0.034, 0.56], wood, [0, -0.302, -0.076]);
	for (const a of [-0.86, 0.86]) box([0.045, 1.1, 0.73], wood, [a, -0.592, 0]);
	box([2.7, 0.031, 0.19], wood, [0, 0.704, -0.3]);
	model("tv", [-0.088, 0, -0.126], 1.13, 0.058, "tv");
	model("boombox", [0.418, 0, -0.174], 0.74, -0.124, "songs");
	model(
		"console",
		refined ? [0.193, -0.0005, 0.224] : [0.193, 0.001, 0.148],
		0.77,
		-0.15,
		"games",
	);
	model(
		"gamepad",
		refined ? [0.22, -0.0011, 0.22] : [0.22, 0.001, 0.179],
		1,
		-0.08,
		"games",
	);
	model("pens", [0.843, 0.001, -0.173], 0.94, -0.44);
	model("lamp", [0.795, -0.072, -0.293], 0.82, 1.776);
	if (p.plant) model("plant", [-0.182, 0.463, -0.06], 0.307, 0.5);
	model("stack", [-0.554, 0, 0.267], 0.89, 0.187, "books");
	model("magazines", [0.889, 0, 0.165], 0.96, 1.4, "comics");
	model("books", [-0.54, 0.72, -0.263], 1);
	model("books", [0.24, 0.72, -0.279], 0.96);
	model("books", [0.01, -0.283, -0.07], 1.14);
	model("stack", [0.558, -0.284, 0.033], 1.1, 0.14);
	model("stack", [-0.523, -0.284, -0.03], 1.21, -0.103);
	const art = (id: number | string) => mat(0xffffff, tex(String(id)));
	function print(
		id: number | string,
		w: number,
		h: number,
		x: number,
		y: number,
		r: number,
		z: number,
		cat = "",
	) {
		const g = add(
			new T.Group(),
			[x, y, refined ? -0.394 + (z + 0.4) * 0.023 : z],
			cat,
		);
		g.rotation.z = r;
		if (refined) {
			const edge = typeof id === "number" ? 0.0024 : 0.0012;
			mesh(printSheet(w, h, id, edge), paper, [0, 0, 0], "", g);
			const photo = new T.Mesh(printSheet(w, h, id), art(id));
			photo.material.roughness = typeof id === "number" ? 0.81 : 0.54;
			add(photo, [0, 0, 0.00016], "", g);
			photo.castShadow = false;
			fitPrint(photo, w, h);
		} else {
			box([w + 0.009, h + 0.009, 0.002], paper, [0, 0, 0], "", g);
			mesh(new T.PlaneGeometry(w, h), art(id), [0, 0, 0.0012], "", g);
		}
		if (typeof id === "string") {
			// Tape yellows independently of the paper and catches light on the top lip.
			const tape = new T.MeshStandardMaterial({
				color: 0xcbbf99,
				transparent: true,
				opacity: 0.53,
				roughness: 0.47,
				depthWrite: false,
			});
			for (const side of [-1, 1]) {
				const strip = mesh(
					new T.PlaneGeometry(0.026 + 0.003 * Math.sin(32 * y + side), 0.009),
					tape,
					[side * (w * 0.5 - 0.013), h * 0.5 + 0.002, 0.00069],
					"",
					g,
				);
				strip.rotation.z =
					side * 0.17 + r * 4 + 0.113 * Math.sin(72 * x + side * y * 170);
				strip.castShadow = false;
			}
			return;
		}
		for (const side of [-1, 1])
			box(
				[0.032, 0.012, 0.001],
				mat(0xc4bca3),
				[side * (w / 2 - 0.02), h / 2, refined ? 0.00055 : 0.002],
				"",
				g,
			).rotation.z = side * 0.13;
	}
	const shelf = model(
		refined ? (mobile ? "fumiriya-touch" : "fumiriya") : "relay",
		[0.343, 0.387, -0.395],
		1,
		0,
		"anime",
	);
	shelf.scale.setScalar(0.001);
	furnishShelf(shelf);
	if (refined) {
		const wallArt: [string, number, number, number, number, number][] = [
			["w1", 0.16, 0.245, -0.721, 0.528, 0.022],
			["b1", 0.185, 0.184, -0.536, 0.563, -0.012],
			["w4", 0.125, 0.178, -0.372, 0.562, -0.032],
			["r0", 0.166, 0.113, -0.209, 0.591, 0.044],
			["j4", 0.155, 0.149, -0.718, 0.32, -0.028],
			["w2", 0.116, 0.164, -0.563, 0.374, 0.02],
			["j0", 0.146, 0.183, -0.419, 0.369, 0.027],
			["w6", 0.105, 0.16, -0.279, 0.438, -0.055],
		];
		for (const [id, w, h, x, y, r] of wallArt)
			print(id, w, h, x, y, r, -0.392 + Math.abs(r) * 0.11, "albums");
	} else {
		print(36459, 0.205, 0.386, -0.596, 0.436, 0.061, -0.385);
		print(547802, 0.176, 0.134, -0.404, 0.541, -0.083, -0.38);
	}
	print(436105, 0.26, 0.188, 0.675, 0.515, 0.034, -0.389);
	if (!refined) print(437853, 0.31, 0.223, -0.102, 0.51, -0.03, -0.39);
	else print(437853, 0.224, 0.158, -0.007, 0.55, -0.049, -0.389);
	const vinyl = group("albums", [-0.653, 0.002, -0.175], 0.22);
	for (let i = 0; i < 11; i++) {
		const g = add(new T.Group(), [i * 0.003, 0.158, i * 0.007], "", vinyl);
		g.rotation.x = -0.244 + i * 0.009;
		box([0.315, 0.314, 0.006], i % 3 === 0 ? paper : dark, [0, 0, 0], "", g);
		if (i === 10) {
			mesh(
				new T.PlaneGeometry(0.303, 0.302),
				art(p.art ? 55738 : 436535),
				[0, 0, 0.004],
				"",
				g,
			);
			const disc = mesh(
				new T.CylinderGeometry(0.149, 0.149, 0.004, 96),
				dark,
				[-0.084, 0, -0.008],
				"",
				g,
			);
			disc.rotation.x = Math.PI / 2;
			for (let j = 0; j < 27; j++)
				mesh(
					new T.RingGeometry(0.075 + j * 0.0027, 0.0754 + j * 0.0027, 80),
					mat(0x393838),
					[-0.084, 0, -0.0058],
					"",
					g,
				);
		}
	}
	const films = group("movies", [-0.433, 0.003, 0.025], 0.16);
	if (refined) cases(films, manager, changed);
	else {
		for (let i = 0; i < 9; i++) {
			const g = add(
				new T.Group(),
				[Math.sin(i * 5) * 0.009, 0.008 + i * 0.016, 0],
				"",
				films,
			);
			g.rotation.y = Math.sin(i * 8) * 0.13;
			box([0.19, 0.015, 0.136], i % 4 ? dark : paper, [0, 0, 0], "", g);
			mesh(
				new T.PlaneGeometry(0.182, 0.012),
				art([436105, 437853, 547802, 45434][i % 4]),
				[0, 0, 0.0681],
				"",
				g,
			);
			if (i === 8)
				mesh(
					new T.PlaneGeometry(0.182, 0.133),
					art(436105),
					[0, 0.008, 0],
					"",
					g,
				).rotation.x = -Math.PI / 2;
		}
	}
	const dvd = add(
		new T.Group(),
		refined ? [0.017, 0.13, 0.002] : [0.018, 0.148, 0.003],
		"",
		films,
	);
	const filmMetal = new T.MeshStandardMaterial({
		color: 0xb1b7bf,
		metalness: 0.64,
		roughness: 0.28,
	});
	const ring = (
		outer: number,
		inner: number,
		height: number,
		m: T.Material,
	) => {
		const face = mesh(
			new T.RingGeometry(inner, outer, 80),
			m,
			[0, height, 0],
			"",
			dvd,
		);
		face.rotation.x = -Math.PI / 2;
	};
	ring(0.06, 0.0078, 0, filmMetal);
	ring(0.019, 0.008, 0.0004, mat(0x73757c));
	ring(0.054, 0.0535, 0.0005, mat(0x6e7681));
	const book = group("manga", [-0.151, 0.003, 0.291], -0.106);
	let turnPage: (amount: number) => void;
	if (refined) {
		turnPage = paperback(book, manager, changed);
	} else {
		const leaf = add(new T.Group(), [0, 0.016, 0], "", book);
		turnPage = (a) => {
			leaf.rotation.z = a * 2.98;
		};
		box([0.149, 0.00035, 0.205], paper, [0.075, 0.0076, 0], "", leaf);
		for (const side of [-1, 1]) {
			const g = add(new T.Group(), [side * 0.075, 0.01, 0], "", book);
			g.rotation.z = side * 0.048;
			box([0.148, 0.016, 0.204], paper, [0, 0, 0], "", g);
			for (let j = 0; j < 7; j++)
				box(
					[0.149, 0.0004, 0.205],
					mat(0xb4a791),
					[0, j * 0.002 - 0.007, 0],
					"",
					g,
				);
			const page = side === 1 ? leaf : g;
			for (let j = 0; j < 4; j++) {
				const m = art(
					[45434, 55738, 45376, 36459, 437853, 436105, 547802, 459055][
						j + (side === 1 ? 4 : 0)
					],
				);
				m.onBeforeCompile = (s) => {
					s.fragmentShader = s.fragmentShader.replace(
						"#include <map_fragment>",
						"#include <map_fragment>\n diffuseColor.rgb=vec3(dot(diffuseColor.rgb,vec3(.299,.587,.114)));",
					);
				};
				mesh(
					new T.PlaneGeometry(0.064, 0.09),
					m,
					[
						(side === 1 ? 0.075 : 0) + ((j % 2) - 0.5) * 0.068,
						side === 1 ? 0.008 : 0.0084,
						(Math.floor(j / 2) - 0.5) * 0.094,
					],
					"",
					page,
				).rotation.x = -Math.PI / 2;
			}
		}
	}
	const cup = group("", p.layout ? [0.917, 0, 0.387] : [-0.742, 0, 0.172], 0.2);
	const china = mat(0xe3e1d6);
	china.roughness = refined ? 0.225 : 0.32;
	mesh(
		new T.TorusGeometry(0.043, 0.0016, 10, 64),
		china,
		[0, 0.094, 0],
		"",
		cup,
	).rotation.x = Math.PI / 2;
	china.side = T.DoubleSide;
	mesh(
		new T.CylinderGeometry(0.044, 0.037, 0.094, 48, 1, true),
		china,
		[0, 0.047, 0],
		"",
		cup,
	);
	mesh(
		new T.CylinderGeometry(0.041, 0.04, 0.001, 48),
		mat(0x3e281a),
		[0, 0.076, 0],
		"",
		cup,
	);
	mesh(
		new T.TorusGeometry(0.026, 0.006, 10, 36),
		china,
		[0.043, 0.05, 0],
		"",
		cup,
	);
	if (refined)
		mesh(
			new T.TubeGeometry(
				new T.CatmullRomCurve3(
					[
						[0.238, 0.009, 0.38],
						[0.23, 0.007, 0.365],
						[0.175, 0.003, 0.357],
						[0.135, 0.005, 0.348],
						[0.14, 0.025, 0.326],
					].map(([x, y, z]) => new V(x, y, z)),
				),
				32,
				0.002,
				7,
				false,
			),
			dark,
			[0, 0, 0],
		);
	for (const pts of [
		[
			[-0.2, 0.05, -0.32],
			[-0.32, 0.008, -0.21],
			[-0.34, 0.004, 0.17],
			[-0.361, 0.005, 0.392],
			[-0.359, 0.004, 0.459],
			[-0.36, -0.021, 0.471],
			[-0.384, -0.158, 0.475],
			[-0.26, -0.29, 0.51],
		],
		[
			refined ? [0.303, 0.039, 0.165] : [0.23, 0.059, 0.17],
			refined ? [0.348, 0.014, 0.149] : [0.332, 0.007, 0.159],
			[0.328, 0.006, 0.04],
			...(refined
				? [
						[0.324, 0.004, 0.009],
						[0.319, 0.005, 0.021],
					]
				: []),
			[0.29, 0.009, 0.012],
			[0.18, 0.012, -0.153],
		],
	] as XYZ[][])
		mesh(
			new T.TubeGeometry(
				new T.CatmullRomCurve3(pts.map((pt) => new V(...pt))),
				52,
				0.0024,
				7,
				false,
			),
			dark,
			[0, 0, 0],
		);
	// Soft contact under equipment, separate from directional shadows.
	const pad = document.createElement("canvas");
	pad.width = pad.height = 128;
	const ctx = pad.getContext("2d");
	if (!ctx) throw Error("Missing canvas");
	const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
	grad.addColorStop(0, "#000e");
	grad.addColorStop(0.55, "#000a");
	grad.addColorStop(1, "#0000");
	ctx.fillStyle = grad;
	ctx.fillRect(0, 0, 128, 128);
	const shade = new T.MeshBasicMaterial({
		map: new T.CanvasTexture(pad),
		transparent: true,
		depthWrite: false,
	});
	model("margaery-rest", [0.562, 0, 0.176], 0.706, -0.3);
	// The lamp GLB has an emissive bulb but no light. Aim through the open shade.
	const lamp = new T.SpotLight(0xffb779, 1.19, 1.07, 0.52, 0.86, 2);
	lamp.position.set(0.642, 0.544, -0.272);
	lamp.target.position.set(0.604, 0, 0.235);
	scene.add(lamp, lamp.target);
	// Diffuse occlusion where the ledge and books meet the plaster.
	const ambient = shade.clone();
	ambient.opacity = refined ? 0.19 : 0.38;
	for (const [x, y, w, h] of [
		[0, -17, 466, 88],
		[-64, 54, 289, 301],
		[89, 61, 169, 255],
	]) {
		const shadow = mesh(
			new T.PlaneGeometry(w, h),
			ambient,
			[x, y, 0.34],
			"",
			shelf,
		);
		shadow.castShadow = false;
		shadow.raycast = () => {};
	}
	for (const [cx, cz, w, h] of [
		[-110, 105, 129, 100],
		[19, 103, 145, 106],
		[136, 89, 114, 95],
	]) {
		const contact = mesh(
			new T.PlaneGeometry(w, h),
			shade,
			[cx, 0.12, cz],
			"",
			shelf,
		);
		contact.rotation.x = -Math.PI / 2;
		contact.castShadow = false;
	}
	for (const [cx, cz, w, h] of [
		[-0.09, -0.12, 0.78, 0.56],
		[0.41, -0.17, 0.78, 0.31],
		[0.19, refined ? 0.224 : 0.15, 0.4, 0.34],
		[refined ? 0.236 : 0.28, refined ? 0.408 : 0.36, 0.214, 0.082],
		[-0.554, 0.267, 0.33, 0.25],
		[-0.433, 0.025, 0.32, 0.21],
		[0.889, 0.165, 0.31, 0.39],
		[-0.15, 0.29, 0.45, 0.3],
		[0.843, -0.173, 0.24, 0.18],
		[-0.66, -0.14, 0.45, 0.16],
		[cup.position.x, cup.position.z, 0.139, 0.123],
	]) {
		if (refined && cx !== cup.position.x) continue;
		const a = mesh(new T.PlaneGeometry(w, h), shade, [cx, 0.0004, cz]);
		a.rotation.x = -Math.PI / 2;
		a.castShadow = false;
	}
	const bounce = new T.PointLight(0xfff9ee, 0.19 * p.light, 1.9, 2);
	const falloff = new T.PointLight(0xeaf3ff, 0.82 * p.light, 2.72, 2);
	if (refined) {
		wood.roughness = 0.79;
		wood.roughnessMap = tex("varnish", false);
		wood.normalScale.setScalar(0.56);
		wall.normalScale.setScalar(0.78);

		bounce.position.set(0.22, 0.62, 0.62);
		scene.add(bounce);

		falloff.position.set(-1.24, 0.68, 0.48);
		scene.add(falloff);
		const touch = shade.clone();
		touch.opacity = 0.53;
		for (const [x, z, w, h, y] of [
			[-0.151, 0.29, 0.398, 0.26, 0.0006],
			[-0.554, 0.268, 0.336, 0.218, 0.00065],
			[0.889, 0.165, 0.29, 0.37, 0.0006],
			[0.854, -0.211, 0.118, 0.108, 0.0006],
			[0.19, 0.224, 0.36, 0.315, 0.00065],
			[-0.182, -0.06, 0.183, 0.145, 0.466],
			[0.236, 0.408, 0.182, 0.098, 0.0007],
			[-0.425, 0.03, 0.25, 0.193, 0.0007],
		]) {
			const a = mesh(new T.PlaneGeometry(w, h), touch, [x, y, z]);
			a.rotation.x = -Math.PI / 2;
			a.castShadow = false;
		}
	}
	const sun = new T.DirectionalLight(
		0xfffaf2,
		(refined ? 2.21 : 2.68) * p.light,
	);
	sun.position.set(-1.5, 1.62, 1.08);
	sun.castShadow = true;
	sun.shadow.mapSize.setScalar(software || mobile ? 1024 : 2048);
	Object.assign(sun.shadow.camera, {
		left: -1.38,
		right: 1.38,
		top: 1.27,
		bottom: -1.27,
		near: 0.1,
		far: 5,
	});
	sun.shadow.normalBias = 0.001;
	sun.shadow.bias = -0.00018;
	sun.shadow.radius = 4;
	const sky = new T.HemisphereLight(0xe8f3ff, 0xb2a18c, 0.51 * p.light);
	scene.add(sun, sky);
	// Separate, fixed cone keeps the original daylight pass intact and lets
	// the renderer cache both shadow projections across fades and breaths.
	const tungsten = new T.SpotLight(0xffcf96, 0, 1.32, 0.86, 0.81, 2);
	tungsten.position.copy(lamp.position);
	tungsten.target.position.set(0.636, 0, 0.126);
	tungsten.castShadow = true;
	tungsten.shadow.mapSize.setScalar(mobile || software ? 512 : 1024);
	tungsten.shadow.camera.near = 0.105;
	tungsten.shadow.normalBias = 0.0012;
	tungsten.shadow.bias = -0.00022;
	tungsten.shadow.radius = 3;
	const spill = new T.PointLight(0xbdd5e3, 0, 0.52, 2);
	spill.position.set(-0.08, 0.25, 0.243);
	const reflected = new T.PointLight(0xffd5aa, 0, 0.91, 2);
	reflected.position.set(0.71, 0.347, -0.126);
	scene.add(tungsten, tungsten.target, spill, reflected);
	const daylight = sun.color.clone(),
		moon = new T.Color(0xb0c8e5);
	const blueSky = new T.Color(0x96b2d3),
		daySky = sky.color.clone();
	const warm = new T.Color(0xffd3a7),
		neutral = bounce.color.clone();
	const sunPower = sun.intensity;
	let from = night.value,
		goal = from,
		begin = 0,
		timer = 0;
	function refreshLighting() {
		clearTimeout(timer);
		const target = Number(phase() === "night");
		if (target !== goal) {
			from = night.value;
			goal = target;
			begin = performance.now();
			changed();
		}
		if (!document.hidden && preference() === "auto")
			timer = window.setTimeout(refreshLighting, nextCheck("tv", new Date()));
	}
	const events = ["storage", "focus", "pageshow", preferenceKey];
	for (const event of events) window.addEventListener(event, refreshLighting);
	document.addEventListener("visibilitychange", refreshLighting);
	refreshLighting();
	function illuminate(time: number) {
		const n = motion
			? T.MathUtils.lerp(
					from,
					goal,
					T.MathUtils.smoothstep(time - begin, 0, 2500),
				)
			: goal;
		night.value = n;
		const d = 1 - n;
		sun.color.lerpColors(daylight, moon, n);
		sun.intensity = sunPower * (d + 0.095 * n);
		sky.color.lerpColors(daySky, blueSky, n);
		sky.intensity = 0.51 * p.light * (d + 0.245 * n);
		scene.environmentIntensity = 0.38 * p.light * (d + 0.155 * n);
		falloff.intensity = 0.82 * p.light * (d + 0.105 * n);
		bounce.position.set(0.22 + 0.37 * n, 0.62 - 0.33 * n, 0.62 - 0.19 * n);
		bounce.color.lerpColors(neutral, warm, n);
		bounce.intensity = p.light * (0.19 * d + 0.073 * n);
		lamp.intensity = 1.19 * d;
		tungsten.intensity = 1.52 * n;
		reflected.intensity = 0.074 * n;
		spill.intensity = 0.017 * n;
		if (bulb) bulb.emissiveIntensity = 1.15 * d + 0.84 * n;
		return n !== goal;
	}
	const environment = (t: T.Texture) => {
		if (disposed) {
			t.dispose();
			return;
		}
		scene.environment = t;
		scene.environmentIntensity = 0.38 * p.light;
		changed();
	};
	const originalLight = () =>
		new HDRLoader(manager).load("/room/studio_small_08hdri.hdr", (t) => {
			t.mapping = T.EquirectangularReflectionMapping;
			environment(t);
		});
	if (!refined) originalLight();
	else
		new T.FileLoader(manager).setResponseType("arraybuffer").load(
			"/room/studio-prefilter.bin",
			(buffer) => {
				if (!(buffer instanceof ArrayBuffer) || buffer.byteLength !== 1048320) {
					originalLight();
					return;
				}
				// Three's cube mip-chain container supports raw RGBA half-float levels.
				const faces = Array.from({ length: 6 }, () => ({
					width: 128,
					height: 128,
					mipmaps: [] as { width: number; height: number; data: Uint16Array }[],
				}));
				let offset = 0;
				for (let size = 128; size >= 4; size /= 2)
					for (const face of faces) {
						const data = new Uint16Array(buffer, offset, size * size * 4);
						face.mipmaps.push({ width: size, height: size, data });
						offset += data.byteLength;
					}
				const light = new T.CompressedCubeTexture(
					faces,
					undefined,
					T.HalfFloatType,
				);
				light.colorSpace = T.LinearSRGBColorSpace;
				light.isPMREMTexture = true;
				light.minFilter = T.LinearMipmapLinearFilter;
				light.needsUpdate = true;
				environment(light);
			},
			undefined,
			originalLight,
		);
	const ray = new T.Raycaster();
	const accent = new T.PointLight(0xfffcf1, 0, 0.53, 2);
	scene.add(accent);
	function highlight(k: string) {
		const pos = anchors[k];
		if (pos) accent.position.set(...pos).add(new V(0, 0.12, 0.19));
		accent.intensity = pos ? 0.016 : 0;
	}
	const enter = (e: Event) => move((e as CustomEvent<string>).detail);
	el.addEventListener("focus-object", enter);

	function hit(e: PointerEvent | MouseEvent) {
		const r = canvas.getBoundingClientRect();
		tx = ((e.clientX - r.left) / r.width) * 2 - 1;
		ty = 1 - ((e.clientY - r.top) / r.height) * 2;
		ray.setFromCamera(new T.Vector2(tx, ty), cam);
		let o: T.Object3D | null = ray.intersectObjects(scene.children)[0]?.object;
		while (o && !o.userData.cat) o = o.parent;
		return o?.userData.cat || "";
	}
	let drag: { id: number; x: number; y: number; origin: number } | undefined;
	let dragged = false;
	canvas.onpointerdown = (e) => {
		if (!e.isPrimary) return;
		dragged = false;
		if (chosen || !limit) return;
		canvas.setPointerCapture(e.pointerId);
		drag = { id: e.pointerId, x: e.clientX, y: e.clientY, origin: pan };
	};
	canvas.onpointerup = canvas.onpointercancel = (e: PointerEvent) => {
		if (drag?.id === e.pointerId) drag = undefined;
	};
	canvas.onpointermove = (e) => {
		if (chosen) return;
		if (drag && drag.id === e.pointerId) {
			const dx = e.clientX - drag.x;
			if (Math.hypot(dx, e.clientY - drag.y) > 8) dragged = true;
			if (dragged) {
				pan = T.MathUtils.clamp(
					drag.origin - (dx * 1.35) / canvas.clientHeight,
					-limit,
					limit,
				);
				delete el.dataset.guide;
				changed();
			}
			return;
		}
		if (e.pointerType === "touch") return;
		const k = hit(e);
		highlight(k);
		canvas.style.cursor = k ? "pointer" : "";
		hover(k, e.clientX, e.clientY);
		changed();
	};
	canvas.onpointerleave = () => {
		tx = ty = 0;
		highlight("");
		hover("", 0, 0);
		changed();
	};
	function move(k: string, reverse = false) {
		if (!reverse) {
			deskX = pan;
			delete el.dataset.guide;
		}
		if (!anchors[k] || !motion) {
			if (!reverse) open(k);
			return;
		}
		if (!reverse) prime(k, p.view === "Studio");
		chosen = k;
		returning = reverse;
		if (title) title.style.opacity = reverse ? "0" : "1";
		start = performance.now();
		highlight("");
		hover("", 0, 0);
		changed();
	}
	canvas.onclick = (e) => {
		if (dragged) return;
		if (chosen) {
			if (!returning) open(chosen);
			return;
		}
		const k = hit(e);
		if (k) move(k);
	};
	function draw(time: number) {
		frame = 0;
		if (disposed) return;
		const ms = lastFrame ? Math.min(120, time - lastFrame) : 16;
		if (lastFrame && ms > 38 && ms < 120) slowFrames++;
		lastFrame = time;
		const damp = 1 - Math.exp(-Math.max(ms, 1) / 145);
		x += (tx - x) * damp;
		y += (ty - y) * damp;
		const target = new V(pan, 0.23, 0.012),
			base = new V(
				pan + (motion ? x * 0.028 : 0),
				0.682 + (motion ? y * 0.019 : 0),
				mobile
					? T.MathUtils.clamp(2.85 / cam.aspect, 1.82, 2.05)
					: Math.max(1.56, 2.85 / cam.aspect),
			);
		if (chosen) {
			const end = new V(...anchors[chosen]),
				t = Math.max(0, Math.min(1, (time - start) / (returning ? 480 : 850))),
				a = (1 - Math.cos(Math.PI * (returning ? 1 - t : t))) / 2;
			base.lerp(
				end
					.clone()
					.add(
						new V(
							0,
							chosen === "anime" ? 0.036 : chosen === "tv" ? 0 : 0.085,
							chosen === "anime"
								? Math.max(0.52, 0.67 / cam.aspect)
								: chosen === "tv"
									? 0.063
									: 0.176,
						),
					),
				a,
			);
			target.lerp(end, a);
			// Finish fading before the route switches, following the same zoom on return.
			if (title)
				title.style.opacity = String(1 - T.MathUtils.smoothstep(a, 0, 0.72));
			if (chosen === "manga") turnPage(a);
			if (t === 1) {
				const k = chosen;
				chosen = "";
				if (!returning) {
					open(k);
					return;
				}
			}
		}
		const moving =
			chosen || (motion && Math.abs(tx - x) + Math.abs(ty - y) > 0.002);
		const ratio =
			loading && software
				? 0.65
				: moving
					? software
						? 0.48
						: slowFrames > 5 || (mobile && loading)
							? Math.min(maxRatio, 0.92)
							: maxRatio
					: maxRatio;
		if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
		cam.position.copy(base);
		cam.lookAt(target);
		// Use the document clock across room remounts. Sample idle breaths at
		// low frequency and skip redraws when the flank is outside the phone crop.
		const breathe =
			flank &&
			motion &&
			!software &&
			!loading &&
			!chosen &&
			pan + cam.aspect * base.z * 0.32 > 0.38;
		if (breathe && flank) {
			const t = time * 0.001;
			const phase =
				t * 1.57 + 0.23 * Math.sin(0.63 * t) + 0.1 * Math.sin(0.37 * t);
			flank[0] = 0.5 - 0.5 * Math.cos(phase + 0.14 * Math.sin(phase));
		}
		const fading = illuminate(time);
		renderer.render(scene, cam);
		if (breathe && !moving && !breathTimer) {
			breathTimer = window.setTimeout(
				() => {
					breathTimer = 0;
					changed();
				},
				slowFrames > 5 ? 160 : 85,
			);
		}
		if (!loading && !painted) {
			painted = true;
			requestAnimationFrame(() => {
				if (disposed) return;
				el.dataset.ready = "true";
				performance.mark("room-assets-ready");
			});
		}
		if (moving || fading) changed();
		else lastFrame = 0;
	}
	const resize = new ResizeObserver(() => {
		if (!el.clientWidth || !el.clientHeight) return;
		cam.aspect = el.clientWidth / el.clientHeight;
		const previousLimit = limit;
		limit = mobile ? Math.max(0, 0.91 - cam.aspect * 0.51) : 0;
		if (limit && !previousLimit && !back) pan = -0.06;
		pan = T.MathUtils.clamp(pan, -limit, limit);
		if (limit && !back && !dragged) el.dataset.guide = "true";
		else delete el.dataset.guide;
		cam.updateProjectionMatrix();
		renderer.setSize(el.clientWidth, el.clientHeight);
		changed();
	});
	resize.observe(el);
	if (back) move(back, true);
	return () => {
		disposed = true;
		clearTimeout(breathTimer);
		clearTimeout(wake);
		cancelAnimationFrame(frame);
		resize.disconnect();
		el.removeEventListener("focus-object", enter);
		canvas.removeEventListener("webglcontextlost", fail);
		canvas.remove();
		title?.style.removeProperty("opacity");
		scene.traverse((o) => {
			if (o instanceof T.Mesh) {
				o.geometry.dispose();
				for (const m of [o.material].flat()) {
					for (const v of Object.values(m))
						if (v instanceof T.Texture) v.dispose();
					m.dispose();
				}
			}
		});
		textureCache.get("table-bounce")?.dispose();
		textureCache.get("wall-bounce")?.dispose();
		scene.environment?.dispose();
		clearTimeout(timer);
		for (const event of events)
			window.removeEventListener(event, refreshLighting);
		document.removeEventListener("visibilitychange", refreshLighting);
		tungsten.shadow.dispose();
		sun.shadow.dispose();
		renderer.dispose();
	};
}
