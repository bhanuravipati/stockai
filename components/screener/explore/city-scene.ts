/** The 3D market: buildings on blocks. Knows nothing of companies; `city.tsx` tells it what to build. */
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { Roof } from "@/lib/screener/families";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export interface Building {
  id: string; x: number; z: number; w: number; d: number; h: number; color: string;
  /** The part of its windows with light; null draws no windows. */
  lit: number | null;
  /** 0 to 1: how far cracks climb from its base. */
  crack: number;
  /** Not part of the answer: its lights are off. */
  dark?: boolean;
  /** The shape on its roof: the kind of business. */
  roof?: Roof;
  crane?: boolean;
  /** 1 sun, -1 rain. */
  weather?: number;
  /** The height of its glass outline. */
  glass?: number | null;
}
export interface Block { name: string; x: number; z: number; w: number; d: number }
export interface City {
  build: (buildings: Building[], blocks: Block[], dark: boolean) => void;
  flyTo: (target: { x: number; z: number; size: number; tall?: number } | null) => void;
  mark: (id: string | null) => void;
  dispose: () => void;
}

/** The longer side of the whole city. */
export const WIDE = 120;
export const DEEP = 84;
const MOST = 5000;
const GROW_MS = 900;
const FLY_MS = 1100;
const ease = (t: number) => 1 - (1 - t) ** 3;
const HOME = { eye: new THREE.Vector3(0, 78, 92), at: new THREE.Vector3(0, 0, 4) };

/** Cranes, sun and rain are drawn only from this near: on hundreds of small buildings they would be noise. */
const NEAR = 62;

/** Windows and cracks are painted on the walls by the graphics card, so 2,000 buildings cost no more than plain boxes. */
const PAINT_VARS = "varying vec3 vSpot; flat varying vec3 vSide; flat varying vec3 vSize; flat varying vec4 vLook;";
const PAINT = `
  float shade = 1.0 - 0.8 * vLook.z;
  diffuseColor.rgb *= shade;
  if (abs(vSide.y) < 0.5) {
    bool onX = abs(vSide.x) > 0.5;
    float across = onX ? vSpot.z : vSpot.x;
    float wide = onX ? vSize.z : vSize.x;
    if (vLook.x >= 0.0 && vSize.y > 0.5) {
      vec2 grid = vec2((across / wide + 0.5) * max(1.0, floor(wide / 0.55)), vSpot.y / vSize.y * max(1.0, floor(vSize.y / 0.62)));
      vec2 cell = floor(grid);
      vec2 in01 = fract(grid);
      vec2 blur = fwidth(grid);
      float sharp = 1.0 - smoothstep(0.3, 0.8, max(blur.x, blur.y));
      float pane = step(0.24, in01.x) * step(in01.x, 0.76) * step(0.26, in01.y) * step(in01.y, 0.74);
      float dice = fract(sin(dot(cell + vLook.w * 91.0 + (onX ? 17.0 : 3.0), vec2(12.9898, 78.233))) * 43758.5453);
      float on = step(dice, vLook.x);
      diffuseColor.rgb *= 1.0 - 0.55 * pane * (1.0 - on) * sharp;
      totalEmissiveRadiance += vec3(1.0, 0.76, 0.4) * mix(0.13 * vLook.x, 0.95 * pane * on, sharp) * shade * shade;
    }
    if (vLook.y > 0.0) {
      float reach = vSize.y * (0.25 + 0.6 * vLook.y);
      float zig = abs(fract(vSpot.y * 0.9 + vLook.w) - 0.5) * 0.9 + abs(fract(vSpot.y * 2.7 + vLook.w * 3.0) - 0.5) * 0.3;
      float line = abs(fract(across * 0.75 + zig + vLook.w * 7.0) - 0.5);
      float thick = 0.03 + 0.07 * vLook.y;
      float fade = 1.0 - smoothstep(0.2, 1.0, vSpot.y / reach);
      float crack = (1.0 - smoothstep(thick * fade, thick * fade + fwidth(across) * 0.8 + 0.01, line)) * step(0.02, fade);
      diffuseColor.rgb *= 1.0 - 0.9 * crack;
      totalEmissiveRadiance += vec3(1.0, 0.22, 0.05) * (crack * 0.9 + 0.12 * fade * vLook.y) * shade * shade;
    }
  }
`;

