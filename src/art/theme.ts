/** 旧 Java 版の配色(青緑の地・白い線・黄色の選択)を起点にした色。2D / 3D / CSS で共有する。 */
export const COLORS = {
  ground: '#1d6a6b',
  /** 盤の 3 色 */
  cells: ['#cfe8e2', '#93cbc4', '#5aa5a2'],
  frame: '#0f3f43',
  select: '#fff25f',
  danger: '#ff5a43',
  white: { body: '#f1f2ec', trim: '#a9bfbc', glow: '#12b5a8' },
  black: { body: '#24404a', trim: '#10222a', glow: '#ff7a4d' },
} as const;
