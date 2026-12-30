import * as T from "three";
// Coordinates in metres. Tape anchors the top, while an unsupported lower
// corner and the free edges can curl out of contact with the plaster.
export function printSheet(
	w: number,
	h: number,
	id: string | number,
	margin = 0,
) {
	const seed = Array.from(String(id)).reduce(
		(a, c) => a * 3 + c.charCodeAt(0),
		0,
	);
	const geo = new T.PlaneGeometry(w + 2 * margin, h + 2 * margin, 12, 16);
	const p = geo.attributes.position;
	for (let j = 0; j < p.count; j++) {
		const u = p.getX(j) / w + 0.5,
			v = 0.5 - p.getY(j) / h;
		const loose = Math.max(0, seed % 2 ? u : 1 - u);
		const bow =
			Math.sin(Math.PI * u) *
			Math.sin(Math.PI * Math.min(1, Math.max(0, v))) ** 2 *
			0.0013;
		const curl =
			Math.max(0, v) ** 4 *
			(0.0009 + (0.0031 + (seed % 8) * 0.00092) * loose ** 3);
		p.setZ(j, bow + curl + .00042*Math.sin(11*u+seed)*v*v);
	}
	geo.computeVertexNormals();
	return geo;
}
export function fitPrint(
	mesh: T.Mesh<T.PlaneGeometry, T.MeshStandardMaterial>,
	w: number,
	h: number,
) {
	mesh.onBeforeRender = () => {
		const img = mesh.material.map?.image as
			| { width: number; height: number }
			| undefined;
		if (!img?.width) return;
		const imageAspect = img.width / img.height,
			paperAspect = w / h;
		const du = Math.min(1, paperAspect / imageAspect),
			dv = Math.min(1, imageAspect / paperAspect);
		const uv = mesh.geometry.attributes.uv;
		for (let j = 0; j < uv.count; j++)
			uv.setXY(j, 0.5 + (uv.getX(j) - 0.5) * du, 0.5 + (uv.getY(j) - 0.5) * dv);
		uv.needsUpdate = true;
		mesh.onBeforeRender = () => {};
	};
}
