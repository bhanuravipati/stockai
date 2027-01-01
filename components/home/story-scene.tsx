"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { useMotionAllowed } from "@/components/sentiment/use-motion";
import {
  ANALYSTS, analystAt, between, candles, chance, CHALLENGER, checking, CLAIM, CLAIMS, EXAMPLE_SCORE, FACTS, lookingAt, newBlock, ORCHESTRATOR, place, reading,
  ROUND, rowY, SAY, SEATS, SHEET, smooth, sourceAt, SOURCES, speaking, TALK,
} from "@/lib/visual/facts";
import { makePoints } from "@/lib/visual/nebula";
import { makeRobot } from "./robot";

const CAST = [...ANALYSTS, "Orchestrator", "Challenger", "Checker"];
const [ORCH, CHECKER] = [5, 7];

/** What each analyst is seen doing with its tools, one after the other. */
const TOOLS = [
  ["Searching the annual report", "Opening page 84"],
  ["Searching for “order book”", "Reading the results call"],
  ["Searching the web", "Opening the exchange filing"],
  ["Reading the industry brief", "Checking interest rates"],
  ["Searching investor forums", "Reading the comments"],
];

/** How the picture is turned in each scene: sideways, then up or down. */
const TURN = [[-0.42, 0.2], [-0.16, 0.2], [0, 0.08], [0.1, 0.5], [0.16, 0.06], [-0.2, 0.06]];
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
type Spot = readonly [x: number, y: number, z: number];

const card = "absolute top-0 left-0 opacity-0 will-change-transform";
const chip = `${card} rounded-full border bg-background/85 px-2.5 py-1 text-xs font-medium whitespace-nowrap`;
const bubble = `${card} w-max max-w-44 rounded-xl border bg-background/95 px-3 py-2 text-left text-xs leading-snug shadow-lg md:max-w-56 md:text-sm`;

