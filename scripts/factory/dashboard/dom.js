// Builds the page's elements, and Markdown as elements.
import { inline, parse } from "./markdown.js";

export const TONES = {
  PASS: "good",
  READY: "good",
  FAIL: "bad",
  CHANGES: "bad",
  BUGS: "bad",
  "NOT-READY": "wait",
  BLOCKED: "wait",
  TEXT: "wait",
  ESCALATE: "wait",
  BUILT: "wait",
  UNWANTED: "wait",
  UNDECIDED: "wait",
};

/** An element. Text always goes in as text, never as HTML. */
export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.flat().filter((child) => child !== null && child !== undefined));
  return node;
}

export const link = (href, text) => el("a", { href, target: "_blank", rel: "noreferrer" }, text);
export const words = (verdict) => verdict.toLowerCase().replace("-", " ");
export const chip = (verdict) =>
  el("span", { className: `chip ${TONES[verdict] ?? ""}` }, words(verdict));

// ---- Markdown ----------------------------------------------------------------------------------

export const inlineNodes = (text) =>
  inline(text).map(({ type, text: body, href }) => {
    if (type === "link") return link(href, body);
    return type === "text" ? body : el(type, {}, body);
  });

const BLOCKS = {
  fields: ({ pairs }) =>
    el(
      "dl",
      { className: "fields" },
      pairs.flatMap(([key, value]) => [
        el("dt", {}, key.toLowerCase()),
        el("dd", {}, TONES[value] ? chip(value) : value),
      ]),
    ),
  // The page's own headings end at h2.
  heading: ({ level, text }) => el(`h${Math.min(level + 2, 6)}`, {}, inlineNodes(text)),
  paragraph: ({ text }) => el("p", {}, inlineNodes(text)),
  code: ({ text }) => el("pre", { tabIndex: 0 }, text),
  quote: ({ blocks }) => el("blockquote", {}, blocks.map(blockNode)),
  list: ({ items }) =>
    el(
      "ul",
      {},
      items.map(({ depth, mark, text }) => {
        const item = el("li", {}, el("span", {}, mark), el("div", {}, inlineNodes(text)));
        item.style.setProperty("--depth", depth);
        return item;
      }),
    ),
  table: ({ head, rows }) =>
    el(
      "div",
      { className: "scroll", tabIndex: 0 },
      el(
        "table",
        {},
        el(
          "thead",
          {},
          el(
            "tr",
            {},
            head.map((cell) => el("th", {}, inlineNodes(cell))),
          ),
        ),
        el(
          "tbody",
          {},
          rows.map((row) =>
            el(
              "tr",
              {},
              row.map((cell) => el("td", {}, inlineNodes(cell))),
            ),
          ),
        ),
      ),
    ),
};
const blockNode = (block) => BLOCKS[block.type](block);
export const markdown = (text) => el("div", { className: "prose" }, parse(text).map(blockNode));
