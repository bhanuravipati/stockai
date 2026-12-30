import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export type Extra = "halo" | "lens" | null;

/** One agent: a small floating robot. It blinks, looks at things, and moves a little more while it speaks or works. */
export function makeRobot(extra: Extra, seed: number) {
  const group = new THREE.Group();
  const head = new THREE.Group();
  const shell = new THREE.MeshPhysicalMaterial({ metalness: 0.15, roughness: 0.32, clearcoat: 0.8, envMapIntensity: 0.55 });
  const dark = new THREE.MeshPhysicalMaterial({ color: "#0c0e16", metalness: 0.3, roughness: 0.15, clearcoat: 1, envMapIntensity: 0.6 });
  const light = new THREE.MeshBasicMaterial({ color: "#ffffff" });
  const glow = new THREE.MeshBasicMaterial();
  const add = (to: THREE.Group, shape: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(shape, material);
    mesh.position.set(x, y, z);
    to.add(mesh);
    return mesh;
  };
  add(head, new RoundedBoxGeometry(0.5, 0.4, 0.38, 4, 0.12), shell);
  add(head, new RoundedBoxGeometry(0.4, 0.25, 0.06, 4, 0.1), dark, 0, -0.005, 0.18);
  const eyes = [-0.085, 0.085].map((x) => add(head, new THREE.CapsuleGeometry(0.027, 0.045, 4, 10), light, x, 0, 0.215));
  for (const x of [-0.265, 0.265]) add(head, new THREE.SphereGeometry(0.055, 14, 14), dark, x, 0, 0);
  add(head, new THREE.CylinderGeometry(0.01, 0.01, 0.13, 8), dark, 0, 0.255, 0);
  const tip = add(head, new THREE.SphereGeometry(0.036, 14, 14), glow, 0, 0.33, 0);
  head.position.y = 0.16;
  group.add(head);
  add(group, new RoundedBoxGeometry(0.3, 0.24, 0.24, 4, 0.1), shell, 0, -0.19, 0);
  add(group, new THREE.SphereGeometry(0.034, 12, 12), glow, 0, -0.17, 0.115);
  const hands = [-0.24, 0.24].map((x) => add(group, new THREE.SphereGeometry(0.055, 14, 14), shell, x, -0.2, 0.08));
  if (extra === "halo") {
    const halo = add(group, new THREE.TorusGeometry(0.44, 0.014, 10, 60), glow, 0, 0.16, 0);
    halo.rotation.x = Math.PI / 2.3;
  }
  if (extra === "lens") {
    const lens = new THREE.Group();
    add(lens, new THREE.TorusGeometry(0.13, 0.02, 10, 36), dark);
    const pane = add(lens, new THREE.CircleGeometry(0.13, 30), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.28, side: THREE.DoubleSide }));
    (pane.material as THREE.MeshBasicMaterial).color.set("#9cc8ff");
    add(lens, new THREE.CylinderGeometry(0.016, 0.016, 0.16, 8), dark, 0, -0.21, 0);
    lens.position.set(0.36, 0, 0.2);
    group.add(lens);
  }

  return {
    group,
    wear(colour: THREE.Color) {
      shell.color.copy(colour);
      glow.color.copy(colour).lerp(new THREE.Color("white"), 0.35);
    },
    /** `busy` is from 0 to 1; `turn` is where it looks, sideways, in radians. */
    pose(seconds: number, size: number, busy: number, turn: number) {
      group.visible = size > 0.01;
      if (!group.visible) return;
      const t = seconds + seed * 1.7;
      group.scale.setScalar(size);
      group.position.y += Math.sin(t * 1.5) * 0.035 + Math.abs(Math.sin(t * 6)) * 0.05 * busy;
      group.rotation.y = turn * 0.55;
      head.rotation.set(Math.sin(t * 5) * 0.07 * busy, turn * 0.45 + Math.sin(t * 0.6) * 0.1, Math.sin(t * 3.1) * 0.06 * busy);
      const shut = t % 3.7 < 0.12 ? 0.12 : 1;
      eyes.forEach((eye) => (eye.scale.y = shut));
      tip.scale.setScalar(1 + busy * (0.5 + 0.4 * Math.sin(t * 9)));
      hands.forEach((hand, i) => (hand.position.y = -0.2 + Math.max(0, Math.sin(t * 5 + i * 2)) * 0.12 * busy));
    },
  };
}
