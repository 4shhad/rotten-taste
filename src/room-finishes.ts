import * as T from "three";

// The projection stays fixed in metres when a landscape phone extends the wall.
export function bakedLight(
	m: T.MeshStandardMaterial,
	bounce: T.Texture,
	table: boolean,
) {
	m.customProgramCacheKey = () => (table ? "desktop-bounce" : "plaster-bounce");
	m.onBeforeCompile = (s) => {
		s.uniforms.roomBounce = { value: bounce };
		s.vertexShader =
			"varying vec3 fixedPoint;\n" +
			s.vertexShader.replace(
				"#include <worldpos_vertex>",
				"#include <worldpos_vertex>\nfixedPoint=(modelMatrix*vec4(transformed,1.)).xyz;",
			);
		s.fragmentShader =
			"uniform sampler2D roomBounce; varying vec3 fixedPoint;\n" +
			s.fragmentShader.replace(
				"#include <map_fragment>",
				`#include <map_fragment>
 vec2 projection=vec2(.5+fixedPoint.x/2.05,${table ? "(.463-fixedPoint.z)/.86" : "(fixedPoint.y+.11)/.85"});
 vec3 bounce=texture2D(roomBounce,projection).rgb;
 float valid=1.-smoothstep(.45,.5,abs(projection.x-.5));
 ${table ? "valid*=1.-smoothstep(.001,.008,abs(fixedPoint.y));" : "valid*=1.-smoothstep(.45,.5,abs(projection.y-.5));"}
 diffuseColor.rgb*=mix(vec3(1.),bounce,valid*.86);
 diffuseColor.rgb*=mix(vec3(1.12,1.16,1.21),vec3(.89,.86,.82),smoothstep(-1.,.7,fixedPoint.x));
 `,
			);
		s.fragmentShader = s.fragmentShader.replace(
			"#include <opaque_fragment>",
			`outgoingLight*=mix(vec3(1.),bounce,valid*.91);
#include <opaque_fragment>`,
		);
	};
}
export function finishModel(name: string, obj: T.Object3D) {
	obj.traverse((node) => {
		if (!(node instanceof T.Mesh)) return;
		const m = node.material as T.MeshStandardMaterial;
		if (name === "lamp") {
			if (m.name.endsWith("_light")) {
				m.emissive.setHex(0xffecd1);
				m.emissiveIntensity = 1.15;
			} else m.roughness = 0.65;
		}
		if (name === "plant" && m.name.endsWith("leaves")) {
			const p = node.geometry.attributes.position;
			const data = new Float32Array(p.count * 3);
			for (let i = 0; i < p.count; i++) {
				const t = Math.sin(
					5.1 * p.getX(i) + 3.35 * p.getY(i) + 6.2 * p.getZ(i),
				);
				data.set([0.97 + 0.11 * t, 0.95 + 0.07 * t, 0.89 - 0.1 * t], 3 * i);
			}
			node.geometry.setAttribute("color", new T.BufferAttribute(data, 3));
			m.vertexColors = true;
		}
		if (name === "console" || name === "gamepad" || name === "boombox") {
			m.roughness = m.name.includes("speakers") ? 1 : 0.84;
			m.color.multiplyScalar(1.09);
		}
		if (name === "magazines") m.roughness = 0.45;
		if (name === "books" || name === "stack") m.roughness = 0.82;
	});
}
