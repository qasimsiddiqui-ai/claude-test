// A 3D model (glTF/GLB) restyled into Pixel Machine (ADR-0002). three.js's
// GLTFLoader reads the shapes and the node tree; everything else is the
// style's: each material is replaced by the toon material of its palette role
// (pm.roleForMaterial: named, emissive, glass, metal, else the nearest ramp),
// the roots are moved and scaled to the padlock's size (pm.modelObject), and
// every node becomes a part the schedule can move, flash, fade, hide, label
// and explode. The outline, rim, glow and low-res dither passes then treat it
// exactly like a parts-kit object.

import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { pixelMachineStyle as pm } from "@studio/formats";
import { roleMaterial, type Shared, type Uniform } from "./materials";
import type { BuiltObject, PartNode } from "./parts3d";

/** Parse GLB or glTF JSON bytes (embedded buffers only: the upload checks refused anything else). */
export async function parseModel(bytes: ArrayBuffer): Promise<GLTF> {
  const loader = new GLTFLoader();
  return loader.parseAsync(bytes, "");
}

/** The style's object from a parsed model and its pm.modelObject description. */
export function buildModelObject(gltf: GLTF, model: pm.ModelObject, shared: Shared, fades: { xray: Uniform<number> }): BuiltObject {
  const root = new THREE.Group();
  const scene = gltf.scene;
  root.add(scene);

  // glTF node index of each three.js node.
  const objectOf = new Map<number, THREE.Object3D>();
  scene.traverse((o) => {
    const a = gltf.parser.associations.get(o as never) as { nodes?: number } | undefined;
    if (a?.nodes !== undefined && !objectOf.has(a.nodes)) objectOf.set(a.nodes, o);
  });

  // Normalise to the padlock's size and centre it. The scale is baked into every translation and into the
  // geometry (a uniform scale commutes with rotations and scales), so every node's space is in the style's
  // units: a motion offset of 1 means the same in a model as in a parts-kit object.
  const { center, scale } = model.normalize;
  const roots = new Set(scene.children);
  const scaled = new Set<THREE.BufferGeometry>();
  scene.traverse((o) => {
    if (o === scene) return;
    if (roots.has(o)) o.position.set(o.position.x - center[0], o.position.y - center[1], o.position.z - center[2]);
    o.position.multiplyScalar(scale);
    const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
    if (g && !scaled.has(g)) {
      g.scale(scale, scale, scale);
      scaled.add(g);
    }
  });

  const partByObject = new Map<THREE.Object3D, string>();
  const partInfo = new Map(model.object.parts.map((p) => [p.id, p]));
  model.partOf.forEach((id, index) => {
    const o = id ? objectOf.get(index) : undefined;
    if (o && id) partByObject.set(o, id);
  });
  /** The part a mesh belongs to: the nearest node at or above it. */
  const owner = (o: THREE.Object3D): string | null => {
    for (let x: THREE.Object3D | null = o; x; x = x.parent) {
      const id = partByObject.get(x);
      if (id) return id;
    }
    return null;
  };
  const isShell = (id: string | null) => {
    for (let p = id ? partInfo.get(id) : undefined; p; p = p.parent ? partInfo.get(p.parent) : undefined) if (p.shell) return true;
    return false;
  };

  // Replace every material with its role's, one per part and role (each part fades on its own).
  const materialsOf = new Map<string, THREE.ShaderMaterial[]>();
  const cache = new Map<string, THREE.ShaderMaterial>();
  const roleOf = (m: THREE.Material | undefined): pm.Role => {
    const a = m ? (gltf.parser.associations.get(m as never) as { materials?: number } | undefined) : undefined;
    return (a?.materials !== undefined ? model.roles[a.materials]?.role : undefined) ?? "body";
  };
  const restyle = (part: string, role: pm.Role) => {
    const key = `${part}|${role}`;
    let m = cache.get(key);
    if (!m) {
      m = roleMaterial(shared, role, { opacity: { value: 1 }, xray: isShell(part) ? fades.xray : undefined, side: THREE.DoubleSide });
      cache.set(key, m);
      const list = materialsOf.get(part) ?? [];
      list.push(m);
      materialsOf.set(part, list);
    }
    return m;
  };
  const meshes: THREE.Mesh[] = [];
  scene.traverse((o) => {
    if ((o as THREE.Line).isLine || (o as THREE.Points).isPoints) {
      o.visible = false; // the style draws surfaces only
      return;
    }
    if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
  });
  for (const mesh of meshes) {
    const part = owner(mesh) ?? model.object.parts[0]!.id;
    const old = mesh.material;
    mesh.material = Array.isArray(old) ? old.map((m) => restyle(part, roleOf(m))) : restyle(part, roleOf(old));
    (Array.isArray(old) ? old : [old]).forEach((m) => {
      for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
      m.dispose();
    });
    const g = mesh.geometry;
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(g.attributes.position!.count * 2), 2));
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = false;
  }

  const nodes = new Map<string, PartNode>();
  for (const p of model.object.parts) {
    const index = model.partOf.indexOf(p.id);
    const node = objectOf.get(index);
    if (!node) continue;
    nodes.set(p.id, {
      part: p,
      node,
      rest: { position: node.position.clone(), quaternion: node.quaternion.clone(), scale: node.scale.clone() },
      axis: "y",
      materials: materialsOf.get(p.id) ?? [],
    });
  }

  const subtree = new Map<string, THREE.ShaderMaterial[]>();
  const subtreeMaterials = (id: string) => {
    let hit = subtree.get(id);
    if (!hit) {
      const set = new Set<THREE.ShaderMaterial>();
      nodes.get(id)?.node.traverse((o) => {
        const m = (o as THREE.Mesh).material;
        for (const x of Array.isArray(m) ? m : m ? [m] : []) if (x instanceof THREE.ShaderMaterial && "uFlash" in x.uniforms) set.add(x);
      });
      hit = [...set];
      subtree.set(id, hit);
    }
    return hit;
  };
  const anchorOf = (id: string, out: THREE.Vector3) => {
    const n = nodes.get(id);
    if (!n) return null;
    const a = n.part.anchor;
    out.set(a?.[0] ?? 0, a?.[1] ?? 0, a?.[2] ?? 0);
    return n.node.localToWorld(out);
  };
  return { root, nodes, subtreeMaterials, anchorOf, bounds: model.bounds };
}
