"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { useMotionAllowed } from "@/components/sentiment/use-motion";
import { makePoints } from "@/lib/visual/nebula";
import { IDLE_SPEED, step } from "@/lib/visual/spin";

/** The home page's crystal and its orbiting rings. Decoration only: it shows no market data. */
export default function CrystalScene() {
  const ref = useRef<HTMLDivElement>(null);
  const motion = useMotionAllowed();

  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      return; // No WebGL: the glow behind stays.
    }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const canvas = renderer.domElement;
    canvas.className = "block h-full w-full cursor-grab touch-pan-y active:cursor-grabbing";
    host.appendChild(canvas);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 50);
    camera.position.z = 8.2;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const environment = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = environment.texture;

    const object = new THREE.Group();
    scene.add(object);

    const metal = () => new THREE.MeshStandardMaterial({ metalness: 1, roughness: 0.18 });
    const coreMaterial = new THREE.MeshPhysicalMaterial({ metalness: 0.9, roughness: 0.12, clearcoat: 1, iridescence: 1, flatShading: true });
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(1.05, 0), coreMaterial);
    const shellGeometry = new THREE.IcosahedronGeometry(1.55, 1);
    const shellMaterial = new THREE.MeshPhysicalMaterial({
      metalness: 0.1,
      roughness: 0.05,
      clearcoat: 1,
      transparent: true,
      opacity: 0.22,
      flatShading: true,
      depthWrite: false,
    });
    const shell = new THREE.Mesh(shellGeometry, shellMaterial);
    const edgeMaterial = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.55 });
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(shellGeometry), edgeMaterial);
    shell.add(edges);
    object.add(core, shell);

    const rings = [
      { radius: 2.05, tilt: [1.25, 0.2], speed: 1.6 },
      { radius: 2.35, tilt: [1.75, -0.55], speed: -1.1 },
      { radius: 2.65, tilt: [1.45, 0.85], speed: 0.7 },
    ].map(({ radius, tilt, speed }) => {
      const pivot = new THREE.Group();
      pivot.rotation.set(tilt[0], tilt[1], 0);
      const material = metal();
      const ring = new THREE.Group();
      ring.add(new THREE.Mesh(new THREE.TorusGeometry(radius, 0.018, 12, 160), material));
      const bead = new THREE.Mesh(new THREE.SphereGeometry(0.09, 24, 24), material);
      bead.position.x = radius;
      ring.add(bead);
      pivot.add(ring);
      object.add(pivot);
      return { ring, material, speed };
    });

    const dustGeometry = new THREE.BufferGeometry().setFromPoints(
      makePoints(320, 5).map((p) => new THREE.Vector3(p.x, p.y, p.z).multiplyScalar(3.4))
    );
    const dustMaterial = new THREE.PointsMaterial({ size: 0.028, transparent: true, opacity: 0.8 });
    const dust = new THREE.Points(dustGeometry, dustMaterial);
    scene.add(dust);

    const lights = [new THREE.PointLight(0xffffff, 30), new THREE.PointLight(0xffffff, 20)];
    lights[0].position.set(3, 2.5, 3);
    lights[1].position.set(-3.5, -2, 2);
    scene.add(...lights);

    // The colours are theme variables, so read them again when the theme class changes.
    function paint() {
      const style = getComputedStyle(host!);
      const colour = (name: string) => new THREE.Color(style.getPropertyValue(name).trim());
      const [blue, green, violet] = ["--chart-1", "--chart-2", "--chart-5"].map(colour);
      coreMaterial.color.copy(violet);
      shellMaterial.color.copy(blue);
      edgeMaterial.color.copy(blue);
      dustMaterial.color.copy(violet);
      [blue, violet, green].forEach((c, i) => rings[i].material.color.copy(c));
      lights[0].color.copy(blue);
      lights[1].color.copy(green);
    }

    let spin = { angle: 0.5, speed: IDLE_SPEED };
    let tilt = 0.15;
    let drag: { x: number; y: number; time: number } | null = null;
    const cursor = { x: 0, y: 0 };
    let frame = 0;
    let last = 0;
    let onScreen = true;

    function draw() {
      object.rotation.set(tilt + cursor.y * 0.25, spin.angle + cursor.x * 0.35, 0);
      renderer.render(scene, camera);
    }

    function loop(now: number) {
      const dt = last ? Math.min(100, now - last) : 16;
      last = now;
      if (!drag) spin = step(spin, dt);
      core.rotation.y -= dt * 0.0004;
      core.rotation.x += dt * 0.00015;
      rings.forEach(({ ring, speed }) => (ring.rotation.z += dt * 0.0004 * speed));
      dust.rotation.y += dt * 0.00004;
      object.position.y = Math.sin(now * 0.0009) * 0.08;
      draw();
      frame = requestAnimationFrame(loop);
    }

    // Animates only while visible; with reduced motion it draws still frames.
    function run() {
      cancelAnimationFrame(frame);
      last = 0;
      if (motion && onScreen && !document.hidden) frame = requestAnimationFrame(loop);
      else draw();
    }

    function down(event: PointerEvent) {
      drag = { x: event.clientX, y: event.clientY, time: event.timeStamp };
      canvas.setPointerCapture(event.pointerId);
    }
    function moveDrag(event: PointerEvent) {
      if (!drag) return;
      const turn = (event.clientX - drag.x) * 0.008;
      const elapsed = Math.max(8, event.timeStamp - drag.time);
      spin = { angle: spin.angle + turn, speed: motion ? turn / elapsed : IDLE_SPEED };
      tilt = Math.max(-0.8, Math.min(0.8, tilt + (event.clientY - drag.y) * 0.006));
      drag = { x: event.clientX, y: event.clientY, time: event.timeStamp };
      if (!motion) draw();
    }
    function up() {
      drag = null;
    }
    function follow(event: PointerEvent) {
      if (event.pointerType !== "mouse" || drag) return;
      cursor.x = event.clientX / window.innerWidth - 0.5;
      cursor.y = event.clientY / window.innerHeight - 0.5;
    }

    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", moveDrag);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    if (motion) window.addEventListener("pointermove", follow);
    document.addEventListener("visibilitychange", run);

    const resize = new ResizeObserver(() => {
      const { clientWidth: width, clientHeight: height } = host;
      if (!width || !height) return;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      // Pull back in narrow boxes so the outer ring stays inside.
      camera.position.z = 8.8 / Math.min(1, camera.aspect);
      camera.updateProjectionMatrix();
      draw();
    });
    resize.observe(host);
    const visible = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      run();
    });
    visible.observe(host);
    const theme = new MutationObserver(() => {
      paint();
      draw();
    });
    theme.observe(document.documentElement, { attributeFilter: ["class"] });

    paint();
    run();

    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      visible.disconnect();
      theme.disconnect();
      window.removeEventListener("pointermove", follow);
      document.removeEventListener("visibilitychange", run);
      scene.traverse((node) => {
        if (node instanceof THREE.Mesh || node instanceof THREE.Points || node instanceof THREE.LineSegments) {
          node.geometry.dispose();
          (node.material as THREE.Material).dispose();
        }
      });
      environment.dispose();
      pmrem.dispose();
      renderer.dispose();
      canvas.remove();
    };
  }, [motion]);

  return <div ref={ref} aria-hidden className="h-full w-full" />;
}
