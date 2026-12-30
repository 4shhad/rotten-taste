import * as T from "three";

// u runs out from the binding, v from head to foot. Heights are in metres.
function point(side: number, u: number, v: number, layer: number) {
	const right = side > 0;
	const wave = Math.sin(layer * 1.87 + v * 2 + side);
	const edge = u * u * u * (0.00155 * wave + 0.0016 * Math.sin(4 * v + side));
	const corner = u ** 7 * v ** 6;
	const bend = (1 - Math.exp(-12 * u)) * (1 - 0.85 * u);
	const ridge = (right ? 0.032 : 0.022) * bend;
	const thickness = ((right ? 0.016 : 0.012) * layer) / 24;
	const height =
		0.0018 +
		thickness * (0.57 + 0.43 * (1 - Math.exp(-12 * u))) +
		ridge * (0.07 + (0.93 * layer) / 24) +
		0.0016 * u * Math.sin(3.8 * v + side) +
		corner * (right ? 0.004 : 0.0012);
	return [
		side * (0.001 + u * (0.14 + layer * 0.00032) + edge),
		height,
		(v - 0.5) * (0.204 + wave * 0.0012) +
			u * u * 0.0026 * side -
			corner * 0.0026,
	];
}

function page(side: number, level: number) {
	const geo = new T.BufferGeometry(),
		pos: number[] = [],
		uv: number[] = [],
		c: number[] = [],
		indices: number[] = [];
	const cols = 36,
		rows = 10;
	for (let j = 0; j <= rows; j++)
		for (let i = 0; i <= cols; i++) {
			const u = i / cols,
				v = j / rows;
			pos.push(...point(side, u, v, level));
			uv.push(side === 1 ? u : 1 - u, 1 - v);
			const shade =
				(0.33 + 0.67 * (1 - Math.exp(-16 * u))) * (1 - 0.055 * u ** 9);
			c.push(shade, shade * 0.979, shade * 0.91);
			if (j && i) {
				const a = j * (cols + 1) + i;
				indices.push(a - cols - 2, a - 1, a, a - cols - 2, a, a - cols - 1);
			}
		}
	if (side < 0) indices.reverse();
	geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
	geo.setAttribute("color", new T.Float32BufferAttribute(c, 3));
	geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
	geo.setIndex(indices);
	geo.computeVertexNormals();
	return geo;
}

// Slice the ragged cut edges in a single indexed mesh per side.
function edgeBlock(side: number) {
	const g = new T.BufferGeometry(),
		pos: number[] = [],
		color: number[] = [],
		index: number[] = [];
	for (let layer = 0; layer < 24; layer++) {
		const tone =
			layer === 0
				? 0.14
				: 0.62 + 0.12 * Math.sin(layer * 7.7) + 0.049 * Math.sin(layer * 4.11);
		for (let j = 0; j <= 82; j++) {
			const u = j < 36 ? j / 36 : j < 46 ? 1 : (82 - j) / 36,
				v = j < 36 ? 0 : j < 46 ? (j - 36) / 10 : 1;
			for (let n = 0; n < 2; n++) {
				const a = point(side, u, v, layer + n);
				const t =
					tone * (n ? 0.97 : 0.71) * (0.42 + 0.58 * Math.min(1, u * 10));
				pos.push(...a);
				color.push(t, t * 0.91, t * 0.76);
			}
			if (j) {
				const a = pos.length / 3 - 1;
				index.push(a - 3, a - 2, a, a - 3, a, a - 1);
			}
		}
	}
	g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
	g.setAttribute("color", new T.Float32BufferAttribute(color, 3));
	g.setIndex(index);
	g.computeVertexNormals();
	return g;
}

