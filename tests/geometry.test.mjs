import { separateLead } from "../src/controller.ts";
import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
test("Desk geometry separates the CRT, console and controller body", async () => {
	const boxes = {};
	// Project onto the normal of the angled edge between the comics and bedding.
	const across = new T.Matrix4().makeRotationY(Math.atan(0.17));
	const projected = {};
	for (const [name, x, z, s, a] of [
		["tv", -0.088, -0.126, 1.13, 0.058],
		["console", 0.193, 0.224, 0.77, -0.15],
		["gamepad", 0.22, 0.22, 1, -0.08],
		["magazines-paper", 0.889, 0.165, 0.96, 1.4],
		["magazines", 0.889, 0.165, 0.96, 1.4],
		["pens", 0.843, -0.173, 0.94, -0.44],
		["margaery-rest", 0.562, 0.176, 0.706, -0.3],
		["boombox", 0.418, -0.174, 0.74, -0.124],
	]) {
		const b = fs.readFileSync("public/models/" + name + ".glb");
		const j = JSON.parse(b.toString("utf8", 20, 20 + b.readUInt32LE(12)));
		for (const m of j.meshes) for (const p of m.primitives) delete p.material;
		j.images = [];
		j.textures = [];
		j.materials = [];
		j.buffers[0].uri =
			"data:application/octet-stream;base64," +
			b.subarray(28 + b.readUInt32LE(12)).toString("base64");
		globalThis.ProgressEvent = class {};
		const { scene: o } = await new GLTFLoader().parseAsync(
			JSON.stringify(j),
			"",
		);
		o.rotation.y = a;
		o.scale.setScalar(s);
		o.position.set(
			x,
			name === "console" ? -0.0005 : name === "gamepad" ? -0.0011 : 0,
			z,
		);
		const box = new T.Box3().setFromObject(o, true);
		boxes[name] = box;
		if (name.startsWith("magazines") || name === "margaery-rest") {
			const rotated = new T.Group();
			rotated.applyMatrix4(across);
			rotated.add(o);
			projected[name] = new T.Box3().setFromObject(rotated, true);
			rotated.remove(o);
			o.updateMatrixWorld(true);
		}
		if (name === "margaery-rest") {
			const cat = o.getObjectByName("Margaery");
			assert.equal(cat.morphTargetInfluences.length, 1);
			const start = new T.Vector3(),
				end = new T.Vector3();
			let rise = 0;
			cat.morphTargetInfluences[0] = 1;
			for (let i = 0; i < cat.geometry.attributes.position.count; i++) {
				start
					.fromBufferAttribute(cat.geometry.attributes.position, i)
					.applyMatrix4(cat.matrixWorld);
				cat.getVertexPosition(i, end).applyMatrix4(cat.matrixWorld);
				if (start.y < 0.033) assert.ok(end.distanceTo(start) < 0.00001);
				rise = Math.max(rise, end.y - start.y);
			}
			assert.ok(rise > 0.003 && rise < 0.004);
			assert.ok(Math.abs(box.min.y) < 0.00002 && box.max.z < 0.463);
		}
		if (name === "gamepad") {
			const pad = new T.Box3();
			o.traverse((m) => {
				if (!m.isMesh) return;
				separateLead(m.geometry);
				const pos = m.geometry.attributes.position;
				for (const i of m.geometry.index.array)
					pad.expandByPoint(
						new T.Vector3()
							.fromBufferAttribute(pos, i)
							.applyMatrix4(m.matrixWorld),
					);
			});
			boxes.gamepad = pad;
		}
	}
	assert.ok(boxes.console.min.z - boxes.tv.max.z > 0.008);
	assert.ok(boxes.gamepad.min.z > boxes.console.max.z);
	assert.ok(boxes.gamepad.max.z < 0.463);
	const blanket = boxes["margaery-rest"];
	for (const key of ["magazines-paper", "magazines"]) {
		assert.ok(projected[key].min.x > projected["margaery-rest"].max.x + 0.002);
		assert.ok(boxes[key].min.z > boxes.pens.max.z);
		assert.ok(boxes[key].max.x < 1.025 && Math.abs(boxes[key].min.y) < 0.0001);
		// Leave space for the optional cup at z=.387.
		assert.ok(boxes[key].max.z < 0.387 - 0.045);
	}
	for (const key of ["console", "boombox", "pens", "gamepad"]) {
		assert.ok(!blanket.intersectsBox(boxes[key]), key);
	}
	assert.ok(Math.abs(boxes.console.min.y + 0.0005) < 0.00001);
	assert.ok(Math.abs(boxes.gamepad.min.y + 0.0005) < 0.002);
});
