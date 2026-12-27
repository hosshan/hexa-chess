import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { pieceMaterials, pieceModel, type Slot } from '../art/pieces3d.ts';
import { COLORS } from '../art/theme.ts';
import { CELL_COUNT, cellColor, cellXY } from '../core/board.ts';
import { moveFrom, moveTo, type PieceType } from '../core/position.ts';
import { LABELS } from './board2d.ts';
import {
  type AnimatedMove,
  type BoardState,
  type BoardView,
  type CellHandler,
  reducedMotion,
} from './view.ts';

const TOP = 0; // マスの上面の高さ
/** 駒を見やすくするための拡大率 */
const PIECE_SCALE = 1.14;
const spot = (cell: number): THREE.Vector3 => {
  const [x, y] = cellXY(cell);
  return new THREE.Vector3(x, TOP, -y);
};
const prism = (r: number, h: number, rTop = r, turn = Math.PI / 6) =>
  new THREE.CylinderGeometry(rTop, r, h, 6, 1, false, turn).toNonIndexed();

type Tween = { t0: number; ms: number; run: (k: number) => void; end?: () => void };

export class Board3D implements BoardView {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 1, 120);
  private controls: OrbitControls;
  private at = new Map<number, THREE.Group>();
  private marks = new THREE.Group();
  private mats = [pieceMaterials(0), pieceMaterials(1)] as const;
  private tweens: Tween[] = [];
  private dirty = true;
  private frame = 0;
  private attract = false;
  /** 対局していない(設定画面の背景) */
  private idle = false;
  private flipped = false;
  private targets = new Set<number>();
  private ro: ResizeObserver;
  private ray = new THREE.Raycaster();
  private host: HTMLElement;
  private distance = 40;
  private polar = 0.7;
  private markGeo = {
    full: prism(0.93, 0.02),
    dot: prism(0.27, 0.05, 0.24),
    ring: new THREE.RingGeometry(0.74, 0.92, 6, 1, 0).rotateX(-Math.PI / 2),
    small: new THREE.RingGeometry(0.43, 0.51, 6, 1, 0).rotateX(-Math.PI / 2),
    thin: new THREE.RingGeometry(0.84, 0.92, 6, 1, 0).rotateX(-Math.PI / 2),
  };
  private markMat = {
    select: new THREE.MeshBasicMaterial({ color: COLORS.select }),
    danger: new THREE.MeshBasicMaterial({ color: COLORS.danger }),
    last: new THREE.MeshBasicMaterial({ color: COLORS.select }),
    cursor: new THREE.MeshBasicMaterial({ color: '#12353a' }),
  };

  constructor(host: HTMLElement, onCell: CellHandler) {
    this.host = host;
    // WebGL が使えない環境ではここで例外になり、呼び出し側が 2D に切り替える
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    const r = this.renderer;
    r.setPixelRatio(Math.min(devicePixelRatio, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.NeutralToneMapping;
    host.append(r.domElement);

    const pm = new THREE.PMREMGenerator(r);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.42;
    const sun = new THREE.DirectionalLight('#fffaf0', 1.75);
    sun.position.set(-9, 17, 5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 40 });
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.02;
    this.scene.add(sun);

    // 台座: 面取りした大きな六角形 2 段
    const base = (rTop: number, rBot: number, h: number, y: number, color: string) => {
      const m = new THREE.Mesh(
        prism(rBot, h, rTop, 0),
        new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.2, flatShading: true }),
      );
      m.position.y = y;
      m.receiveShadow = true;
      this.scene.add(m);
    };
    base(10.45, 10.75, 0.42, -0.31, COLORS.frame);
    base(10.75, 10.3, 0.35, -0.69, '#0b2f33');

    const cellGeo = new THREE.LatheGeometry(
      [
        [0.965, -0.2],
        [0.965, -0.035],
        [0.93, 0],
        [0.0001, 0],
      ].map(([x, y]) => new THREE.Vector2(x, y)),
      6,
      Math.PI / 6,
    ).toNonIndexed();
    cellGeo.computeVertexNormals();
    const cellMesh = new THREE.InstancedMesh(
      cellGeo,
      new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0.05 }),
      CELL_COUNT,
    );
    const m4 = new THREE.Matrix4();
    for (let c = 0; c < CELL_COUNT; c++) {
      cellMesh.setMatrixAt(c, m4.setPosition(spot(c)));
      cellMesh.setColorAt(c, new THREE.Color(COLORS.cells[cellColor(c)]!));
    }
    cellMesh.receiveShadow = true;
    this.scene.add(cellMesh, this.marks);
    this.addLabels();

    this.controls = new OrbitControls(this.camera, r.domElement);
    Object.assign(this.controls, {
      enablePan: false,
      minPolarAngle: 0.05,
      maxPolarAngle: 1.25,
      rotateSpeed: 0.6,
      enableDamping: false,
      autoRotateSpeed: 0.7,
    });
    this.controls.addEventListener('change', () => (this.dirty = true));

    let down: [number, number] | null = null;
    r.domElement.addEventListener('pointerdown', (e) => (down = e.isPrimary ? [e.clientX, e.clientY] : null));
    r.domElement.addEventListener('pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 8) return;
      const cell = this.pick(e);
      if (cell >= 0) onCell(cell);
    });

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
    const loop = (now: number) => {
      this.frame = requestAnimationFrame(loop);
      if (this.attract) this.controls.update();
      if (this.tweens.length) {
        this.dirty = true;
        this.tweens = this.tweens.filter((t) => {
          const k = Math.min(1, (now - t.t0) / t.ms);
          t.run(1 - (1 - k) ** 3);
          if (k === 1) t.end?.();
          return k < 1;
        });
      }
      if (!this.dirty) return;
      this.dirty = false;
      r.render(this.scene, this.camera);
    };
    this.frame = requestAnimationFrame(loop);
  }

  private addLabels() {
    for (const [text, cell, dx, dy] of LABELS) {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 64;
      const g = cv.getContext('2d')!;
      g.fillStyle = '#bfe4de';
      g.font = '700 44px "Chakra Petch", sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(text, 32, 34);
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(0.62, 0.62).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ map: tex, transparent: true }),
      );
      m.name = 'label';
      m.position.copy(spot(cell)).add(new THREE.Vector3(dx, -0.08, -dy));
      this.scene.add(m);
    }
  }

  /** 視線と盤の面が交わる点から、いちばん近いマスを求める */
  private groundCell(): number {
    const p = this.ray.ray.intersectPlane(
      new THREE.Plane(new THREE.Vector3(0, 1, 0), -TOP),
      new THREE.Vector3(),
    );
    if (!p) return -1;
    let best = -1;
    let min = 1; // 六角形の外接円半径の 2 乗
    for (let c = 0; c < CELL_COUNT; c++) {
      const d = spot(c).distanceToSquared(p);
      if (d < min) {
        min = d;
        best = c;
      }
    }
    return best;
  }

  private pick(e: PointerEvent): number {
    const b = this.renderer.domElement.getBoundingClientRect();
    const p = new THREE.Vector2(
      ((e.clientX - b.left) / b.width) * 2 - 1,
      1 - ((e.clientY - b.top) / b.height) * 2,
    );
    // 描画前にクリックされても正しい位置で判定する
    this.scene.updateMatrixWorld();
    this.camera.updateMatrixWorld();
    this.ray.setFromCamera(p, this.camera);
    const ground = this.groundCell();
    if (this.targets.has(ground)) return ground;
    // 背の高い駒の頭をタップした場合は、その駒のマスとみなす
    const hit = this.ray.intersectObjects([...this.at.values()])[0]?.object.parent;
    for (const [cell, g] of this.at) if (g === hit) return cell;
    return ground;
  }

  /** 盤全体と駒の頭がちょうど収まる距離と、上下中央に置くためのずらし量を求める */
  private fit() {
    const { clientWidth: w, clientHeight: h } = this.host;
    // 描画は host 全体に広げ、盤は余白(ヘッダーやボタンの分)を除いた範囲に収める
    const css = getComputedStyle(this.host);
    const top = Number.parseFloat(css.paddingTop) || 0;
    const ih = Math.max(1, h - top - (Number.parseFloat(css.paddingBottom) || 0));
    // 縦長の画面では真上に近づけて、盤を大きく見せる
    this.polar = THREE.MathUtils.clamp(THREE.MathUtils.mapLinear(w / ih, 0.75, 1.15, 0.42, 0.7), 0.42, 0.7);
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      pts.push(new THREE.Vector3(10.75 * Math.sin(a), -0.6, 10.75 * Math.cos(a)));
      pts.push(new THREE.Vector3(9.3 * Math.sin(a), 1.7, 9.3 * Math.cos(a)));
    }
    // 自動で回る間は、どの向きでも収まるようにする(六角形なので 60 度分を見れば足りる)
    const turns = this.idle ? [0, 10, 20, 30, 40, 50].map((a) => (a * Math.PI) / 180) : [0];
    const cam = this.camera.clone();
    cam.clearViewOffset();
    const measure = (d: number) => {
      const v = turns.flatMap((a) => {
        cam.position.setFromSphericalCoords(d, this.polar, a);
        cam.lookAt(0, 0, 0);
        cam.updateMatrixWorld();
        return pts.map((p) => p.clone().project(cam));
      });
      const xs = v.map((p) => Math.abs(p.x));
      const ys = v.map((p) => p.y);
      const [lo, hi] = [Math.min(...ys), Math.max(...ys)];
      return { ok: Math.max(...xs) < 0.97 && (hi - lo) / 2 < (0.97 * ih) / h, mid: (hi + lo) / 2 };
    };
    let lo = 10;
    let hi = 110;
    for (let i = 0; i < 18; i++) {
      const d = (lo + hi) / 2;
      if (measure(d).ok) hi = d;
      else lo = d;
    }
    this.distance = hi;
    this.camera.setViewOffset(w, h, 0, ((1 - measure(hi).mid) * h) / 2 - (top + ih / 2), w, h);
    this.controls.minDistance = hi * 0.45;
    this.controls.maxDistance = hi * 1.25;
  }

  private resetCamera() {
    this.camera.position.setFromSphericalCoords(this.distance, this.polar, this.flipped ? Math.PI : 0);
    this.controls.target.set(0, 0, 0);
    this.controls.update();
    for (const o of this.scene.children) if (o.name === 'label') o.rotation.y = this.flipped ? Math.PI : 0;
    this.dirty = true;
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.fit();
    this.resetCamera();
  }

  /** マスの中心の画面座標(自動テスト用) */
  screen(cell: number): [number, number] {
    const b = this.renderer.domElement.getBoundingClientRect();
    this.camera.updateMatrixWorld();
    const v = spot(cell).project(this.camera);
    return [b.left + ((v.x + 1) / 2) * b.width, b.top + ((1 - v.y) / 2) * b.height];
  }

  setAttract(on: boolean) {
    // 設定画面の盤は飾りなので、指でなぞっても傾けたり拡大したりしない
    this.controls.enabled = !on;
    this.attract = this.controls.autoRotate = on && !reducedMotion();
    if (this.idle === on) return;
    this.idle = on;
    this.fit();
    this.resetCamera();
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.ro.disconnect();
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  private makePiece(code: number): THREE.Group {
    const g = new THREE.Group();
    const color = (code >> 3) as 0 | 1;
    const model = pieceModel((code & 7) as PieceType);
    for (const slot of Object.keys(model) as Slot[]) {
      const m = new THREE.Mesh(model[slot], this.mats[color][slot]);
      m.castShadow = slot !== 'glow';
      m.receiveShadow = true;
      g.add(m);
    }
    // ナイトは横顔が見えるよう少し斜めに置く
    if ((code & 7) === 2) g.rotation.y = color ? Math.PI - 0.5 : -0.5;
    g.userData.code = code;
    g.scale.setScalar(PIECE_SCALE);
    this.scene.add(g);
    return g;
  }

  update(s: BoardState, anim?: AnimatedMove) {
    if (s.flipped !== this.flipped) {
      this.flipped = s.flipped;
      this.resetCamera();
    }
    // 途中のアニメーションは最終状態に飛ばす
    for (const t of this.tweens) {
      t.run(1);
      t.end?.();
    }
    this.tweens = [];
    if (anim) {
      const from = moveFrom(anim.move);
      const to = moveTo(anim.move);
      const g = this.at.get(from);
      const motion = !reducedMotion();
      if (g) {
        const dead = this.at.get(anim.captured);
        if (dead) {
          this.at.delete(anim.captured);
          const y = dead.position.y;
          if (motion)
            this.tweens.push({
              t0: performance.now() + 120,
              ms: 260,
              run: (k) => {
                const v = Math.max(0, k);
                dead.scale.setScalar(PIECE_SCALE * Math.max(0.001, 1 - v));
                dead.position.y = y - v * 0.2;
              },
              end: () => this.scene.remove(dead),
            });
          else this.scene.remove(dead);
        }
        this.at.delete(from);
        const a = spot(from);
        const b = spot(to);
        const len = a.distanceTo(b);
        if (motion) {
          this.at.set(to, g);
          const code = s.board[to]!;
          this.tweens.push({
            t0: performance.now(),
            ms: 240 + len * 18,
            run: (k) => {
              g.position.lerpVectors(a, b, k);
              g.position.y = Math.sin(Math.PI * k) * (0.5 + len * 0.08);
            },
            end: () => {
              if (g.userData.code === code) return;
              // 昇格: 着地してから新しい駒に替える
              this.scene.remove(g);
              const n = this.makePiece(code);
              n.position.copy(b);
              this.at.set(to, n);
            },
          });
          g.userData.pending = true;
        } else {
          this.at.set(to, g);
          g.position.copy(b);
        }
      }
    }
    for (let c = 0; c < CELL_COUNT; c++) {
      const code = s.board[c]!;
      const cur = this.at.get(c);
      if (cur?.userData.pending) {
        cur.userData.pending = false;
        continue;
      }
      if (cur && cur.userData.code !== code) {
        this.scene.remove(cur);
        this.at.delete(c);
      }
      if (code && !this.at.has(c)) {
        const g = this.makePiece(code);
        g.position.copy(spot(c));
        this.at.set(c, g);
      }
    }
    this.marks.clear();
    this.targets = new Set(s.targets.map((t) => t.cell));
    const put = (cell: number, geo: THREE.BufferGeometry, mat: THREE.Material, y: number) => {
      if (cell < 0) return;
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(spot(cell));
      m.position.y = y;
      this.marks.add(m);
    };
    const { full, dot, ring, small, thin } = this.markGeo;
    const mat = this.markMat;
    for (const c of s.last ?? []) put(c, thin, mat.last, 0.012);
    for (const c of s.hint ?? []) put(c, ring, mat.select, 0.016);
    for (const t of s.threats) put(t.cell, t.own ? ring : small, mat.danger, t.own ? 0.018 : 0.014);
    put(s.check, ring, mat.danger, 0.02);
    put(s.selected, full, mat.select, 0.005);
    for (const t of s.targets) put(t.cell, t.capture ? ring : dot, mat.select, t.capture ? 0.024 : 0.03);
    put(s.cursor, thin, mat.cursor, 0.03);
    this.dirty = true;
  }
}
