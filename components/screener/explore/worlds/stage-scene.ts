/** The stage of the simple worlds: one kind of piece, plain boxes to stand on, and names. Knows nothing of companies. */
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export type Shape = "person" | "coin" | "block";
export interface Piece {
  /** Keeps a piece itself from one picture to the next, so it moves and is not made anew. */
  key: string;
  /** The company it belongs to. */
  id: string;
  x: number; y: number; z: number; w: number; h: number; color: string;
  /** How deep, when not as deep as wide. */
  d?: number;
  /** Turned about its foot, in radians, as the beam of a scale is. */
  turn?: number;
  /** Milliseconds before it sets off. */
  wait?: number;
}
export interface Prop { x: number; y: number; z: number; w: number; h: number; d: number; color: string; clear?: number }
/** A name, at a place or above a piece it travels with. The first ones win where two would touch. */
export interface Name { key: string; x?: number; y?: number; z?: number; on?: string; side?: "over" | "under" | "right" }
export interface Picture {
  pieces: Piece[]; props: Prop[]; names: Name[];
  /** What must fit the window: its middle and its size, seen from `from`. */
  view: { x: number; y: number; z: number; w: number; h: number; from: [number, number, number] };
  ms: number;
  /** How high pieces jump on the way. */
  hop?: number;
  /** Even speed, for a race. */
  even?: boolean;
}
export interface Stage { show: (picture: Picture) => void; mark: (id: string | null) => void; home: () => void; dispose: () => void }
interface Spot { x: number; y: number }

const MOST = 2000;
const DROP = 26;
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

function shapeOf(shape: Shape): THREE.BufferGeometry {
  if (shape === "coin") return new THREE.CylinderGeometry(0.5, 0.5, 0.86, 28).translate(0, 0.43, 0);
  if (shape === "block") return new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const body = new THREE.CylinderGeometry(0.17, 0.36, 0.62, 20).translate(0, 0.31, 0);
  const head = new THREE.SphereGeometry(0.22, 20, 14).translate(0, 0.78, 0);
  return mergeGeometries([body, head])!;
}

