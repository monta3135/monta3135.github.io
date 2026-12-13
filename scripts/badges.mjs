// トップページの 88x31 ボタン（YouTube / Juice=Juice）をアニメ GIF と静止 PNG に書き出す
// 使い方: node scripts/badges.mjs [出力先ディレクトリ]
// 文字には OS のフォントを使う（Ubuntu なら fonts-dejavu-core と fonts-linuxlibertine）
import { execFileSync } from "node:child_process";
import sharp from "sharp";

const W = 88;
const H = 31;
const OUT_DIR = process.argv[2] ?? "src/assets";

// 見つからないと Pango が黙って別のフォントで描いてしまうので、先に確かめる
const requireFont = (family, style) => {
  const found = execFileSync("fc-list", [`${family}:style=${style}`], {
    encoding: "utf8",
  }).trim();
  if (!found) throw new Error(`フォント「${family} ${style}」がありません`);
  return `${family} ${style}`;
};
const SANS_BOLD = requireFont("DejaVu Sans", "Bold");
const SERIF_BOLD_ITALIC = requireFont("Linux Libertine O", "Bold Italic");

// 3x5 のドット文字（M, N, W だけ幅広）
const GLYPHS = {
  A: [".#.", "#.#", "###", "#.#", "#.#"],
  B: ["##.", "#.#", "##.", "#.#", "##."],
  C: [".##", "#..", "#..", "#..", ".##"],
  D: ["##.", "#.#", "#.#", "#.#", "##."],
  E: ["###", "#..", "##.", "#..", "###"],
  F: ["###", "#..", "##.", "#..", "#.."],
  G: [".##", "#..", "#.#", "#.#", ".##"],
  H: ["#.#", "#.#", "###", "#.#", "#.#"],
  I: ["#", "#", "#", "#", "#"],
  J: ["..#", "..#", "..#", "#.#", ".#."],
  K: ["#.#", "#.#", "##.", "#.#", "#.#"],
  L: ["#..", "#..", "#..", "#..", "###"],
  M: ["#...#", "##.##", "#.#.#", "#...#", "#...#"],
  N: ["#..#", "##.#", "#.##", "#..#", "#..#"],
  O: [".#.", "#.#", "#.#", "#.#", ".#."],
  P: ["##.", "#.#", "##.", "#..", "#.."],
  Q: [".#.", "#.#", "#.#", "##.", ".##"],
  R: ["##.", "#.#", "##.", "#.#", "#.#"],
  S: [".##", "#..", ".#.", "..#", "##."],
  T: ["###", ".#.", ".#.", ".#.", ".#."],
  U: ["#.#", "#.#", "#.#", "#.#", "###"],
  V: ["#.#", "#.#", "#.#", "#.#", ".#."],
  W: ["#...#", "#...#", "#.#.#", "##.##", "#...#"],
  X: ["#.#", "#.#", ".#.", "#.#", "#.#"],
  Y: ["#.#", "#.#", ".#.", ".#.", ".#."],
  Z: ["###", "..#", ".#.", "#..", "###"],
  0: ["###", "#.#", "#.#", "#.#", "###"],
  1: [".#.", "##.", ".#.", ".#.", "###"],
  2: ["##.", "..#", ".#.", "#..", "###"],
  3: ["##.", "..#", ".#.", "..#", "##."],
  4: ["#.#", "#.#", "###", "..#", "..#"],
  5: ["###", "#..", "##.", "..#", "##."],
  6: [".##", "#..", "###", "#.#", "###"],
  7: ["###", "..#", ".#.", ".#.", ".#."],
  8: ["###", "#.#", "###", "#.#", "###"],
  9: ["###", "#.#", "###", "..#", "##."],
  "=": ["...", "###", "...", "###", "..."],
  "-": ["...", "...", "###", "...", "..."],
  ":": [".", "#", ".", "#", "."],
  ".": [".", ".", ".", ".", "#"],
  "!": ["#", "#", "#", ".", "#"],
  "/": ["..#", "..#", ".#.", "#..", "#.."],
  " ": ["..", "..", "..", "..", ".."],
};