/** The moving picture behind the home page. `chapters` finds the text blocks; the one in the middle of the screen sets the scene. */
export default function StoryScene({ chapters }: { chapters: string }) {
  const stage = useRef<HTMLDivElement>(null);
  const motion = useMotionAllowed();

  useEffect(() => {
    const host = stage.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      return; // No WebGL: the words tell the same story.
    }
    renderer.setPixelRatio(Math.min(1.75, window.devicePixelRatio || 1));
    renderer.toneMapping = THREE.NeutralToneMapping;
    const canvas = renderer.domElement;
    canvas.className = "absolute inset-0 h-full w-full";
    host.prepend(canvas);
    const one = (name: string) => host.querySelector<HTMLElement>(`[data-card="${name}"]`)!;
    const cards = {
      names: CAST.map((_, i) => one(`name-${i}`)), sources: SOURCES.map((_, i) => one(`source-${i}`)), tools: ANALYSTS.map((_, i) => one(`tool-${i}`)),
      order: one("order"), talk: one("talk"), claim: one("claim"), page: one("page"), finding: one("finding"), total: one("total"),
    };
    const sections = [...document.querySelectorAll<HTMLElement>(chapters)];
    /** Lines in the text that light up with the picture: `data-beat="scene-number"`. */
    const beats = [...document.querySelectorAll<HTMLElement>("[data-beat]")];

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 80);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const environment = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = environment.texture;
    const world = new THREE.Group();
    scene.add(world);

    const blocks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ metalness: 0.1, roughness: 0.45, envMapIntensity: 0.45 }), FACTS);
    blocks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    blocks.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(FACTS * 3), 3);
    blocks.frustumCulled = false;
    world.add(blocks);
    const matrix = blocks.instanceMatrix.array as Float32Array;
    const tint = blocks.instanceColor.array as Float32Array;
    for (let i = 0; i < FACTS; i++) matrix[i * 16 + 15] = 1;

    const robots = CAST.map((_, i) => makeRobot(i === ORCH ? "halo" : i === CHECKER ? "lens" : null, i));
    robots.forEach((r) => world.add(r.group));
    const lineShape = new THREE.CylinderGeometry(1, 1, 1, 6);
    const lines = ANALYSTS.map(() => new THREE.Mesh(lineShape, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false })));
    lines.forEach((l) => world.add(l));

    const slab = (width: number, height: number, depth: number, x: number, y: number, z: number) => {
      const shape = new THREE.BoxGeometry(width, height, depth);
      const face = new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.6, envMapIntensity: 0.25 }));
      const edge = new THREE.LineSegments(new THREE.EdgesGeometry(shape), new THREE.LineBasicMaterial({ transparent: true }));
      face.position.set(x, y, z);
      face.add(edge);
      world.add(face);
      return { face, edge, show(amount: number) {
        face.visible = amount > 0.01;
        face.material.opacity = amount * 0.96;
        edge.material.opacity = amount * 0.7;
      } };
    };
    const floors = SOURCES.map((_, k) => { const at = sourceAt(k); return slab(1.6, 0.04, 1.05, at.x, at.y - 0.05, at.z); });
    const sheet = slab(SHEET.width, SHEET.height, 0.03, SHEET.x, SHEET.y, 0);
    const slabs = [...floors, sheet];

    const dust = new THREE.Points(
      new THREE.BufferGeometry().setFromPoints(makePoints(380, 5).map((p) => new THREE.Vector3(p.x, p.y, p.z).multiplyScalar(6))),
      new THREE.PointsMaterial({ size: 0.028, transparent: true, opacity: 0.5 })
    );
    const lights = [new THREE.PointLight(0xffffff, 48), new THREE.PointLight(0xffffff, 22)];
    lights[0].position.set(3, 3, 4);
    lights[1].position.set(-4, -2, 3);
    scene.add(dust, new THREE.AmbientLight(0xffffff, 0.8), ...lights);

    // The colours are theme variables, so read them again when the theme changes. Order: the analysts, then COLOUR.
    const palette = Array.from({ length: 10 }, () => new THREE.Color());
    function paint() {
      const style = getComputedStyle(host!);
      const dark = document.documentElement.classList.contains("dark");
      const theme = (name: string) => style.getPropertyValue(name).trim();
      ["--chart-1", "--chart-5", "--chart-3", "--chart-2", "--chart-7"].forEach((name, i) => palette[i].set(theme(name)));
      palette[5].set(dark ? "#c9ccd6" : "#4b5060");
      palette[6].set(dark ? "#4a4d5a" : "#b9becb");
      palette[7].set(theme("--chart-2"));
      palette[8].set(theme("--chart-6"));
      palette[9].set(theme("--chart-8"));
      const orchestrator = new THREE.Color(dark ? "#e8eaf2" : "#f4f5fa");
      robots.forEach((r, i) => r.wear(i < 5 ? palette[i] : i === ORCH ? orchestrator : i === CHALLENGER ? palette[9] : palette[0]));
      lines.forEach((l, i) => l.material.color.copy(palette[i]));
      slabs.forEach((s) => {
        s.face.material.color.set(dark ? "#1a1c26" : "#ffffff");
        s.edge.material.color.set(dark ? "#565b70" : "#aab0c0");
      });
      dust.material.color.copy(palette[1]);
      lights[0].color.copy(palette[0]).lerp(new THREE.Color("white"), 0.6);
      lights[1].color.copy(palette[1]).lerp(new THREE.Color("white"), 0.4);
    }

    const up = new THREE.Vector3(0, 1, 0);
    const way = new THREE.Vector3();
    const end = new THREE.Vector3();
    function join(m: (typeof lines)[number], from: THREE.Vector3, to: THREE.Vector3, strength: number) {
      way.subVectors(to, from);
      const long = way.length();
      m.visible = strength > 0.01 && long > 0.01;
      if (!m.visible) return;
      m.position.copy(from).addScaledVector(way, 0.5);
      m.scale.set(0.012, long, 0.012);
      m.quaternion.setFromUnitVectors(up, way.divideScalar(long));
      m.material.opacity = strength;
    }

    const [a, b] = [newBlock(), newBlock()];
    const spot = new THREE.Vector3();
    const cursor = { x: 0, y: 0, nowX: 0, nowY: 0 };
    let progress = 0;
    let seconds = 0;
    /** Seconds each scene has been on for: every story starts at its beginning. */
    const clocks = TURN.map(() => 0);
    let size = { width: 1, height: 1, wide: true };

    /** Which chapter is in the middle of the screen, with the part of the way to the next. */
    function wanted(): number {
      const middle = window.innerHeight / 2;
      const at = sections.map((s) => { const r = s.getBoundingClientRect(); return r.top + r.height / 2; });
      if (at[0] >= middle) return 0;
      for (let i = 1; i < at.length; i++) if (at[i] > middle) return i - 1 + (middle - at[i - 1]) / (at[i] - at[i - 1]);
      return at.length - 1;
    }

    const write = (el: HTMLElement, text: string) => { if (el.textContent !== text) el.textContent = text; };
    /** Puts a card at a place in the picture, and keeps all of it on the screen. `lift` is how far above the place it hangs. */
    function pin(el: HTMLElement, seen: number, at: Spot, lift = 0.5) {
      el.style.opacity = String(seen);
      if (seen < 0.01) return;
      spot.set(...at).applyMatrix4(world.matrixWorld).project(camera);
      const [w, h] = [el.offsetWidth, el.offsetHeight];
      const least = size.wide ? size.width * 0.46 : 8;
      const x = Math.min(size.width - w - 8, Math.max(least, ((spot.x + 1) / 2) * size.width - w / 2));
      const y = Math.max(8, ((1 - spot.y) / 2) * size.height - h * lift);
      el.style.transform = `translate(${x}px, ${y}px)`;
    }

    /** Where a robot is in a scene, and its size there. Size 0: it is not in it. */
    function seat(n: number, i: number): [x: number, y: number, z: number, size: number] {
      const round = seconds * 0.2 + (i * Math.PI * 2) / 5;
      if (n === 0 && i < 5) return [Math.cos(round) * 2.7, 0.35 + Math.sin(round * 2 + i) * 0.85, Math.sin(round) * 1.9, 0.9];
      if (n === 1 && i < 5) return [(i - 2) * 1.1, -2.5, 0.9, 0.5];
      if (n === 2 && i < 5) { const p = analystAt(i); return [p.x, p.y, p.z, 1]; }
      if (n === 2 && i === ORCH) return [ORCHESTRATOR.x, ORCHESTRATOR.y, ORCHESTRATOR.z, 1.35];
      if (n === 3 && i < CHECKER) { const p = SEATS[i]; return [p.x, p.y, p.z, i === ORCH ? 1.15 : 1]; }
      if (n === 4 && i === CHECKER) return [-1.55, -0.5, 0.4, 1.7];
      if (n === 5 && i < 5) return [Math.cos(round) * 2.65, Math.sin(round) * 2.45, 0.1, 0.75];
      const home: Spot = i === ORCH ? [0, 2.6, -0.5] : i === CHALLENGER ? [3, 1.5, 0] : i === CHECKER ? [-2.8, -1.5, 0] : [(i - 2) * 1.1, -2.4, 0];
      return [...home, 0];
    }

    function draw() {
      const { scene: from, t } = between(progress);
      const near = (n: number) => (n === from ? 1 - smooth(t * 1.6) : n === from + 1 ? smooth(t * 1.6 - 0.6) : 0);
      const shown = TURN.map((_, n) => near(n));
      const grown = motion ? seconds / 1.5 : 1;
      const moved = smooth(t);

      for (let i = 0; i < FACTS; i++) {
        const late = chance(i + 77);
        const s = smooth(t * 1.5 - late * 0.5);
        place(from, i, clocks[from], a);
        if (s > 0) place(from + 1, i, clocks[from + 1], b);
        const k = i * 16;
        const swing = Math.sin(s * Math.PI);
        matrix[k] = mix(a.sx, b.sx, s); matrix[k + 5] = mix(a.sy, b.sy, s); matrix[k + 10] = mix(a.sz, b.sz, s);
        matrix[k + 12] = mix(a.x, b.x, s) + swing * (late - 0.5) * 1.1;
        matrix[k + 13] = mix(a.y, b.y, s) + swing * (chance(i + 9) - 0.5) * 1.4;
        matrix[k + 14] = mix(a.z, b.z, s) + swing * (0.3 + late * 1.2);
        if (grown < 2 && from === 0) { // The chart builds itself from left to right.
          const g = smooth(grown * 1.9 - (a.x + 2.6) / 5.2 - late * 0.2);
          matrix[k] *= g; matrix[k + 5] *= g; matrix[k + 10] *= g;
          matrix[k + 13] -= (1 - g) * 1.3;
        }
        const [a1, a2, b1, b2] = [palette[a.from], palette[a.to], palette[b.from], palette[b.to]];
        const c = i * 3;
        tint[c] = mix(mix(a1.r, a2.r, a.mix), s > 0 ? mix(b1.r, b2.r, b.mix) : 0, s);
        tint[c + 1] = mix(mix(a1.g, a2.g, a.mix), s > 0 ? mix(b1.g, b2.g, b.mix) : 0, s);
        tint[c + 2] = mix(mix(a1.b, a2.b, a.mix), s > 0 ? mix(b1.b, b2.b, b.mix) : 0, s);
      }
      blocks.instanceMatrix.needsUpdate = true;
      blocks.instanceColor!.needsUpdate = true;

      cursor.nowX += (cursor.x - cursor.nowX) * 0.06;
      cursor.nowY += (cursor.y - cursor.nowY) * 0.06;
      world.rotation.y = mix(TURN[from][0], TURN[from + 1][0], moved) + Math.sin(seconds * 0.25) * 0.08 + cursor.nowX * 0.25;
      world.rotation.x = mix(TURN[from][1], TURN[from + 1][1], moved) + cursor.nowY * 0.15;
      dust.rotation.y = seconds * 0.02 + progress * 0.25;
      world.updateMatrixWorld();

      const round = clocks[2] % ROUND.all;
      const working = round > ROUND.tasks && round < ROUND.work;
      const line = TALK[speaking(clocks[3])];
      robots.forEach((robot, i) => {
        const [p, q] = [seat(from, i), seat(from + 1, i)];
        robot.group.position.set(mix(p[0], q[0], moved), mix(p[1], q[1], moved), mix(p[2], q[2], moved));
        // It looks at the reader, less the turn of the picture, and a little towards what is going on.
        let turn = -world.rotation.y;
        let busy = 0;
        if (shown[0] > 0.5) turn += Math.sin(seconds * 0.4 + i) * 0.4;
        if (shown[2] > 0.5) busy = i === ORCH ? (round < ROUND.tasks || round > ROUND.work ? 0.7 : 0) : working ? 0.8 : 0;
        if (shown[3] > 0.5) {
          busy = line.who === i ? 1 : 0;
          const to = SEATS[line.who];
          if (i < CHECKER && line.who !== i) turn += Math.max(-0.9, Math.min(0.9, (to.x - SEATS[i].x) * 0.4));
        }
        if (shown[4] > 0.5 && i === CHECKER) {
          const into = clocks[4] % CLAIM.all;
          busy = into > CLAIM.read && into < CLAIM.done ? 0.6 : 0;
          turn += 0.75;
        }
        robot.pose(seconds, mix(p[3], q[3], moved) * (from === 0 ? smooth(grown - 0.4 - i * 0.08) : 1), busy, turn);
      });
      lines.forEach((l, i) => {
        const at = robots[i].group.position;
        if (shown[2] > 0) {
          spot.copy(at).setY(at.y + 0.4);
          join(l, spot, end.set(ORCHESTRATOR.x, ORCHESTRATOR.y - 0.5, 0), shown[2] * 0.45);
          return;
        }
        const candle = candles[reading(i, clocks[0])];
        const into = (clocks[0] / 2.6 + i * 0.2) % 1;
        const show = motion ? smooth(into * 5) * smooth((1 - into) * 5) : 1;
        join(l, at, end.set(candle.x, (candle.low + candle.high) / 2, 0), shown[0] * show * 0.75 * smooth(grown - 0.7));
      });
      const look = lookingAt(clocks[1]);
      floors.forEach((f, k) => {
        f.show(shown[1]);
        f.face.position.z = 0;
        f.edge.material.color.copy(k === look ? palette[0] : palette[6]);
      });
      sheet.show(shown[4]);

      // The words in the picture.
      cards.names.forEach((el, i) => {
        const at = robots[i].group.position;
        const scale = robots[i].group.scale.x;
        const seen = i < 5 ? Math.max(shown[0] * smooth(grown - 0.9), shown[2], shown[3]) : i === CHECKER ? shown[4] : Math.max(i === ORCH ? shown[2] : 0, shown[3]);
        pin(el, seen, [at.x, at.y - 0.5 * scale, at.z], 0);
      });
      cards.sources.forEach((el, k) => {
        const at = sourceAt(k);
        const on = k === look;
        write(el.lastElementChild as HTMLElement, on ? SOURCES[k].says : "");
        el.style.zIndex = on ? "1" : "";
        pin(el, shown[1] * smooth(clocks[1] * 1.2 - k * 0.2) * (on ? 1 : 0.75), [at.x, at.y - 0.12, at.z + 0.5], 0);
      });
      const taskNow = Math.floor(clocks[2] / 1.6) % 5;
      cards.tools.forEach((el, i) => {
        const at = analystAt(i);
        const second = round > (ROUND.tasks + ROUND.work) / 2;
        write(el, TOOLS[i][second ? 1 : 0]);
        const seen = working ? smooth((round - ROUND.tasks) * 3 - i * 0.3) * smooth((ROUND.work - round) * 3) : 0;
        // Side by side on a wide screen; one at a time on a phone.
        pin(el, shown[2] * seen * (size.wide || i === taskNow ? 1 : 0), [at.x, at.y - 0.86, at.z], 0);
      });
      write(cards.order, round < ROUND.tasks ? "Here are your questions." : working ? "Waiting for the findings…" : "Now let us test them.");
      pin(cards.order, shown[2], [size.wide ? 1.75 : 0, ORCHESTRATOR.y + (size.wide ? 0.25 : 1), 0], 0.5);

      const spoke = clocks[3] % SAY;
      const colourOf = (who: number) => `#${(who === ORCH ? palette[5] : who === CHALLENGER ? palette[9] : palette[who]).getHexString()}`;
      const before = speaking(clocks[3]) - 1;
      [before < 0 ? null : TALK[before], line].forEach((said, i) => {
        const el = cards.talk.children[i] as HTMLElement;
        el.style.visibility = said ? "" : "hidden";
        if (!said) return;
        write(el.firstElementChild as HTMLElement, CAST[said.who]);
        write(el.lastElementChild as HTMLElement, said.says);
        (el.firstElementChild as HTMLElement).style.color = colourOf(said.who);
        // Like a chat: the challenger on the right, the others on the left.
        el.style.marginLeft = said.who === CHALLENGER ? "auto" : "";
        el.style.opacity = String(i ? smooth(spoke * 5) : 0.55);
        el.style.transform = i ? `translateY(${(1 - smooth(spoke * 4)) * 10}px)` : "";
      });
      pin(cards.talk, shown[3], [0, 1.6, 0], 1);

      const claim = CLAIMS[checking(clocks[4])];
      const into = clocks[4] % CLAIM.all;
      const open = smooth(into * 4) * smooth((CLAIM.all - into) * 4);
      const found = into > CLAIM.done;
      const gone = found && claim.row === null;
      write(cards.claim.firstElementChild as HTMLElement, found ? (gone ? "Removed" : "Kept") : "Is this true?");
      write(cards.claim.lastElementChild as HTMLElement, claim.says);
      cards.claim.dataset.state = found ? (gone ? "gone" : "kept") : "open";
      pin(cards.claim, shown[4] * open * (gone ? 1 - 0.45 * smooth((into - CLAIM.done - 1) * 2) : 1), [-1.55, 0.85 - (gone ? smooth((into - CLAIM.done - 1) * 1.2) * 0.25 : 0), 0.4], 1);
      write(cards.page, `Annual report, page ${claim.page}`);
      pin(cards.page, shown[4] * open, [SHEET.x, SHEET.y + SHEET.height / 2 + 0.2, 0], 0.5);
      write(cards.finding, claim.finds);
      cards.finding.dataset.state = gone ? "gone" : "kept";
      pin(cards.finding, shown[4] * open * smooth((into - CLAIM.done) * 4), [SHEET.x, claim.row === null ? SHEET.y : rowY(claim.row) - 0.14, 0.2], claim.row === null ? 0.5 : 0);

      write(cards.total.firstElementChild as HTMLElement, String(Math.round(EXAMPLE_SCORE * (motion ? smooth(clocks[5] / 2.2) : 1))));
      pin(cards.total, shown[5], [0, 0, 0]);

      const active = shown.indexOf(Math.max(...shown));
      const beat = active === 1 ? look : active === 2 ? (round < ROUND.tasks ? 0 : working ? 1 : 2) : -1;
      for (const el of beats) el.toggleAttribute("data-on", el.dataset.beat === `${active}-${beat}`);
      renderer.render(scene, camera);
    }

    let frame = 0;
    let last = 0;
    let onScreen = true;
    function loop(now: number) {
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016;
      last = now;
      seconds += dt;
      progress += (wanted() - progress) * (1 - Math.exp(-dt * 7));
      const { scene: from, t } = between(progress);
      clocks.forEach((_, n) => {
        const on = n === from ? t < 1 : n === from + 1 && t > 0.35;
        clocks[n] = on ? clocks[n] + dt : 0;
      });
      draw();
      frame = requestAnimationFrame(loop);
    }
    /** With reduced motion each scene is a still picture, at a moment that explains it. */
    function still() {
      if (motion) return;
      const next = Math.round(wanted());
      if (next === progress && seconds) return;
      progress = next;
      seconds = 1.3;
      [1.3, 1.6, 4.5, SAY + 1.4, CLAIM.done + 1, 5].forEach((at, n) => (clocks[n] = at));
      draw();
    }
    function run() {
      cancelAnimationFrame(frame);
      last = 0;
      if (motion && onScreen && !document.hidden) frame = requestAnimationFrame(loop);
    }
    function follow(event: PointerEvent) {
      if (event.pointerType !== "mouse") return;
      cursor.x = event.clientX / window.innerWidth - 0.5;
      cursor.y = event.clientY / window.innerHeight - 0.5;
    }

    if (motion) window.addEventListener("pointermove", follow);
    else window.addEventListener("scroll", still, { passive: true });
    document.addEventListener("visibilitychange", run);
    const resize = new ResizeObserver(() => {
      const { clientWidth: width, clientHeight: height } = host;
      if (!width || !height) return;
      const wide = width >= 1024;
      size = { width, height, wide };
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      // Beside the words on a wide screen, above them on a narrow one.
      camera.position.z = wide ? Math.max(10, 18.6 / camera.aspect) : Math.max(15, 9.9 / camera.aspect);
      camera.setViewOffset(width, height, wide ? -width * 0.225 : 0, wide ? 0 : height * 0.27, width, height);
      camera.updateProjectionMatrix();
      draw();
    });
    const visible = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      run();
    });
    const theme = new MutationObserver(() => {
      paint();
      draw();
    });

    paint();
    if (!motion) still();
    resize.observe(host);
    visible.observe(host);
    theme.observe(document.documentElement, { attributeFilter: ["class"] });
    run();

    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      visible.disconnect();
      theme.disconnect();
      window.removeEventListener("pointermove", follow);
      window.removeEventListener("scroll", still);
      document.removeEventListener("visibilitychange", run);
      scene.traverse((node) => {
        if (node instanceof THREE.Mesh || node instanceof THREE.Points || node instanceof THREE.LineSegments) {
          node.geometry.dispose();
          (node.material as THREE.Material).dispose();
        }
      });
      blocks.dispose();
      environment.dispose();
      pmrem.dispose();
      renderer.dispose();
      canvas.remove();
    };
  }, [motion, chapters]);

  return (
    <div ref={stage} aria-hidden className="absolute inset-0 overflow-hidden">
      {CAST.map((name, i) => (
        <span key={name} data-card={`name-${i}`} className={chip}>
          {name}
        </span>
      ))}
      {SOURCES.map(({ name }, i) => (
        <div key={name} data-card={`source-${i}`} className={`${card} rounded-lg bg-background/85 px-2 py-1 text-center text-xs`}>
          <p className="font-medium whitespace-nowrap">{name}</p>
          <p className="max-w-28 text-muted-foreground empty:hidden md:max-w-none" />
        </div>
      ))}
      {ANALYSTS.map((name, i) => (
        <span key={name} data-card={`tool-${i}`} className={`${card} rounded-md border bg-muted w-28 px-2 py-1 text-center font-mono text-[11px] leading-tight`} />
      ))}
      <p data-card="order" className={bubble} />
      <div data-card="talk" className={`${card} flex w-72 flex-col gap-2 md:w-96`}>
        {["before", "now"].map((when) => (
          <div key={when} className={`w-fit max-w-[85%] rounded-xl border bg-background/95 px-3 py-2 text-left leading-snug ${when === "before" ? "hidden md:block" : ""}`}>
            <p className="text-xs font-medium" />
            <p className="text-xs md:text-sm" />
          </div>
        ))}
      </div>
      <div data-card="claim" className={`group ${bubble} max-md:max-w-28`}>
        <p className="mb-0.5 text-xs font-medium text-muted-foreground group-data-[state=gone]:text-loss group-data-[state=kept]:text-gain-text" />
        <p className="font-medium group-data-[state=gone]:line-through" />
      </div>
      <span data-card="page" className={chip} />
      <span
        data-card="finding"
        className={`${card} rounded-md border bg-background px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shadow-lg data-[state=gone]:border-loss data-[state=kept]:border-gain`}
      />
      <div data-card="total" className={`${card} text-center`}>
        <p className="text-6xl font-semibold tracking-tight tabular-nums md:text-8xl">{EXAMPLE_SCORE}</p>
        <p className="mt-1 text-xs text-muted-foreground md:text-sm">out of 100, as an example</p>
      </div>
    </div>
  );
}
