// Small helpers the scenes draw their art with, as lit-html SVG templates.
import { svg } from "/vendor/lit-html/lit-html.js";

export const rect = (x, y, w, h, fill, stroke = "none", width = 1.5) =>
  svg`<rect x=${x} y=${y} width=${w} height=${h} fill=${fill} stroke=${stroke} stroke-width=${width}/>`;

export const round = (cx, cy, r, fill, stroke = "none", width = 1.5) =>
  svg`<circle cx=${cx} cy=${cy} r=${r} fill=${fill} stroke=${stroke} stroke-width=${width}/>`;

export const path = (d, fill, stroke = "none", width = 1.5) =>
  svg`<path d=${d} fill=${fill} stroke=${stroke} stroke-width=${width} stroke-linecap="round" stroke-linejoin="round"/>`;

/** Text in the theme's display type: the stylesheet gives `.lettering` its font. */
export const words = (x, y, text, size, fill, anchor = "middle") =>
  svg`<text x=${x} y=${y} text-anchor=${anchor} font-size=${size} fill=${fill} class="lettering">${text}</text>`;

/** A gear's outline: `teeth` teeth around a wheel of radius `r`. */
export function gearPath(cx, cy, r, teeth) {
  const inner = r * 0.8;
  const step = (2 * Math.PI) / teeth;
  const points = [];
  for (let n = 0; n < teeth; n += 1) {
    const a = n * step;
    for (const [angle, radius] of [
      [a, inner],
      [a + step * 0.12, r],
      [a + step * 0.42, r],
      [a + step * 0.54, inner],
    ]) {
      const x = (cx + radius * Math.cos(angle)).toFixed(1);
      const y = (cy + radius * Math.sin(angle)).toFixed(1);
      points.push(`${x},${y}`);
    }
  }
  return `M${points.join("L")}Z`;
}
