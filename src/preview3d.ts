import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { frameSizes, hasFrame } from './frame';
import { pieces, rect, subtract, type Rings } from './geometry';
import { backPanel, buildDepth, glowMap, glowPoints, isRoute, lightSpace, lightsOf, PARTS, route, vellumFirst } from './lights';
import { glueRings, layerRings, shapeKey, sheet, type Project } from './model';
import { loadPicture, sheetArt } from './print';

export class Preview {
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(32, 1, 10, 5000);
  private renderer: THREE.WebGLRenderer;
  private controls: OrbitControls;
  private group = new THREE.Group();
  private size = '';

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    host.append(this.renderer.domElement);
    this.scene.add(this.group);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.addEventListener('change', () => this.render());
    new ResizeObserver(() => this.fit()).observe(host);
  }
  private fit() {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.render();
  }
  render() { this.renderer.render(this.scene, this.camera); }

  private img: { src: string; el: HTMLImageElement | null } = { src: '', el: null };
  private arts = new Map<string, { key: string; tex: THREE.Texture }>();
  private last: [Project, boolean, number] | null = null;
  /** The picture as printed on one sheet. Drawn again only when something changes; nothing until the picture has loaded. */
  private texture(p: Project, i: number): THREE.Texture | undefined {
    const src = p.picture!.src, l = p.layers[i], { w, h } = sheet(p);
    if (this.img.src !== src) {
      const mine = (this.img = { src, el: null as HTMLImageElement | null });
      void loadPicture(p.picture!).then(el => { mine.el = el; if (this.img === mine && this.last) this.update(...this.last); }).catch(() => { /* a broken picture stays white */ });
    }
    if (!this.img.el) return undefined;
    const { src: _, ...at } = p.picture!, next = p.layers[i + 1], key = [src.length, src.slice(-40), JSON.stringify(at), w, h, next?.photo, next && shapeKey(p, next, false)].join('|'), old = this.arts.get(l.id);
    if (old?.key === key) return old.tex;
    old?.tex.dispose();
    const tex = new THREE.CanvasTexture(sheetArt(p, this.img.el, i, Math.min(8, 1400 / Math.max(w, h))));
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.repeat.set(1 / w, 1 / h);
    this.arts.set(l.id, { key, tex });
    return tex;
  }

  private paper(r: Rings, color: string, z: number, thick: number, h: number, glow: number, art?: THREE.Texture) {
    const path = (ring: Rings[0], P: typeof THREE.Shape | typeof THREE.Path) => { const s = new P(); ring.forEach(([x, y], i) => (i ? s.lineTo(x, h - y) : s.moveTo(x, h - y))); return s; };
    const shapes = pieces(r).map(p => { const s = path(p.outer, THREE.Shape) as THREE.Shape; s.holes.push(...p.holes.map(q => path(q, THREE.Path))); return s; });
    const m = new THREE.Mesh(new THREE.ExtrudeGeometry(shapes, { depth: thick, bevelEnabled: false }), art ? [new THREE.MeshStandardMaterial({ map: art, roughness: 0.95 }), new THREE.MeshStandardMaterial({ color, roughness: 0.95 })] : new THREE.MeshStandardMaterial({ color, roughness: 0.95, emissive: color, emissiveIntensity: glow }));
    m.position.z = z; m.castShadow = m.receiveShadow = true;
    this.group.add(m);
  }

  /** Lights and parts behind the paper, and the glow they make on the sheet in front of them. */
  private hardware(p: Project, w: number, h: number, lit: boolean, base: number) {
    const add = (g: THREE.BufferGeometry, color: string, x: number, y: number, z: number, glow = 0) => { const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 0.8, emissive: color, emissiveIntensity: glow })); m.position.set(x, y, z); this.group.add(m); return m; };
    this.paper(backPanel(p), '#cfc8bb', -p.paper, p.paper, h, 0);
    for (const x of p.lights!.parts) {
      const spec = PARTS[x.kind], on = spec.light && lit ? 1 : 0, c = spec.light ? x.color ?? '#ffd9a0' : '#5b6468';
      if (x.kind === 'strip') { const r = route(p, x.kind); r.slice(1).forEach((q, i) => { const [ax, ay] = r[i], up = ax === q[0]; add(new THREE.BoxGeometry(up ? spec.d : Math.abs(q[0] - ax), up ? Math.abs(q[1] - ay) : spec.d, spec.w), c, (ax + q[0]) / 2, h - (ay + q[1]) / 2, 1 + spec.w / 2, on); }); }
      else if (isRoute(x.kind)) for (const [a, b] of glowPoints(p, x, 80)) add(new THREE.SphereGeometry(1.6, 8, 6), c, a, h - b, 3, on);
      else { const g = x.kind === 'puck' || x.kind === 'tealight' ? new THREE.CylinderGeometry(x.w / 2, x.w / 2, x.d, 40).rotateX(Math.PI / 2) : new THREE.BoxGeometry(x.w, x.h, x.d); add(g, c, x.x, h - x.y, x.place === 'back' ? -p.paper - x.d / 2 : x.d / 2, on); }
    }
    const first = vellumFirst(p);
    if (!first && !p.lights!.diffuser && !lit) return;
    const n = 96, m = Math.max(8, Math.round((n * h) / w)), map = glowMap(p, n, m), px = new Uint8Array(n * m * 4), tint = new THREE.Color(first ? p.layers[0].color : '#ffffff').convertLinearToSRGB(), t = [tint.r, tint.g, tint.b];
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = ((m - 1 - j) * n + i) * 4, b = (j * n + i) * 3; for (let k = 0; k < 3; k++) px[a + k] = 255 * t[k] * (lit ? 0.5 + 0.5 * Math.sqrt(map[b + k]) : 0.92); px[a + 3] = 255; }
    const tex = new THREE.DataTexture(px, n, m); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
    const s = new THREE.Mesh(new THREE.PlaneGeometry(w, h), lit ? new THREE.MeshBasicMaterial({ map: tex }) : new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }));
    s.position.set(w / 2, h / 2, first ? base + p.paper + 0.05 : base - 0.3);
    this.group.add(s);
  }

  /** spread 0 = as built, 1 = pulled apart. */
  update(p: Project, lit: boolean, spread: number) {
    this.last = [p, lit, spread];
    for (const [id, a] of this.arts) if (!p.picture || !p.layers.some(l => l.id === id && l.photo)) { a.tex.dispose(); this.arts.delete(id); }
    const kept = new Set([...this.arts.values()].map(a => a.tex));
    this.group.traverse(o => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); for (const m of [o.material].flat() as THREE.MeshBasicMaterial[]) { if (!kept.has(m.map!)) m.map?.dispose(); m.dispose(); } } if (o instanceof THREE.DirectionalLight) o.shadow.map?.dispose(); });
    this.group.clear();
    const { w, h } = sheet(p), big = Math.max(w, h), step = p.paper + p.spacer + spread * big * 0.22;
    const room = lightSpace(p), base = room + (spread > 0.02 && room ? spread * big * 0.3 : 0), bulbs = lightsOf(p), glows = lit && bulbs.length > 0;
    if (p.lights) this.hardware(p, w, h, lit, base);
    p.layers.forEach((l, i) => {
      const z = base + i * step;
      this.paper(layerRings(p, l), l.color, z, p.paper, h, lit && i === 0 && !p.lights ? 1 : 0, l.photo && p.picture ? this.texture(p, i) : undefined);
      l.items.filter(x => x.kind === 'glue').forEach((x, k) => { const r = glueRings(p, x); if (r.length) this.paper(r, x.color, z + p.paper * (k + 1) + 0.05 * (k + 1), p.paper, h, 0); });
    });
    const end = base + (p.layers.length - 1) * step, own = hasFrame(p), depth = own ? buildDepth(p) + 1 : Math.max(p.depth, buildDepth(p));
    if (spread < 0.02) {
      const wood = new THREE.MeshStandardMaterial({ color: own ? p.frame! : '#2b211b', roughness: own ? 0.95 : 0.7 }), t = own ? 0.6 : 7, g = p.gap / 2, W = w + 2 * g, H = h + 2 * g, F = frameSizes(p).face;
      for (const [x, y, bw, bh] of [[w / 2, -g - t / 2, W + 2 * t, t], [w / 2, h + g + t / 2, W + 2 * t, t], [-g - t / 2, h / 2, t, H], [w + g + t / 2, h / 2, t, H]]) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, depth + 2), wood.clone());
        m.position.set(x, y, depth / 2); m.castShadow = m.receiveShadow = true;
        this.group.add(m);
      }
      // The folded frame has a front face over the paper border.
      if (own) this.paper(subtract(rect(-g - t, -g - t, W + 2 * t, H + 2 * t), rect(F - g, F - g, W - 2 * F, H - 2 * F)), p.frame!, depth, 0.4, h, 0);
    }
    this.scene.background = new THREE.Color(lit ? '#17181d' : '#d9dcd8');
    this.group.add(new THREE.HemisphereLight('#ffffff', '#b8b0a8', lit ? 0.5 : 1.5));
    const sun = new THREE.DirectionalLight('#fff6e8', lit ? 0.35 : 2.4);
    sun.position.set(w / 2 - big * 0.6, h / 2 + big * 0.9, end + big * 1.5);
    sun.target.position.set(w / 2, h / 2, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -big, right: big, top: big, bottom: -big, near: 1, far: big * 5 });
    sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.15; sun.shadow.radius = 4;
    this.group.add(sun, sun.target);
    if (glows) {
      // A soft wash instead of bright spots: the light has already been spread before it reaches the artwork.
      const q = new THREE.PointLight(bulbs[0].color, big * big * 0.7, 0, 2);
      q.position.set(w / 2, h / 2, end + big);
      this.group.add(q);
    }
    else if (lit && !p.lights) p.layers.slice(1).forEach((_, i) => {
      // Light leaking forward through the gaps between sheets, weaker towards the front.
      const q = new THREE.PointLight(bulbs[0]?.color ?? '#ffdca8', (big * big * 0.11) / (i + 1), big * 1.4, 2);
      q.position.set(w / 2, h * 0.55, base + i * step + big * 0.22);
      this.group.add(q);
    });
    const key = `${w}|${h}|${spread > 0.02}|${room}`;
    if (key !== this.size) {
      this.size = key;
      this.controls.target.set(w / 2, h / 2, end / 2);
      const d = big * (spread > 0.02 ? 3 : 2.15);
      this.camera.position.set(w / 2 + d * (spread > 0.02 ? 0.75 : 0.28), h / 2 + d * 0.16, end / 2 + d * (spread > 0.02 ? 0.75 : 1));
      this.controls.update();
    }
    this.fit();
  }
}