function ink(side: number, manager: T.LoadingManager, changed: () => void) {
	const page = document.createElement("canvas");
	page.width = 540;
	page.height = 760;
	const ctx = page.getContext("2d");
	if (!ctx) throw Error("Canvas unavailable");
	const texture = new T.CanvasTexture(page);
	texture.colorSpace = T.SRGBColorSpace;
	texture.anisotropy = 8;
	ctx.fillStyle = "#f0e8d5";
	ctx.fillRect(0, 0, 540, 760);
	const loader = new T.ImageLoader(manager);
	const panels =
		side < 0
			? [
					[22, 24, 496, 432, 0],
					[22, 468, 284, 264, 1],
					[316, 468, 202, 264, 2],
				]
			: [
					[23, 23, 495, 438, 3],
					[23, 470, 192, 263, 4],
					[225, 470, 293, 263, 5],
				];
	for (const [x, y, w, h, k] of panels) {
		const file = ["h6", "h3", "45376", "h3", "55738", "h6"][k];
		loader.load("/room/" + file + ".jpg", (img) => {
			const W = img.width,
				H = img.height,
				s = Math.max(w / W, h / H) * (k === 2 || k === 5 ? 1.7 : 1.02);
			ctx.save();
			ctx.beginPath();
			ctx.rect(x, y, w, h);
			ctx.clip();
			ctx.filter = "grayscale(1) contrast(1.65)";
			ctx.globalCompositeOperation = "multiply";
			ctx.drawImage(
				img,
				x - (s * W - w) * (k % 3 === 0 ? 0.25 : 0.65),
				y - (s * H - h) * 0.42,
				W * s,
				H * s,
			);
			ctx.restore();
			ctx.strokeStyle = "#201f1c";
			ctx.lineWidth = 5;
			ctx.strokeRect(x, y, w, h);
			texture.needsUpdate = true;
			changed();
		});
	}
	ctx.fillStyle = "#433c32";
	ctx.font = "bold 16px serif";
	ctx.fillText(side < 0 ? "126" : "125", side < 0 ? 22 : 490, 753);
	return texture;
}
export function paperback(
	parent: T.Object3D,
	manager: T.LoadingManager,
	changed: () => void,
) {
	let update = (amount: number) => {
		void amount;
	};
	const leaf = new T.Group();
	parent.add(leaf);
	function put(g: T.BufferGeometry, m: T.Material, node = parent) {
		const a = new T.Mesh(g, m);
		a.castShadow = a.receiveShadow = true;
		node.add(a);
		return a;
	}
	for (const side of [-1, 1]) {
		put(
			edgeBlock(side),
			new T.MeshStandardMaterial({
				vertexColors: true,
				side: T.DoubleSide,
				roughness: 0.98,
			}),
		);
		put(
			page(side, 0),
			new T.MeshStandardMaterial({ color: 0x382f27, side: T.DoubleSide }),
		);
		put(
			page(side, 24),
			new T.MeshStandardMaterial({
				map: side > 0 ? ink(-1, manager, changed) : null,
				color: 0xefe5cb,
				side: T.DoubleSide,
				vertexColors: true,
			}),
		);
		const surface = put(
			page(side, 25),
			new T.MeshStandardMaterial({
				map: ink(side, manager, changed),
				roughness: 0.93,
				side: T.DoubleSide,
				vertexColors: true,
			}),
			side === 1 ? leaf : parent,
		);
		surface.castShadow = false;
		if (side === 1) {
			const geo = surface.geometry,
				position = geo.getAttribute("position") as T.BufferAttribute;
			const original = new Float32Array(position.array);
			const uv = geo.getAttribute("uv");
			surface.material.side = T.FrontSide;
			const reverse = put(
				geo,
				new T.MeshStandardMaterial({
					map: ink(-1, manager, changed),
					side: T.BackSide,
					roughness: 0.95,
					vertexColors: true,
				}),
				leaf,
			);
			reverse.castShadow = false;
			surface.frustumCulled = reverse.frustumCulled = false;
			position.setUsage(T.DynamicDrawUsage);
			update = (amount: number) => {
				const angle = amount * Math.PI,
					bend = Math.sin(angle),
					width = 0.148;
				// Integrate the local tangent along each strip. The head and foot
				// follow slightly different curvatures while the binding stays fixed.
				for (let j = 0; j < position.count; j++) {
					const u = uv.getX(j),
						v = uv.getY(j);
					const x = original[3 * j],
						y = original[3 * j + 1],
						z = original[3 * j + 2];
					const tangent = angle + bend * (0.51 + 0.22 * v),
						curve = -bend * (1.27 + 0.28 * v);
					const length = x / width;
					const dx =
						Math.abs(curve) < 1e-5
							? x * Math.cos(angle)
							: (width *
									(Math.sin(tangent + curve * length) - Math.sin(tangent))) /
								curve;
					const dy =
						Math.abs(curve) < 1e-5
							? x * Math.sin(angle)
							: (width *
									(Math.cos(tangent) - Math.cos(tangent + curve * length))) /
								curve;
					position.setXYZ(
						j,
						dx,
						dy + y * (1 - 0.75 * bend * bend) - 0.0027 * amount * u,
						z + 0.002 * bend * u * u * (v - 0.5),
					);
				}
				position.needsUpdate = true;
				geo.computeVertexNormals();
			};
		}
	}
	const binding = put(
		new T.CylinderGeometry(0.0045, 0.0045, 0.203, 12),
		new T.MeshStandardMaterial({ color: 0x413a30, roughness: 0.98 }),
	);
	binding.position.y = 0.005;
	binding.rotation.x = Math.PI / 2;
	return update;
}
