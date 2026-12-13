// OGP 画像（1200x630）を Satori で組み、Resvg で PNG にする
import fs from "node:fs/promises";
import path from "node:path";
import { Resvg } from "@resvg/resvg-js";
import { loadDefaultJapaneseParser } from "budoux";
import type { ReactNode } from "react";
import satori from "satori";
import sharp from "sharp";

type Style = Record<string, string | number>;
type Child = OgNode | string;
export interface OgNode {
  type: string;
  props: {
    style?: Style;
    children?: Child | Child[];
    src?: string;
    width?: number;
    height?: number;
  };
}

export interface OgHeading {
  depth: number;
  text: string;
}

const WIDTH = 1200;
const HEIGHT = 630;

const INK = "#1c1917";
const MUTED = "#78716c";
const PAPER = "#ffffff";
const TAG_BG = "#e7e5e4";
const TAG_TEXT = "#44403c";

// カテゴリごとの差し色（Tech はサイトのアクセント、KMC は KMC サイトの見出しの色、Diary はサイトのホバー色）
const ACCENTS: Record<string, string> = {
  Tech: "#305ca9",
  KMC: "#b82e6a",
  Diary: "#780099",
};
const DEFAULT_ACCENT = "#305ca9";
const accentFor = (categories: string[]) =>
  ACCENTS[categories.find((category) => category in ACCENTS) ?? ""] ??
  DEFAULT_ACCENT;

const parser = loadDefaultJapaneseParser();

const fontDir = path.resolve(process.cwd(), "src/assets/fonts");
const readFont = (file: string) => fs.readFile(path.join(fontDir, file));
const fonts = [
  {
    name: "Noto Sans JP",
    data: await readFont("NotoSansJP-Bold.ttf"),
    weight: 700 as const,
  },
  {
    name: "IBM Plex Mono",
    data: await readFont(
      "ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff",
    ),
    weight: 400 as const,
  },
  {
    name: "IBM Plex Mono",
    data: await readFont(
      "ibm-plex-mono/files/ibm-plex-mono-latin-600-normal.woff",
    ),
    weight: 600 as const,
  },
].map((font) => ({ ...font, style: "normal" as const }));

const h = (type: string, style: Style, children?: Child | Child[]): OgNode => ({
  type,
  props: children === undefined ? { style } : { style, children },
});
const img = (
  src: string,
  width: number,
  height: number,
  style: Style = {},
): OgNode => ({
  type: "img",
  props: { src, width, height, style: { width, height, ...style } },
});

const MONO = "'IBM Plex Mono', 'Noto Sans JP'";
const SANS = "'Noto Sans JP'";

// ---------------------------------------------------------------------------
// 1 ビットのディザ模様（Bayer 8x8）。セル 1 つを cell px 四方の点として描く
// ---------------------------------------------------------------------------
const BAYER = [
  [0, 32, 8, 40, 2, 34, 10, 42],
  [48, 16, 56, 24, 50, 18, 58, 26],
  [12, 44, 4, 36, 14, 46, 6, 38],
  [60, 28, 52, 20, 62, 30, 54, 22],
  [3, 35, 11, 43, 1, 33, 9, 41],
  [51, 19, 59, 27, 49, 17, 57, 25],
  [15, 47, 7, 39, 13, 45, 5, 37],
  [63, 31, 55, 23, 61, 29, 53, 21],
];

const hexToRgb = (hex: string): [number, number, number] => [
  Number.parseInt(hex.slice(1, 3), 16),
  Number.parseInt(hex.slice(3, 5), 16),
  Number.parseInt(hex.slice(5, 7), 16),
];

// darkness(x, y) が 0〜1 の濃さを返す。範囲外は null（透明）
const ditherImage = async (
  cols: number,
  rows: number,
  cell: number,
  color: string,
  darkness: (x: number, y: number) => number | null,
) => {
  const [r, g, b] = hexToRgb(color);
  const raw = Buffer.alloc(cols * rows * 4);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const value = darkness(x, y);
      const threshold = ((BAYER[y % 8]?.[x % 8] ?? 0) + 0.5) / 64;
      if (value === null || value <= threshold) continue;
      raw.set([r, g, b, 255], (y * cols + x) * 4);
    }
  }
  const png = await sharp(raw, {
    raw: { width: cols, height: rows, channels: 4 },
  })
    .resize(cols * cell, rows * cell, { kernel: "nearest" })
    .png()
    .toBuffer();
  return `data:image/png;base64,${png.toString("base64")}`;
};

// 左上から光が当たった球
const ditherSphere = (diameter: number, cell: number, color: string) => {
  const n = Math.round(diameter / cell);
  const length = Math.hypot(-0.5, -0.62, 0.6);
  const [lx, ly, lz] = [-0.5 / length, -0.62 / length, 0.6 / length];
  return ditherImage(n, n, cell, color, (x, y) => {
    const dx = (x + 0.5 - n / 2) / (n / 2);
    const dy = (y + 0.5 - n / 2) / (n / 2);
    const d2 = dx * dx + dy * dy;
    if (d2 > 1) return null;
    const lambert = Math.max(0, dx * lx + dy * ly + Math.sqrt(1 - d2) * lz);
    return 1 - (0.08 + 0.92 * lambert);
  });
};

