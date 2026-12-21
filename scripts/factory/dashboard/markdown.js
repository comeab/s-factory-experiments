// The Markdown the factory's files use, as plain data: headings, lists, tables, quotes, fences and
// paragraphs, with code, bold and web links inside them. The page turns it into elements, so text
// from an issue is never read as HTML.

/** Inline text as [{ type: "text" | "code" | "strong" | "link", text, href? }]. */
export function inline(text) {
  const parts = [];
  const pattern = /`([^`]+)`|\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let from = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > from) parts.push({ type: "text", text: text.slice(from, match.index) });
    const [whole, code, strong, label, href] = match;
    if (code) parts.push({ type: "code", text: code });
    else if (strong) parts.push({ type: "strong", text: strong });
    else if (/^https?:\/\//.test(href)) parts.push({ type: "link", text: label, href });
    // A link into the repository leads nowhere from here: its words are enough.
    else parts.push({ type: "text", text: label });
    from = match.index + whole.length;
  }
  if (from < text.length) parts.push({ type: "text", text: text.slice(from) });
  return parts;
}

const ITEM = /^(\s*)([-*]|\d+\.) +(.*)$/;
const FENCE = /^(```+|~~~+)/;
const cells = (line) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replaceAll("\\|", "|"));

const startsBlock = (line) =>
  line.trim() === "" || /^(#{1,6} |> ?|\|)/.test(line) || FENCE.test(line) || ITEM.test(line);

/** Markdown as blocks: { type, ... }. The `KEY: value` lines a file opens with are `fields`. */
export function parse(text) {
  const lines = text.split(/\r?\n/);
  const blocks = [];
  let at = 0;
  const takeWhile = (test) => {
    const from = at;
    while (at < lines.length && test(lines[at])) at += 1;
    return lines.slice(from, at);
  };

  const fields = takeWhile((line) => /^[A-Z]+: /.test(line));
  if (fields.length > 0) {
    const pairs = fields.map((line) => [line.split(":", 1)[0], line.replace(/^[A-Z]+: */, "")]);
    blocks.push({ type: "fields", pairs });
  }

  while (at < lines.length) {
    const line = lines[at];
    const heading = /^(#{1,6}) +(.*)$/.exec(line);
    const fence = FENCE.exec(line)?.[1];
    if (line.trim() === "") {
      at += 1;
    } else if (heading) {
      blocks.push({ type: "heading", level: heading[1].length, text: heading[2] });
      at += 1;
    } else if (fence) {
      at += 1;
      blocks.push({ type: "code", text: takeWhile((one) => !one.startsWith(fence)).join("\n") });
      at += 1;
    } else if (line.startsWith(">")) {
      const quoted = takeWhile((one) => one.startsWith(">"));
      blocks.push({
        type: "quote",
        blocks: parse(quoted.map((one) => one.replace(/^> ?/, "")).join("\n")),
      });
    } else if (line.startsWith("|")) {
      const [head, rule, ...rows] = takeWhile((one) => one.startsWith("|"));
      const ruled = /^[|\s:-]+$/.test(rule ?? "");
      blocks.push({
        type: "table",
        head: cells(head),
        rows: (ruled || !rule ? rows : [rule, ...rows]).map(cells),
      });
    } else if (ITEM.test(line)) {
      const items = [];
      while (at < lines.length && ITEM.test(lines[at])) {
        const [, indent, mark, first] = ITEM.exec(lines[at]);
        at += 1;
        const rest = takeWhile((one) => !startsBlock(one));
        items.push({
          depth: Math.floor(indent.length / 2),
          mark: /\d/.test(mark) ? mark : "•",
          text: [first, ...rest.map((one) => one.trim())].join(" "),
        });
      }
      blocks.push({ type: "list", items });
    } else {
      at += 1;
      blocks.push({
        type: "paragraph",
        text: [line, ...takeWhile((one) => !startsBlock(one))].map((one) => one.trim()).join(" "),
      });
    }
  }
  return blocks;
}