const measure = (str) =>
  [...str].reduce(
    (width, ch, i) => width + GLYPHS[ch][0].length + (i > 0 ? 1 : 0),
    0,
  );

// ドット文字を SVG の rect 群にする
const pixelText = (str, x, y, color) => {
  let rects = "";
  let cursor = x;
  for (const ch of str) {
    const glyph = GLYPHS[ch];
    glyph.forEach((row, dy) => {
      [...row].forEach((cell, dx) => {
        if (cell === "#")
          rects += `<rect x="${cursor + dx}" y="${y + dy}" width="1" height="1"/>`;
      });
    });
    cursor += glyph[0].length + 1;
  }
  return `<g fill="${color}">${rects}</g>`;
};

// 文字列で描いたドット絵（色は palette の 1 文字キー）を rect 群にする
const sprite = (rows, x, y, palette) => {
  let rects = "";
  rows.forEach((row, dy) => {
    [...row].forEach((key, dx) => {
      if (palette[key]) {
        rects += `<rect x="${x + dx}" y="${y + dy}" width="1" height="1" fill="${palette[key]}"/>`;
      }
    });
  });
  return rects;
};

const svg = (body, defs = "") =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" shape-rendering="crispEdges"><defs>${defs}</defs>${body}</svg>`,
  );

// 文字はヒンティングの効く Pango で描く（小さいサイズでも潰れにくい）。返る画像は字面ぴったりに切り詰められる
const fontText = async (text, font, sizePx, color, spacingPx = 0) => {
  const { data, info } = await sharp({
    text: {
      text: `<span foreground="${color}" font_desc="${font} ${sizePx}px" letter_spacing="${spacingPx * 1024}">${text}</span>`,
      rgba: true,
      dpi: 72,
    },
  })
    .png()
    .toBuffer({ resolveWithObject: true });
  return { input: data, width: info.width, height: info.height };
};

// 影を付けた文字レイヤーを作る。最後の要素が文字本体
const textLayers = async (
  text,
  font,
  sizePx,
  { color, left, top, spacing, shadow },
) => {
  const layers = [];
  if (shadow) {
    const shade = await fontText(text, font, sizePx, shadow.color, spacing);
    layers.push({
      input: shade.input,
      left: left + shadow.dx,
      top: top + shadow.dy,
    });
  }
  const main = await fontText(text, font, sizePx, color, spacing);
  layers.push({ input: main.input, left, top });
  return layers;
};

const render = (base, layers = [], overlay = "") =>
  sharp(svg(base))
    .composite([
      ...layers,
      ...(overlay ? [{ input: svg(overlay), left: 0, top: 0 }] : []),
    ])
    .png()
    .toBuffer();

const writeBadge = async (name, frames, delay, stillIndex) => {
  await sharp(frames, { join: { animated: true } })
    .gif({ delay, loop: 0, dither: 0, effort: 10 })
    .toFile(`${OUT_DIR}/${name}.gif`);
  await sharp(frames[stillIndex])
    .png({ compressionLevel: 9, palette: true })
    .toFile(`${OUT_DIR}/${name}.png`);
};

