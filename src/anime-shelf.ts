import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

// Coordinates in millimetres relative to the back edge of the shelf.
export function furnishShelf(shelf: T.Object3D) {
	const trim = new T.MeshStandardMaterial({ color: 0xf2eee6, roughness: 0.58 });
	const ink = new T.MeshStandardMaterial({ color: 0x232733 });
	const batches = new Map<T.Material, T.Mesh[]>();
	function collect(mesh: T.Mesh, material: T.Material) {
		const batch = batches.get(material) ?? [];
		batch.push(mesh);
		batches.set(material, batch);
	}
	function block(
		size: number[],
		pos: number[],
		material: T.Material,
		radius = 0,
	) {
		const [w, h, d] = size;
		const mesh = new T.Mesh(
			radius
				? new RoundedBoxGeometry(w, h, d, 1, radius)
				: new T.BoxGeometry(w, h, d),
			material,
		);
		mesh.position.set(pos[0], pos[1], pos[2]);
		mesh.castShadow = mesh.receiveShadow = true;
		collect(mesh, material);
		return mesh;
	}
	block([386, 17, 157], [0, -8.5, 78.5], trim, 1.6);
	for (const x of [-136, 141]) {
		block([10, 39, 5], [x, -36.5, 2.5], trim, 0.8);
		block([10, 5, 78], [x, -19.5, 39], trim, 0.8);
		block([7, 4, 71], [x, -36, 36], trim, 0.8).rotation.x = -0.48;
	}
	// One shared printed jacket atlas with numbered spines and a limited-edition carton.
	const sheet = document.createElement("canvas");
	sheet.width = 2048;
	sheet.height = 1024;
	const g = sheet.getContext("2d");
	if (!g) return;
	const map = new T.CanvasTexture(sheet);
	map.colorSpace = T.SRGBColorSpace;
	map.anisotropy = 4;
	const paper = new T.MeshStandardMaterial({ map, roughness: 0.65 });
	function label(
		i: number,
		w: number,
		h: number,
		x: number,
		y: number,
		z: number,
		angle = 0,
	) {
		const geo = new T.PlaneGeometry(w, h);
		const uv = geo.getAttribute("uv");
		for (let j = 0; j < 4; j++)
			uv.setX(j, (i * 100 + 1 + uv.getX(j) * (i === 14 ? 644 : 98)) / 2048);
		const face = new T.Mesh(geo, paper);
		face.position.set(x, y, z);
		face.rotation.z = angle;
		face.receiveShadow = true;
		collect(face, paper);
	}
	g.textAlign = "center";
	const color = ["#efe7cf", "#252534", "#b13b2f"];
	for (let i = 0; i < 14; i++) {
		const set = i < 6 ? 0 : i < 10 ? 1 : 2;
		const fg = set === 0 ? "#232333" : "#fbe9cb";
		g.save();
		g.translate(100 * i + 50, 0);
		g.fillStyle =
			i >= 10
				? ["#652f36", "#b44f3d", "#deb777", "#274242"][i - 10]
				: color[set];
		g.fillRect(-50, 0, 100, 1024);
		g.fillStyle = set === 0 ? "#bd3732" : "#c39857";
		g.fillRect(-50, 36, 100, 9);
		g.fillRect(-50, 810, 100, 10);
		g.beginPath();
		g.arc(0, 634, 36, 0, 7);
		g.fill();
		g.fillStyle = fg;
		g.font = "bold 36px Georgia";
		g.fillText("R", 0, 93);
		g.font = "bold 66px serif";
		Array.from(["星の列車", "夜行奇譚", "風の街"][set]).forEach((s, j) => {
			g.fillText(s, 0, 207 + j * 90);
		});
		g.font = "bold 46px Georgia";
		g.fillStyle = "#fff7e4";
		g.fillText(String(i + 1), 0, 650);
		g.fillStyle = fg;
		g.font = "bold 26px Georgia";
		g.fillText("RELAY", 0, 980);
		g.font = "bold 36px serif";
		g.fillText("文", 0, 879);
		g.fillText("庫", 0, 921);
		// Shadow at the spine hinge and a narrow satin highlight on the fold.
		const hinge = g.createLinearGradient(-50, 0, 50, 0);
		hinge.addColorStop(0, "#210d085c");
		hinge.addColorStop(0.09, "#210d0811");
		hinge.addColorStop(0.18, "#ffffff29");
		hinge.addColorStop(0.39, "#ffffff00");
		hinge.addColorStop(0.85, "#130e0a05");
		hinge.addColorStop(1, "#130e0a77");
		g.fillStyle = hinge;
		g.fillRect(-50, 0, 100, 1024);
		g.restore();
		if (i < 10) {
			const x = -176 + i * 19,
				h = (set ? 198 : 171) + Math.sin(i * 14) * 2.3,
				z = 46 + Math.sin(i * 5) * 2.6;
			block([18.8, h, z - 1], [x, h / 2, (z + 1) / 2], set ? ink : trim, 0.75);
			label(i, 18.6, h - 0.5, x, h / 2, z + 0.08);
		} else {
			const x = 136 + Math.sin(i * 3.6) * 3,
				y = (i - 9.5) * 19.5,
				z = 127 + Math.cos(i * 4) * 2;
			block([106, 19.5, 74], [x, y, z - 37], trim, 1);
			label(i, 19.1, 105, x, y, z + 0.08, Math.PI / 2);
		}
	}
	g.translate(1400, 0);
	g.fillStyle = "#1e3443";
	g.fillRect(0, 0, 648, 1024);
	g.fillStyle = "#ea593e";
	g.beginPath();
	g.arc(296, 378, 229, 0, 7);
	g.fill();
	g.fillStyle = "#fff0cd";
	g.font = "bold 58px Georgia";
	g.fillText("RELAY", 149, 81);
	g.font = "bold 34px serif";
	g.fillText("限定版", 532, 75);
	g.font = "italic bold 305px Georgia";
	g.fillText("07", 316, 492);
	g.font = "bold 102px serif";
	g.fillText("星の列車", 321, 741);
	g.fillRect(40, 797, 570, 5);
	g.font = "34px Georgia";
	g.fillText("1 / 7   SCALE   •   SERIES   II", 320, 910);
	block([102, 165, 47], [75, 82.5, 24], ink, 1);
	label(14, 101.5, 164, 75, 82.5, 47.7);
	// Batch the static shelf into three draw calls, including every printed spine.
	for (const [material, parts] of batches) {
		const geometries = parts.map((part) => {
			part.updateMatrix();
			return part.geometry.applyMatrix4(part.matrix);
		});
		const geometry = mergeGeometries(geometries);
		const batch = new T.Mesh(geometry, material);
		batch.castShadow = material !== paper;
		batch.receiveShadow = true;
		shelf.add(batch);
		for (const geometry of geometries) geometry.dispose();
	}
}