// 市松模様（50% の網）の 1 タイル。背景に敷き詰めて影にする
const checkerTile = (cell: number, color: string) =>
  ditherImage(2, 2, cell, color, (x, y) => ((x + y) % 2 === 0 ? 1 : 0));

// ---------------------------------------------------------------------------
// 部品
// ---------------------------------------------------------------------------

// BudouX で文節ごとに区切り、日本語でも変なところで改行しないようにする
const phrases = (text: string, style: Style = {}) =>
  h(
    "div",
    { display: "flex", flexWrap: "wrap", ...style },
    parser.parse(text).map((word) => h("span", { display: "flex" }, word)),
  );

// サイトのヘッダーと同じ、等幅の「monta's blog」
const siteMark = (size: number, accent: string) =>
  h("div", { display: "flex", alignItems: "center", gap: size * 0.45 }, [
    h("div", {
      width: size * 0.42,
      height: size * 0.42,
      backgroundColor: accent,
    }),
    h(
      "div",
      { fontFamily: MONO, fontWeight: 600, fontSize: size, color: INK },
      "monta's blog",
    ),
  ]);

const chip = (label: string) =>
  h(
    "div",
    {
      display: "flex",
      fontFamily: MONO,
      fontSize: 22,
      color: TAG_TEXT,
      backgroundColor: TAG_BG,
      padding: "4px 14px",
    },
    label,
  );

// 記事ページ右側の目次パネルを再現する。最初の見出しを「読んでいる所」として白い太字にする
const TOC_WIDTH = 390;
const TOC_LIMIT = 6;
const tocPanel = async (headings: OgHeading[], accent: string) => {
  const shown = headings.slice(0, TOC_LIMIT);
  const minDepth = Math.min(...shown.map((heading) => heading.depth));
  const shadowOffset = 16;
  const shadowTile = await checkerTile(4, INK);

  const items = shown.map((heading, index) =>
    h(
      "div",
      {
        display: "flex",
        alignItems: "baseline",
        gap: 14,
        marginLeft: (heading.depth - minDepth) * 22,
      },
      [
        h(
          "div",
          {
            fontFamily: MONO,
            fontWeight: 600,
            fontSize: 18,
            color: index === 0 ? "#ffffff" : accent,
          },
          String(index + 1).padStart(2, "0"),
        ),
        // 長い見出しは 1 行に収めて末尾を「…」にする
        h(
          "div",
          {
            display: "block",
            flex: 1,
            overflow: "hidden",
            whiteSpace: "nowrap",
            textOverflow: "ellipsis",
            fontFamily: SANS,
            fontSize: 23,
            lineHeight: 1.35,
            color: index === 0 ? "#ffffff" : "#8c8c8c",
            textDecoration: index === 0 ? "underline" : "none",
          },
          heading.text,
        ),
      ],
    ),
  );

  // サイトの目次と同じく「いまどこを読んでいるか」を示すバー（1 項目目）。7 項目目以降は件数だけここに出る
  const progress = h(
    "div",
    { display: "flex", alignItems: "center", gap: 16 },
    [
      h(
        "div",
        { fontFamily: MONO, fontSize: 18, color: "#8c8c8c" },
        `01 / ${String(headings.length).padStart(2, "0")}`,
      ),
      h(
        "div",
        { display: "flex", flex: 1, height: 4, backgroundColor: "#333333" },
        [
          h("div", {
            width: `${100 / headings.length}%`,
            height: 4,
            backgroundColor: accent,
          }),
        ],
      ),
    ],
  );

  // 影は網のタイルを敷き詰めた板を右下にずらして置く。パネルは本文の高さいっぱいに伸びる
  return h(
    "div",
    { display: "flex", position: "relative", width: TOC_WIDTH + shadowOffset },
    [
      h("div", {
        position: "absolute",
        left: shadowOffset,
        top: shadowOffset,
        right: 0,
        bottom: 0,
        backgroundImage: `url(${shadowTile})`,
        backgroundRepeat: "repeat",
        backgroundSize: "8px 8px",
      }),
      h(
        "div",
        {
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          position: "absolute",
          left: 0,
          top: 0,
          right: shadowOffset,
          bottom: shadowOffset,
          backgroundColor: "#000000",
          padding: "30px 34px",
        },
        [
          h("div", { display: "flex", flexDirection: "column", gap: 12 }, [
            h(
              "div",
              {
                fontFamily: SANS,
                fontSize: 28,
                color: "#ffffff",
                marginBottom: 4,
              },
              "目次",
            ),
            ...items,
          ]),
          progress,
        ],
      ),
    ],
  );
};