/** Boxes and balls as one shape. */
const joined = (...parts: THREE.BufferGeometry[]) => { const one = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)))!; parts.forEach((p) => p.dispose()); return one; };
const bar = (w: number, h: number, d: number, x: number, y: number, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const ball = (r: number, x: number, y: number) => new THREE.IcosahedronGeometry(r, 2).translate(x, y, 0);

/** Round, from its foot up. */
const round = (low: number, high: number, tall: number, x: number, z: number, y = 0, sides = 12) => new THREE.CylinderGeometry(high, low, tall, sides).translate(x, y + tall / 2, z);
/** A roof ridge along the depth. */
const ridge = (wide: number, tall: number, deep: number, x: number, y = 0) => new THREE.CylinderGeometry(1, 1, 1, 3).rotateX(Math.PI / 2).rotateZ(Math.PI).scale(wide / 1.732, tall / 1.5, deep).translate(x, y + tall / 3, 0);
/** One unit wide and deep, foot at zero, and no higher than one. */
const ROOF_SHAPES: Record<Roof, () => THREE.BufferGeometry> = {
  pillars: () => joined(bar(0.84, 0.08, 0.7, 0, 0.04), ...[-0.33, -0.11, 0.11, 0.33].flatMap((x) => [round(0.045, 0.045, 0.42, x, 0.27, 0.08), round(0.045, 0.045, 0.42, x, -0.27, 0.08)]), bar(0.84, 0.08, 0.7, 0, 0.54), ridge(0.84, 0.26, 0.7, 0, 0.58)),
  chimneys: () => joined(round(0.1, 0.07, 1, -0.24, -0.12), round(0.1, 0.07, 0.78, 0.04, -0.12), round(0.1, 0.07, 0.56, 0.3, -0.12), bar(0.8, 0.14, 0.34, 0, 0.07, 0.2)),
  tanks: () => joined(...[[-0.22, -0.2], [0.24, -0.16], [0.02, 0.24]].flatMap(([x, z]) => [round(0.19, 0.19, 0.34, x, z), round(0.19, 0.04, 0.1, x, z, 0.34)])),
  silos: () => joined(...[-0.27, 0, 0.27].flatMap((x) => [round(0.125, 0.125, 0.62, x, 0), round(0.125, 0.02, 0.16, x, 0, 0.62)])),
  sawtooth: () => joined(...[-0.29, 0, 0.29].map((x) => { const g = ridge(0.29, 0.34, 0.8, x); const p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.2) p.setX(i, x + 0.14); g.computeVertexNormals(); return g; })),
  sign: () => joined(bar(0.05, 0.36, 0.05, -0.26, 0.18), bar(0.05, 0.36, 0.05, 0.26, 0.18), bar(0.84, 0.36, 0.08, 0, 0.52)),
  mast: () => joined(round(0.05, 0.02, 1, 0, 0), bar(0.44, 0.03, 0.03, 0, 0.62), bar(0.28, 0.03, 0.03, 0, 0.8), round(0.05, 0.2, 0.12, 0.24, 0.2, 0.16), round(0.03, 0.03, 0.2, 0.24, 0.2)),
  cross: () => joined(bar(0.2, 0.72, 0.14, 0, 0.42), bar(0.66, 0.2, 0.14, 0, 0.48)),
  tower: () => new THREE.LatheGeometry([[0.36, 0], [0.27, 0.25], [0.22, 0.5], [0.23, 0.7], [0.27, 0.86], [0.24, 0.86], [0.19, 0.66]].map(([x, y]) => new THREE.Vector2(x, y)), 18).toNonIndexed(),
  derrick: () => joined(...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => new THREE.BoxGeometry(0.045, 1, 0.045).translate(0, 0.5, 0).applyMatrix4(new THREE.Matrix4().makeShear(0, 0, -0.24 * x, -0.24 * z, 0, 0)).translate(0.26 * x, 0, 0.26 * z)), bar(0.4, 0.03, 0.4, 0, 0.3), bar(0.26, 0.03, 0.26, 0, 0.6), bar(0.14, 0.08, 0.14, 0, 0.98)),
  gable: () => ridge(0.96, 0.5, 0.96, 0),
  frame: () => joined(...[-0.32, 0.32].flatMap((x) => [-0.32, 0.32].map((z) => bar(0.05, 0.8, 0.05, x, 0.4, z))), ...[0.4, 0.8].flatMap((y) => [bar(0.7, 0.05, 0.05, 0, y, -0.32), bar(0.7, 0.05, 0.05, 0, y, 0.32), bar(0.05, 0.05, 0.7, -0.32, y), bar(0.05, 0.05, 0.7, 0.32, y)])),
  boxes: () => joined(bar(0.74, 0.2, 0.28, 0, 0.1, -0.18), bar(0.74, 0.2, 0.28, 0, 0.1, 0.16), bar(0.74, 0.2, 0.28, 0.06, 0.31, -0.02)),
  flag: () => joined(round(0.03, 0.03, 1, -0.22, 0), bar(0.5, 0.3, 0.03, 0.05, 0.82)),
};