// ---------------------------------------------------------------------------
// YouTube: 再生リスト「My Favourite」。ライブ配信のリアクションのようにハートが湧き上がる
// ---------------------------------------------------------------------------
const buildYoutube = async () => {
  const RED = "#ff0033";
  const INK = "#0f0f0f";
  const WHITE = "#ffffff";

  const icon = sprite(
    [
      "..rrrrrrrrrrr..",
      ".rrrrrrrrrrrrr.",
      "rrrrrwrrrrrrrrr",
      "rrrrrwwrrrrrrrr",
      "rrrrrwwwrrrrrrr",
      "rrrrrwwwwrrrrrr",
      "rrrrrwwwrrrrrrr",
      "rrrrrwwrrrrrrrr",
      "rrrrrwrrrrrrrrr",
      ".rrrrrrrrrrrrr.",
      "..rrrrrrrrrrr..",
    ],
    4,
    3,
    { r: RED, w: WHITE },
  );

  const my = await textLayers("MY", SANS_BOLD, 12, {
    color: WHITE,
    left: 23,
    top: 4,
  });
  const favourite = await textLayers("FAVOURITE", SANS_BOLD, 13, {
    color: WHITE,
    left: 5,
    top: 18,
  });

  const base = [
    `<rect width="${W}" height="${H}" fill="${RED}"/>`,
    `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" fill="${INK}"/>`,
    icon,
  ].join("");

  // 「FAVOURITE」の上でハートがぽんと出て、ふわっと昇りながら消える
  const pop = [".h.", "hhh", ".h."];
  const bigHeart = [
    ".hh.hh.",
    "hlhhhhh",
    "hhhhhhh",
    ".hhhhh.",
    "..hhh..",
    "...h...",
  ];
  const smallHeart = [".h.h.", "hlhhh", "hhhhh", ".hhh.", "..h.."];
  const hearts = [
    { shape: bigHeart, x: 48, fade: [RED, "#b8002a", "#5c0015"], offset: 0 },
    {
      shape: smallHeart,
      x: 63,
      fade: ["#ff7a9c", "#b35670", "#5a2b38"],
      offset: 6,
    },
    {
      shape: bigHeart,
      x: 74,
      fade: ["#ffc2d1", "#cc7f94", "#66323f"],
      offset: 12,
    },
  ];
  const frameCount = 18;
  const lifetime = 12;
  const heartAt = ({ shape, x, fade, offset }, frame) => {
    const age = (frame - offset + frameCount) % frameCount;
    if (age >= lifetime) return "";
    const sway = Math.round(Math.sin((age / lifetime) * Math.PI * 2) * 1.2);
    if (age === 0) return sprite(pop, x + 2, 12, { h: fade[0] });
    const color = age < 7 ? fade[0] : age < 10 ? fade[1] : fade[2];
    const bottom = 15 - age;
    return sprite(shape, x + sway, bottom - shape.length + 1, {
      h: color,
      l: WHITE,
    });
  };
  const frames = [];
  for (let i = 0; i < frameCount; i++) {
    const heartLayer = hearts.map((heart) => heartAt(heart, i)).join("");
    // 上に抜けたハートが枠に掛からないよう、枠は最後に描き直す
    const border = `<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" fill="none" stroke="${RED}"/>`;
    const frame = await sharp(svg(base + heartLayer + border))
      .composite([...my, ...favourite])
      .png()
      .toBuffer();
    frames.push(frame);
  }
  await writeBadge(
    "youtube-banner",
    frames,
    frames.map(() => 80),
    9,
  );
};