export function makeStage(host: HTMLElement, shape: Shape, { motion, name, onHover, onPick }: {
  motion: boolean;
  name: (key: string, spot: Spot | null) => void;
  onHover: (id: string | null, spot: Spot) => void;
  onPick: (id: string) => void;
}): Stage | null {
  let renderer: THREE.WebGLRenderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); } catch { return null; }
  renderer.setPixelRatio(Math.min(1.75, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  const canvas = renderer.domElement;
  canvas.className = "absolute inset-0 size-full cursor-grab touch-pan-y active:cursor-grabbing";
  host.prepend(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(20, 1, 1, 1600);
  const controls = new OrbitControls(camera, canvas);
  // Turned only a little: from behind or below, one piece would hide another and the rule could not be read.
  Object.assign(controls, { enableZoom: false, enablePan: false, enableDamping: motion, minPolarAngle: 0.5, maxPolarAngle: 1.45 });
  scene.add(new THREE.HemisphereLight(0xffffff, 0x6a7690, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 2.1);
  sun.position.set(-40, 90, 60);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -80, right: 80, top: 80, bottom: -80, near: 1, far: 260 });
  scene.add(sun);

  const mesh = new THREE.InstancedMesh(shapeOf(shape), new THREE.MeshStandardMaterial(shape === "coin" ? { roughness: 0.38, metalness: 0.25 } : { roughness: 0.55 }), MOST);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.count = 0;
  scene.add(mesh);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const set = new THREE.Group();
  scene.add(set);

  type Now = Piece & { tone: THREE.Color };
  let picture: Picture | null = null;
  let tones: THREE.Color[] = [];
  let before = new Map<string, Now>();
  let current: Now[] = [];
  let byKey = new Map<string, Now>();
  let began = 0;
  let marked: string | null = null;
  let waiting = 0;
  let seen = true;
  let atHome = true;
  const spare = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  const turned = new THREE.Quaternion();
  const FRONT = new THREE.Vector3(0, 0, 1);
  const WHITE = new THREE.Color("#ffffff");

  function place(now: number): boolean {
    if (!picture) return false;
    let moving = false;
    const { pieces, ms, hop = 0, even } = picture;
    current = pieces.map((p, i) => {
      const t = motion ? Math.min(1, Math.max(0, (now - began - (p.wait ?? 0)) / ms)) : 1;
      if (t < 1) moving = true;
      const old = before.get(p.key);
      const k = even ? t : ease(t);
      if (!old) {
        const drop = shape === "coin" ? DROP * (1 - t * t) : 0;
        return { ...p, y: p.y + drop, w: t > 0 ? p.w : 0, h: t > 0 ? p.h : 0, tone: tones[i] };
      }
      const mix = (a: number, b: number) => a + (b - a) * k;
      const climbs = Math.abs(p.y - old.y) > 0.01;
      return { ...p, x: mix(old.x, p.x), y: mix(old.y, p.y) + (climbs ? Math.sin(Math.PI * t) * hop : 0), z: mix(old.z, p.z), w: mix(old.w, p.w), h: mix(old.h, p.h), turn: mix(old.turn ?? 0, p.turn ?? 0), tone: old.tone.clone().lerp(tones[i], k) };
    });
    byKey = new Map(current.map((p) => [p.key, p]));
    current.forEach((p, i) => {
      const on = p.id === marked;
      const grow = on && shape === "person" ? 1.2 : 1;
      mesh.setMatrixAt(i, matrix.compose(spare.set(p.x, p.y, p.z), turned.setFromAxisAngle(FRONT, p.turn ?? 0), new THREE.Vector3(p.w * grow, p.h * grow, (p.w && (p.d ?? p.w)) * grow)));
      mesh.setColorAt(i, on && shape === "person" ? WHITE : p.tone);
    });
    mesh.count = current.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.boundingSphere = null; // where it can be clicked has moved
    return moving;
  }

  const ask = () => { if (!waiting && seen) waiting = requestAnimationFrame(paint); };
  let moving = false;
  function paint(now: number) {
    waiting = 0;
    if (moving) moving = place(now);
    controls.update();
    renderer.render(scene, camera);
    for (const n of picture?.names ?? []) {
      const p = n.on ? byKey.get(n.on) : null;
      if (n.on && (!p || !p.h)) { name(n.key, null); continue; }
      if (p) spare.set(p.x, p.y + p.h * 1.15, p.z); else spare.set(n.x ?? 0, n.y ?? 0, n.z ?? 0);
      spare.project(camera);
      name(n.key, spare.z > 1 ? null : { x: ((spare.x + 1) / 2) * host.clientWidth, y: ((1 - spare.y) / 2) * host.clientHeight });
    }
    if (moving) ask();
  }
  controls.addEventListener("change", ask);
  controls.addEventListener("start", () => { atHome = false; });

  function home() {
    if (!picture || !host.clientWidth) return;
    const { view: v } = picture;
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const away = Math.max(v.w / 2 / (half * camera.aspect), v.h / 2 / half);
    controls.target.set(v.x, v.y, v.z);
    camera.position.set(...v.from).normalize().multiplyScalar(away).add(controls.target);
    const turn = Math.atan2(v.from[0], v.from[2]);
    Object.assign(controls, { minAzimuthAngle: turn - 0.7, maxAzimuthAngle: turn + 0.7 });
    atHome = true;
    controls.update();
    ask();
  }
  const resize = new ResizeObserver(() => {
    if (!host.clientWidth || !host.clientHeight) return;
    renderer.setSize(host.clientWidth, host.clientHeight, false);
    camera.aspect = host.clientWidth / host.clientHeight;
    camera.updateProjectionMatrix();
    if (atHome) home();
    ask();
  });
  resize.observe(host);
  const visible = new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; ask(); });
  visible.observe(host);

  const ray = new THREE.Raycaster();
  function under(e: PointerEvent): { id: string | null; spot: Spot } {
    const area = canvas.getBoundingClientRect();
    const spot = { x: e.clientX - area.left, y: e.clientY - area.top };
    ray.setFromCamera(new THREE.Vector2((spot.x / area.width) * 2 - 1, 1 - (spot.y / area.height) * 2), camera);
    const hit = ray.intersectObject(mesh)[0];
    return { id: hit?.instanceId === undefined ? null : (current[hit.instanceId]?.id ?? null), spot };
  }
  let pressed: Spot | null = null;
  const move = (e: PointerEvent) => { if (e.buttons) return; const { id, spot } = under(e); canvas.style.cursor = id ? "pointer" : ""; onHover(id, spot); };
  const down = (e: PointerEvent) => { pressed = { x: e.clientX, y: e.clientY }; onHover(null, pressed); };
  const up = (e: PointerEvent) => { if (pressed && Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) < 5) { const { id } = under(e); if (id) onPick(id); } pressed = null; };
  const leave = () => onHover(null, { x: 0, y: 0 });
  const heard = { pointermove: move, pointerdown: down, pointerup: up, pointerleave: leave };
  for (const [type, fn] of Object.entries(heard)) canvas.addEventListener(type, fn as EventListener);

  const clear = () => { for (const p of [...set.children] as THREE.Mesh[]) { (p.material as THREE.Material).dispose(); set.remove(p); } };
  return {
    show(next) {
      const first = !picture;
      const looks = JSON.stringify(picture?.view) !== JSON.stringify(next.view);
      if (JSON.stringify(picture?.props) !== JSON.stringify(next.props)) {
        clear();
        for (const p of next.props) {
          const part = new THREE.Mesh(box, new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.9, transparent: p.clear !== undefined, opacity: p.clear ?? 1 }));
          part.position.set(p.x, p.y + p.h / 2, p.z);
          part.scale.set(p.w, p.h, p.d);
          part.receiveShadow = true;
          set.add(part);
        }
      }
      before = new Map(current.map((p) => [p.key, p]));
      picture = { ...next, pieces: next.pieces.slice(0, MOST) };
      tones = picture.pieces.map((p) => new THREE.Color(p.color));
      began = performance.now();
      moving = true;
      if (first || (looks && atHome)) home();
      ask();
    },
    mark(id) { marked = id; moving = true; ask(); },
    home,
    dispose() {
      cancelAnimationFrame(waiting);
      resize.disconnect();
      visible.disconnect();
      controls.dispose();
      for (const [type, fn] of Object.entries(heard)) canvas.removeEventListener(type, fn as EventListener);
      clear();
      for (const part of [box, mesh.geometry, mesh.material as THREE.Material, mesh]) part.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