const titleSize = (title: string, wide: boolean) => {
  const length = [...title].length;
  if (wide)
    return length <= 12 ? 96 : length <= 22 ? 80 : length <= 36 ? 64 : 52;
  return length <= 12
    ? 80
    : length <= 20
      ? 68
      : length <= 36
        ? 58
        : length <= 52
          ? 48
          : 42;
};

// ---------------------------------------------------------------------------
// 記事ごとの画像: タイトル・カテゴリ・日付・文字数と、本文の見出しから作る目次
// ---------------------------------------------------------------------------
export async function postOgImage({
  title,
  date,
  categories,
  headings,
  charCount,
}: {
  title: string;
  date: Date;
  categories: string[];
  headings: OgHeading[];
  charCount: number;
}): Promise<OgNode> {
  const accent = accentFor(categories);
  const withToc = headings.length >= 2;
  const minutes = Math.max(1, Math.round(charCount / 500));
  const dateLabel = date.toISOString().slice(0, 10).replaceAll("-", ".");

  const side = withToc
    ? await tocPanel(headings, accent)
    : img(await ditherSphere(330, 5, INK), 330, 330, {
        marginRight: 10,
        marginTop: 6,
      });

  return h(
    "div",
    {
      display: "flex",
      flexDirection: "column",
      width: "100%",
      height: "100%",
      backgroundColor: PAPER,
    },
    [
      h("div", { height: 10, backgroundColor: accent }),
      h(
        "div",
        {
          display: "flex",
          flexDirection: "column",
          flex: 1,
          padding: "40px 72px 56px",
        },
        [
          h(
            "div",
            {
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            },
            [
              siteMark(30, accent),
              h(
                "div",
                { fontFamily: MONO, fontSize: 24, color: MUTED },
                `${dateLabel}  ·  ${charCount.toLocaleString("en-US")} chars  ·  ${minutes} min`,
              ),
            ],
          ),
          h("div", { height: 3, backgroundColor: INK, marginTop: 22 }),
          h("div", { display: "flex", flex: 1, gap: 52, marginTop: 36 }, [
            h(
              "div",
              {
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                flex: 1,
              },
              [
                categories.length > 0
                  ? h("div", { display: "flex", gap: 12 }, categories.map(chip))
                  : h("div", { display: "flex" }),
                phrases(title, {
                  fontFamily: SANS,
                  fontSize: titleSize(title, !withToc),
                  lineHeight: 1.28,
                  color: INK,
                }),
              ],
            ),
            side,
          ]),
        ],
      ),
    ],
  );
}

// ---------------------------------------------------------------------------
// トップや一覧ページ用: サイト名とトップページの 88x31 ボタン
// ---------------------------------------------------------------------------
const assetDir = path.resolve(process.cwd(), "src/assets");
const pixelBadge = async (file: string, scale: number) => {
  const png = await sharp(path.join(assetDir, file))
    .resize(88 * scale, 31 * scale, { kernel: "nearest" })
    .png()
    .toBuffer();
  return img(
    `data:image/png;base64,${png.toString("base64")}`,
    88 * scale,
    31 * scale,
  );
};

export async function siteOgImage(): Promise<OgNode> {
  const badges = await Promise.all(
    ["kmc-banner.png", "youtube-banner.png", "juice-banner.png"].map((file) =>
      pixelBadge(file, 2),
    ),
  );
  return h(
    "div",
    {
      display: "flex",
      flexDirection: "column",
      width: "100%",
      height: "100%",
      backgroundColor: PAPER,
    },
    [
      h("div", { height: 10, backgroundColor: DEFAULT_ACCENT }),
      h(
        "div",
        {
          display: "flex",
          flex: 1,
          padding: "0 72px",
          alignItems: "center",
          gap: 40,
        },
        [
          h(
            "div",
            { display: "flex", flexDirection: "column", flex: 1, gap: 30 },
            [
              siteMark(76, DEFAULT_ACCENT),
              h(
                "div",
                { fontFamily: SANS, fontSize: 34, color: MUTED },
                "monta のブログ",
              ),
              h("div", { display: "flex", gap: 16, marginTop: 34 }, badges),
            ],
          ),
          img(await ditherSphere(360, 5, INK), 360, 360),
        ],
      ),
    ],
  );
}

export async function renderOg(node: OgNode): Promise<Response> {
  const svg = await satori(node as unknown as ReactNode, {
    width: WIDTH,
    height: HEIGHT,
    fonts,
  });
  const png = new Resvg(svg, { fitTo: { mode: "width", value: WIDTH } })
    .render()
    .asPng();
  return new Response(new Uint8Array(png), {
    headers: { "Content-Type": "image/png" },
  });
}

// 本文からコードや記法を除いたおおよその文字数（読了時間の目安に使う）
export function countChars(markdown: string): number {
  return markdown
    .replace(/```[\s\S]*?```/g, "")
    .replace(/`[^`]*`/g, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[\^[^\]]*\]/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/:[a-z0-9_+-]+:/g, "")
    .replace(/[#*_>~|-]/g, "")
    .replace(/\s/g, "").length;
}