// ---------------------------------------------------------------------------
// Juice=Juice『華麗なるリベンジャー』: MV の濃紺×カーキの衣装、格納庫の点光源、バイオリン
// ---------------------------------------------------------------------------
const buildJuice = async () => {
  const NAVY_DEEP = "#0d1526";
  const NAVY = "#1b2944";
  const STEEL = "#34506e";
  const ICE = "#e6f6ff";
  const ICE_DIM = "#4f6d8c";
  const KHAKI = "#c7c193";
  const KHAKI_DIM = "#6f7666";
  const GOLD = "#ffd98a";
  const WHITE = "#f8fbfd";

  const revenger = await textLayers("REVENGER", SERIF_BOLD_ITALIC, 14, {
    color: WHITE,
    left: 12,
    top: 10,
    shadow: { color: NAVY_DEEP, dx: 1, dy: 1 },
  });

  const violin = sprite(
    [
      "..dd...",
      "..dd...",
      "...k...",
      "...k...",
      "...k...",
      ".wwkww.",
      "wwwkwww",
      "wwwkwww",
      ".wwkww.",
      "..wkw..",
      ".wwkww.",
      "wwyyyww",
      "wwwkwww",
      ".wwkww.",
      "...d...",
    ],
    3,
    8,
    { w: "#c46a32", d: "#7a3516", k: "#120c0a", y: KHAKI },
  );

  const textX = 14;
  const subtitle = "KAREI NARU";
  const artist = "JUICE=JUICE";
  const base = [
    `<linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${NAVY}"/><stop offset="1" stop-color="${STEEL}"/></linearGradient>`,
    `<rect width="${W}" height="${H}" fill="${NAVY_DEEP}"/>`,
    `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" fill="url(#bg)"/>`,
    pixelText(subtitle, textX, 3, KHAKI),
    `<rect x="${textX + measure(subtitle) + 3}" y="5" width="${W - 4 - (textX + measure(subtitle) + 3)}" height="1" fill="${KHAKI_DIM}"/>`,
    pixelText(artist, textX, 23, KHAKI),
    `<rect x="${textX + measure(artist) + 3}" y="25" width="${W - 4 - (textX + measure(artist) + 3)}" height="1" fill="${KHAKI_DIM}"/>`,
    violin,
  ].join("");

  // 外周 1px を電飾にして光を流す
  const perimeter = [];
  for (let x = 0; x < W; x++) perimeter.push([x, 0]);
  for (let y = 1; y < H; y++) perimeter.push([W - 1, y]);
  for (let x = W - 2; x >= 0; x--) perimeter.push([x, H - 1]);
  for (let y = H - 2; y > 0; y--) perimeter.push([0, y]);

  // 金色の光を斜めに走らせる。タイトル文字の形で切り抜くので文字の上にだけ乗る
  const textMask = await sharp({
    create: {
      width: W,
      height: H,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([revenger.at(-1)])
    .png()
    .toBuffer();
  const glint = (x) =>
    sharp(
      svg(
        `<polygon points="${x},0 ${x + 4},0 ${x - 8},${H} ${x - 12},${H}" fill="${GOLD}"/>`,
      ),
    )
      .composite([{ input: textMask, blend: "dest-in" }])
      .png()
      .toBuffer();

  const frameCount = 18;
  const sweepFrames = 10;
  const frames = [];
  for (let i = 0; i < frameCount; i++) {
    const layers = [...revenger];
    if (i < sweepFrames) {
      const x = Math.round((i * (W + 14)) / (sweepFrames - 1));
      layers.push({ input: await glint(x), left: 0, top: 0 });
    }
    const lights = perimeter
      .map(([x, y], p) => {
        const phase = (p + i) % 3;
        if (phase === 2) return "";
        return `<rect x="${x}" y="${y}" width="1" height="1" fill="${phase === 0 ? ICE : ICE_DIM}"/>`;
      })
      .join("");
    frames.push(await render(base, layers, lights));
  }
  await writeBadge(
    "juice-banner",
    frames,
    frames.map(() => 120),
    12,
  );
};

// ---------------------------------------------------------------------------
// KMC:「コンピュータを使って何かを創るサークル」。サイトのグラデーションの帯にその言葉を入れ、
// ロゴの横でサイトの「活動内容」のアイコンがスロットのように回る
// ---------------------------------------------------------------------------
const buildKmc = async () => {
  const NAVY = "#2d3d61";
  const INK = "#1d2640";
  const PAPER = "#f2f2f2";
  const MAGENTA = "#b82e6a";

  const mark = sprite(
    [
      "..............................####..................",
      ".............................#####..................",
      ".............................#####..................",
      "....................####....######..................",
      "....................####...#######..................",
      "...................#####...#######..................",
      "..................######..########..................",
      "..................######.#########..................",
      ".................#############.###..................",
      "######...####...#############..######.......########",
      "######...###....####.#######...#####.........#######",
      "######...##....####..#######...####...........######",
      "######...#....####...######....####....###...#######",
      "######........####...#####.....###....##############",
      "######.......####..............###....##############",
      "######.......###...............###....##############",
      "######...#....##...............###....##############",
      "######...##....................####....###...#######",
      "######...##....................####...........######",
      "######...###...................#####.........#######",
      "######...####..................######.......########",
    ],
    3,
    8,
    { "#": INK },
  );

  // サイトの「活動内容」と同じ 6 つ
  const activities = [
    {
      label: "GAME",
      icon: [
        "..###########..",
        ".#############.",
        "####.#####.####",
        "###...###.#.###",
        "####.#####.####",
        "###############",
        "#####.....#####",
        "####.......####",
        ".##.........##.",
      ],
    },
    {
      label: "WEB",
      icon: [
        "###############",
        "#.#.#.#########",
        "###############",
        "#.............#",
        "#.######......#",
        "#.............#",
        "#.####..#####.#",
        "#.####..#...#.#",
        "#.####..#####.#",
        "#.............#",
        "###############",
      ],
    },
    {
      label: "DTM",
      icon: [
        "#################",
        "#..###.###.###..#",
        "#..###.###.###..#",
        "#..###.###.###..#",
        "#..###.###.###..#",
        "#..###.###.###..#",
        "#...#...#...#...#",
        "#...#...#...#...#",
        "#...#...#...#...#",
        "#################",
      ],
    },
    {
      label: "CODE",
      icon: [
        "...##.....##..##...",
        "..##......##...##..",
        ".##......##.....##.",
        "##.......##......##",
        ".##.....##......##.",
        "..##....##.....##..",
        "...##..##.....##...",
      ],
    },
    {
      label: "ART",
      icon: [
        "....#######....",
        "..###########..",
        ".##.###.##.###.",
        "###############",
        "#.#############",
        "##########..###",
        "#########....##",
        "#.#######....#.",
        "##########..#..",
        ".###########...",
        "...########....",
      ],
    },
    {
      label: "3DCG",
      icon: [
        "......##......",
        "....##..##....",
        "..##......##..",
        "##....##....##",
        "#.##..#...##.#",
        "#...##..##...#",
        "#.....##.....#",
        "#.....#......#",
        "#.....#......#",
        "##....#.....##",
        "..##..#...##..",
        "....###.##....",
        "......##......",
      ],
    },
  ];

  // 右側の枠（x=57..85, y=8..29）にアイコンと名前を縦に並べた「札」を描く
  const panel = { x: 57, y: 8, w: 29, h: 22 };
  const card = (activity, dy) => {
    const iconW = activity.icon[0].length;
    const iconH = activity.icon.length;
    const blockH = iconH + 3 + 5;
    const top = panel.y + Math.floor((panel.h - blockH) / 2) + dy;
    return [
      sprite(activity.icon, panel.x + Math.floor((panel.w - iconW) / 2), top, {
        "#": NAVY,
      }),
      pixelText(
        activity.label,
        panel.x + Math.floor((panel.w - measure(activity.label)) / 2),
        top + iconH + 3,
        MAGENTA,
      ),
    ].join("");
  };
  const reel = (cards) =>
    `<g clip-path="url(#reel)">${cards.map(([activity, dy]) => card(activity, dy)).join("")}</g>`;

  const tagline = "CREATE WITH COMPUTERS";
  const base = [
    `<clipPath id="reel"><rect x="${panel.x}" y="${panel.y}" width="${panel.w}" height="${panel.h}"/></clipPath>`,
    `<linearGradient id="band" x1="0" y1="0" x2="1" y2="0.04"><stop offset="0" stop-color="#6583b4"/><stop offset="0.53" stop-color="#2d8ebd"/><stop offset="1" stop-color="#2ab4be"/></linearGradient>`,
    `<rect width="${W}" height="${H}" fill="${NAVY}"/>`,
    `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" fill="${PAPER}"/>`,
    // 帯は上の枠も兼ねる
    `<rect width="${W}" height="7" fill="url(#band)"/>`,
    pixelText(tagline, Math.floor((W - measure(tagline)) / 2), 1, "#ffffff"),
    mark,
  ].join("");

  // クリップ枠を使うので、土台と札は 1 枚の SVG で描く
  const frame = (content) =>
    sharp(svg(base + content))
      .png()
      .toBuffer();

  // 札は 0.75 秒止まり、次の札が下からせり上がる
  const pitch = panel.h;
  const frames = [];
  const delay = [];
  for (let i = 0; i < activities.length; i++) {
    const current = activities[i];
    const next = activities[(i + 1) % activities.length];
    frames.push(await frame(reel([[current, 0]])));
    delay.push(750);
    for (const shift of [4, 10, 16]) {
      frames.push(
        await frame(
          reel([
            [current, -shift],
            [next, pitch - shift],
          ]),
        ),
      );
      delay.push(50);
    }
  }
  await writeBadge("kmc-banner", frames, delay, 0);
};

await buildYoutube();
await buildJuice();
await buildKmc();
