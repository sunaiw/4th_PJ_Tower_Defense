// UITheme.cs: the UI sprites are bright achromatic 9-slices tinted by Image.color. CSS border-image cannot tint, so each
// (sprite, colour) pair is pre-multiplied once on a canvas and handed to the stylesheet as a data-URL custom property.
// The 9-slice geometry itself (slice / border widths) lives in theme.css.

type Rgba = readonly [number, number, number, number];

/** UITheme.cs palette (0..1). */
export const UI_COLOR = {
  gold: [1, 0.84, 0.45, 1],
  panelBg: [0.07, 0.09, 0.13, 0.9],
  panelBgDeep: [0.04, 0.05, 0.08, 0.95],
  buttonBg: [0.2, 0.27, 0.38, 0.96],
  buttonHover: [0.32, 0.42, 0.58, 1],
  buttonPressed: [0.14, 0.19, 0.28, 1],
  /** Image.color ButtonTint x ColorBlock.disabled ButtonTintDisabled (the tints multiply) */
  buttonDisabled: [0.2, 0.27, 0.38, 0.49],
  frame: [1, 0.86, 0.52, 0.9],
  frameDim: [0.8, 0.64, 0.34, 0.7],
  gaugeBg: [0.05, 0.06, 0.09, 0.95],
} as const satisfies Record<string, Rgba>;

/** [css variable, sprite, colour] */
const VARIANTS: readonly (readonly [string, string, Rgba])[] = [
  ["--img-panel", "UI_Panel", UI_COLOR.panelBg],
  ["--img-panel-deep", "UI_Panel", UI_COLOR.panelBgDeep],
  ["--img-panel-frame", "UI_PanelFrame", UI_COLOR.frame],
  ["--img-button", "UI_Button", UI_COLOR.buttonBg],
  ["--img-button-hover", "UI_Button", UI_COLOR.buttonHover],
  ["--img-button-pressed", "UI_Button", UI_COLOR.buttonPressed],
  ["--img-button-disabled", "UI_Button", UI_COLOR.buttonDisabled],
  ["--img-button-frame", "UI_ButtonFrame", UI_COLOR.frame],
  ["--img-button-frame-dim", "UI_ButtonFrame", UI_COLOR.frameDim],
  ["--img-bar", "UI_Bar", UI_COLOR.gaugeBg],
  ["--img-bar-frame", "UI_BarFrame", UI_COLOR.frameDim],
];

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** Multiplies every pixel by `color` (rgb and alpha) and returns a PNG data URL. */
function tintToDataUrl(img: HTMLImageElement, color: Rgba): string {
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const g = c.getContext("2d")!;
  g.drawImage(img, 0, 0);
  const data = g.getImageData(0, 0, c.width, c.height);
  const d = data.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i] *= color[0];
    d[i + 1] *= color[1];
    d[i + 2] *= color[2];
    d[i + 3] *= color[3];
  }
  g.putImageData(data, 0, 0);
  return c.toDataURL("image/png");
}

/** Loads the UI sprites and publishes the tinted variants as CSS variables on <html>. A missing sprite leaves its variable
 *  unset, so the CSS falls back to flat colours (UITheme.Apply: "no sprite -> plain colour"). */
export async function initTheme(root: HTMLElement = document.documentElement, base = "art/UI/"): Promise<void> {
  const names = [...new Set(VARIANTS.map((v) => v[1]))];
  const loaded = new Map<string, HTMLImageElement | null>();
  await Promise.all(names.map(async (n) => loaded.set(n, await loadImage(`${base}${n}.png`))));
  let ok = 0;
  for (const [variable, sprite, color] of VARIANTS) {
    const img = loaded.get(sprite);
    if (!img) continue;
    root.style.setProperty(variable, `url("${tintToDataUrl(img, color)}")`);
    ok++;
  }
  if (ok > 0) root.classList.add("sprites");
}