/** Real roofs reach from wall to wall; the others keep their shape. */
const COVERS = new Set<Roof>(["pillars", "sawtooth", "gable"]);

type Spot = { x: number; y: number };

/** Null when this device cannot draw in 3D. `labels` are placed over their blocks after every picture. */
export function makeCity(host: HTMLElement, { motion, label, onHover, onPick }: {
  motion: boolean;
  label: (name: string, spot: Spot | null) => void;
  onHover: (id: string | null, spot: Spot) => void;
  onPick: (id: string | null) => void;
}): City | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(1.75, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const canvas = renderer.domElement;
  canvas.className = "absolute inset-0 h-full w-full cursor-grab active:cursor-grabbing";
  canvas.setAttribute("aria-hidden", "true");
  host.prepend(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 1, 900);
  camera.position.copy(HOME.eye);
  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(HOME.at);
  controls.maxPolarAngle = Math.PI / 2 - 0.08;
  controls.minDistance = 10;
  controls.maxDistance = 420;
  controls.enableDamping = motion;
  // The page scrolls with the wheel; zooming wants Ctrl or a pinch, as on a map.
  controls.enableZoom = false;

  const sky = new THREE.HemisphereLight(0xffffff, 0x8090a0, 1.7);
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(-50, 90, 40);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -75, right: 75, top: 70, bottom: -70, near: 10, far: 220 });
  scene.add(sky, sun);

  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const wall = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.05 });
  wall.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nattribute vec4 look; ${PAINT_VARS}`)
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSize = vec3(instanceMatrix[0][0], instanceMatrix[1][1], instanceMatrix[2][2]); vSpot = position * vSize; vSide = normal; vLook = look;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${PAINT_VARS}`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n${PAINT}`);
  };
  const looks = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  const walls = box.clone().setAttribute("look", looks);
  const mesh = new THREE.InstancedMesh(walls, wall, MOST);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.count = 0;
  mesh.frustumCulled = false;
  const ground = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial({ roughness: 1 }), 64);
  ground.receiveShadow = true;
  ground.count = 0;
  const ringShape = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const frame = new THREE.LineSegments(new THREE.EdgesGeometry(ringShape), new THREE.LineBasicMaterial());
  frame.visible = false;
  scene.add(mesh, ground, frame);

  /** Things standing on or around some of the buildings, one unit wide with their foot at zero. */
  const thing = (shape: THREE.BufferGeometry, material: THREE.Material) => {
    const many = new THREE.InstancedMesh(shape, material, MOST);
    many.count = 0;
    many.frustumCulled = false;
    scene.add(many);
    return many;
  };
  const crane = thing(joined(bar(0.09, 1.5, 0.09, -0.2, 0.75), bar(1.3, 0.08, 0.08, 0.15, 1.4), bar(0.03, 0.55, 0.03, 0.65, 1.1), bar(0.16, 0.14, 0.16, 0.65, 0.8), bar(0.2, 0.2, 0.16, -0.45, 1.32)), new THREE.MeshStandardMaterial({ color: "#f2b632", emissive: "#7a4d00" }));
  const sunny = thing(joined(ball(0.3, 0, 1.5)), new THREE.MeshBasicMaterial({ color: "#ffd35c" }));
  const cloud = thing(joined(ball(0.27, -0.25, 1.6), ball(0.36, 0.05, 1.68), ball(0.25, 0.36, 1.58), ...[-0.3, -0.1, 0.1, 0.3].map((x, i) => bar(0.025, 0.35, 0.025, x, 1.02 + (i % 2) * 0.12))), new THREE.MeshStandardMaterial({ color: "#8d99ab", emissive: "#2c3644" }));
  const glass = thing(box, new THREE.MeshBasicMaterial({ color: "#a9dcff", transparent: true, opacity: 0.17, depthWrite: false }));
  // Hollow, so the roof under it can still be seen.
  const rim = thing(joined(bar(1, 1, 0.05, 0, 0.5, 0.475), bar(1, 1, 0.05, 0, 0.5, -0.475), bar(0.05, 1, 1, 0.475, 0.5), bar(0.05, 1, 1, -0.475, 0.5)), new THREE.MeshBasicMaterial({ color: "#c8eaff" }));
  const roofColor = new THREE.MeshStandardMaterial({ color: "#d5dae3", emissive: "#39404c", roughness: 0.7, side: THREE.DoubleSide });
  const roofs = Object.fromEntries(Object.entries(ROOF_SHAPES).map(([key, shape]) => [key, thing(shape(), roofColor)])) as Record<Roof, THREE.InstancedMesh>;
  const things = [crane, sunny, cloud, glass, rim, ...Object.values(roofs)];
  /** Weather and cranes only from near; the roofs also from afar when there are few buildings. */
  const small = [crane, sunny, cloud];
  const FEW = 300;

  interface Standing extends Omit<Building, "color"> { color: THREE.Color }
  let before = new Map<string, Standing>();
  let current: Standing[] = [];
  let wanted: Standing[] = [];
  let blocks: Block[] = [];
  let marked: string | null = null;
  let grewAt = 0;
  let flight: { began: number; eye: THREE.Vector3; at: THREE.Vector3; toEye: THREE.Vector3; toAt: THREE.Vector3 } | null = null;
  let waiting = 0;
  let seen = true;
  let atHome = true;
  /** How far back the whole city needs, for this shape of picture. */
  const homeEye = () => {
    const wide = camera.aspect * Math.tan((camera.fov * Math.PI) / 360);
    return HOME.eye.clone().sub(HOME.at).multiplyScalar(Math.max(0.8, 0.66 / wide)).add(HOME.at);
  };
  const matrix = new THREE.Matrix4();
  const spare = new THREE.Vector3();
  const none = new THREE.Quaternion();

  function placeBuildings(t: number) {
    const k = ease(t);
    current = wanted.map((b) => {
      const old = before.get(b.id) ?? { ...b, h: 0.01 };
      const mix = (a: number, c: number) => a + (c - a) * k;
      return { ...b, x: mix(old.x, b.x), z: mix(old.z, b.z), w: mix(old.w, b.w), d: mix(old.d, b.d), h: mix(old.h, b.h), lit: b.lit === null || old.lit === null ? b.lit : mix(old.lit, b.lit), crack: mix(old.crack, b.crack), glass: b.glass && mix(old.glass ?? old.h, b.glass), color: old.color.clone().lerp(b.color, k) };
    });
    const put = (many: THREE.InstancedMesh, x: number, y: number, z: number, w: number, h: number, d: number) =>
      many.setMatrixAt(many.count++, matrix.compose(spare.set(x, y, z), none, new THREE.Vector3(w, h, d)));
    for (const many of things) many.count = 0;
    current.forEach((b, i) => {
      const top = 0.3 + Math.max(0.02, b.h);
      const size = Math.min(2.4, Math.max(0.5, Math.min(b.w, b.d) * 0.75));
      const side = Math.min(b.w, b.d) * 0.85;
      const wide = b.roof && COVERS.has(b.roof);
      const roof = b.roof && !b.dark ? Math.min(5, side * (wide ? 0.6 : 0.9)) : 0;
      if (roof) put(roofs[b.roof!], b.x, top, b.z, wide ? b.w * 0.85 : side, roof, wide ? b.d * 0.85 : side);
      if (b.crane && !b.dark) put(crane, b.x - (roof && b.w * 0.28), top, b.z - (roof && b.d * 0.3), size, size, size);
      if (b.weather && !b.dark) put(b.weather > 0 ? sunny : cloud, b.x, top + roof * 0.55, b.z, size, size, size);
      if (b.glass && !b.dark) {
        if (b.glass > b.h) put(glass, b.x, top, b.z, b.w, b.glass - b.h, b.d);
        put(rim, b.x, 0.3 + b.glass, b.z, b.w * 1.07, 0.09, b.d * 1.07);
      }
      looks.setXYZW(i, b.lit ?? -1, b.crack, b.dark ? 1 : 0, ((i * 37) % 101) / 101);
      matrix.compose(spare.set(b.x, 0.3, b.z), none, new THREE.Vector3(b.w, Math.max(0.02, b.h), b.d));
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, b.color);
    });
    mesh.count = current.length;
    looks.needsUpdate = true;
    for (const many of things) many.instanceMatrix.needsUpdate = true;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    placeFrame();
  }
  function placeFrame() {
    const b = current.find((c) => c.id === marked);
    frame.visible = !!b;
    if (b) { frame.position.set(b.x, 0.3, b.z); frame.scale.set(b.w + 0.15, Math.max(0.1, b.h) + 0.15, b.d + 0.15); }
  }
  const spotOn = (x: number, y: number, z: number): Spot | null => {
    spare.set(x, y, z).project(camera);
    return Math.abs(spare.x) > 1 || Math.abs(spare.y) > 1 || spare.z > 1 ? null : { x: ((spare.x + 1) / 2) * host.clientWidth, y: ((1 - spare.y) / 2) * host.clientHeight };
  };

  /** Draws only while something moves, so a still city costs nothing. */
  const ask = () => { if (!waiting && seen) waiting = requestAnimationFrame(paint); };
  function paint(now: number) {
    waiting = 0;
    let moving = false;
    if (grewAt) {
      const t = motion ? Math.min(1, (now - grewAt) / GROW_MS) : 1;
      placeBuildings(Math.max(0, t));
      if (t < 1) moving = true; else grewAt = 0;
    }
    if (flight) {
      const t = motion ? Math.min(1, Math.max(0, (now - flight.began) / FLY_MS)) : 1;
      camera.position.lerpVectors(flight.eye, flight.toEye, ease(t));
      controls.target.lerpVectors(flight.at, flight.toAt, ease(t));
      if (t < 1) moving = true; else flight = null;
    }
    controls.update();
    const near = camera.position.distanceTo(controls.target) < NEAR;
    for (const many of small) many.visible = near;
    for (const many of Object.values(roofs)) many.visible = near || current.length <= FEW;
    renderer.render(scene, camera);
    // The largest blocks come first; a name that would lie on another waits until there is room.
    const taken: { x: number; y: number; half: number }[] = [];
    for (const b of blocks) {
      const spot = spotOn(b.x, 0, b.z + b.d / 2);
      const half = b.name.length * 3.3 + 10;
      const free = !!spot && !taken.some((t) => Math.abs(t.y - spot.y) < 20 && Math.abs(t.x - spot.x) < t.half + half);
      if (spot && free) taken.push({ ...spot, half });
      label(b.name, free ? spot : null);
    }
    if (moving) ask();
  }
  controls.addEventListener("change", ask);
  controls.addEventListener("start", () => { flight = null; atHome = false; });

  const resize = new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = host;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // A narrow screen needs a wider look to hold the whole city.
    camera.fov = w / h < 1 ? 62 : 38;
    camera.updateProjectionMatrix();
    if (atHome) { flight = null; camera.position.copy(homeEye()); controls.target.copy(HOME.at); }
    ask();
  });
  resize.observe(host);
  const visible = new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; ask(); });
  visible.observe(host);

  const ray = new THREE.Raycaster();
  const under = (event: PointerEvent): { id: string | null; spot: Spot } => {
    const area = canvas.getBoundingClientRect();
    const spot = { x: event.clientX - area.left, y: event.clientY - area.top };
    ray.setFromCamera(new THREE.Vector2((spot.x / area.width) * 2 - 1, 1 - (spot.y / area.height) * 2), camera);
    const hit = ray.intersectObject(mesh)[0];
    return { id: hit?.instanceId === undefined ? null : (current[hit.instanceId]?.id ?? null), spot };
  };
  let pressed: Spot | null = null;
  const move = (e: PointerEvent) => { if (!e.buttons) { const { id, spot } = under(e); onHover(id, spot); } };
  const down = (e: PointerEvent) => { pressed = { x: e.clientX, y: e.clientY }; onHover(null, pressed); };
  const up = (e: PointerEvent) => { if (pressed && Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) < 5) onPick(under(e).id); pressed = null; };
  const leave = () => onHover(null, { x: 0, y: 0 });
  const wheel = (e: WheelEvent) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    flight = null;
    atHome = false;
    const away = camera.position.clone().sub(controls.target);
    away.setLength(THREE.MathUtils.clamp(away.length() * Math.exp(e.deltaY * 0.004), controls.minDistance, controls.maxDistance));
    camera.position.copy(controls.target).add(away);
    ask();
  };
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointerleave", leave);
  canvas.addEventListener("wheel", wheel, { passive: false });

  return {
    build(buildings, nextBlocks, dark) {
      before = new Map(current.map((b) => [b.id, b]));
      wanted = buildings.slice(0, MOST).map((b) => ({ ...b, color: new THREE.Color(b.color) }));
      for (const b of blocks) if (!nextBlocks.some((n) => n.name === b.name)) label(b.name, null);
      blocks = nextBlocks;
      blocks.slice(0, 64).forEach((b, i) => ground.setMatrixAt(i, matrix.compose(spare.set(b.x, 0, b.z), none, new THREE.Vector3(b.w, 0.3, b.d))));
      ground.count = Math.min(64, blocks.length);
      ground.instanceMatrix.needsUpdate = true;
      ground.material.color.set(dark ? "#2b2e33" : "#e6e9ee");
      frame.material.color.set(dark ? "#ffffff" : "#111111");
      sky.intensity = dark ? 1.2 : 1.9;
      grewAt = performance.now();
      ask();
    },
    flyTo(target) {
      const toAt = target ? new THREE.Vector3(target.x, (target.tall ?? 0) * 0.5, target.z) : HOME.at.clone();
      const toEye = target ? toAt.clone().add(new THREE.Vector3(0.25, target.tall ? 0.72 : 0.85, 1).multiplyScalar(Math.max(target.tall ? 15 : 11, target.size * 1.15))) : homeEye();
      atHome = !target;
      flight = { began: performance.now(), eye: camera.position.clone(), at: controls.target.clone(), toEye, toAt };
      ask();
    },
    mark(id) { marked = id; placeFrame(); ask(); },
    dispose() {
      cancelAnimationFrame(waiting);
      resize.disconnect();
      visible.disconnect();
      controls.dispose();
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointerleave", leave);
      canvas.removeEventListener("wheel", wheel);
      for (const part of [box, wall, ringShape, ground.material, frame.geometry, frame.material, mesh, ground, walls, ...things.flatMap((t) => [t, t.geometry, t.material as THREE.Material])]) part.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
