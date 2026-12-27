/** 駒の素材を assets/ に書き出す: GLB(白黒別マテリアル)・STL(3Dプリント等)・SVG(2D) */
import { mkdirSync, writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import { iconSvg } from '../src/art/icons.ts';
import { PIECE_NAMES, pieceMaterials, pieceModel, type Slot } from '../src/art/pieces3d.ts';
import type { PieceType } from '../src/core/position.ts';
import { MESSAGES } from '../src/ui/i18n.ts';
import { DEMOS, demoSvg } from '../src/ui/rules-view.ts';

// GLTFExporter はブラウザの FileReader を使うので、Node 用に最小限だけ補う
class NodeFileReader {
  result: ArrayBuffer | null = null;
  onloadend: (() => void) | null = null;
  readAsArrayBuffer(b: Blob) {
    b.arrayBuffer().then((a) => {
      this.result = a;
      this.onloadend?.();
    });
  }
}
(globalThis as Record<string, unknown>).FileReader ??= NodeFileReader;

for (const d of ['models', 'stl', 'icons']) mkdirSync(`assets/${d}`, { recursive: true });
let tris = 0;
for (const t of [1, 2, 3, 4, 5, 6] as PieceType[]) {
  const model = pieceModel(t);
  for (const color of [0, 1] as const) {
    const side = color ? 'black' : 'white';
    const mats = pieceMaterials(color);
    const group = new THREE.Group();
    group.name = `${side}-${PIECE_NAMES[t]}`;
    for (const slot of Object.keys(model) as Slot[]) {
      const mesh = new THREE.Mesh(model[slot], mats[slot]);
      mesh.name = slot;
      mats[slot].name = `${side}-${slot}`;
      group.add(mesh);
    }
    const glb = (await new GLTFExporter().parseAsync(group, { binary: true })) as ArrayBuffer;
    writeFileSync(`assets/models/${side}-${PIECE_NAMES[t]}.glb`, Buffer.from(glb));
    writeFileSync(`assets/icons/${side}-${PIECE_NAMES[t]}.svg`, `${iconSvg(t, color)}\n`);
    if (!color) {
      const stl = new STLExporter().parse(group, { binary: true });
      writeFileSync(`assets/stl/${PIECE_NAMES[t]}.stl`, Buffer.from(stl.buffer));
      const n = Object.values(model).reduce((a, g) => a + g.getAttribute('position')!.count / 3, 0);
      tris += n;
      console.log(PIECE_NAMES[t], n, 'triangles');
    }
  }
}
console.log('total', tris);

// ルール文書の図。ゲーム内のルール画面と同じ関数で描く
mkdirSync('docs/rules/img', { recursive: true });
const { ja } = MESSAGES;
for (const d of DEMOS)
  writeFileSync(
    `docs/rules/img/${PIECE_NAMES[d.type]}.svg`,
    `${demoSvg(d, ja.demoLabel(ja.pieces[d.type]))}\n`,
  );
