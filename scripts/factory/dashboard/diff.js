// What changed between two texts, as rows to show side by side: lines first, then the words inside a
// line that was rewritten, since a line of an issue is often a whole paragraph.

/** The steps from one list to the other: [0, item] in both, [-1, item] only before, [1, item] only after. */
function steps(before, after) {
  const longest = Array.from(
    { length: before.length + 1 },
    () => new Uint32Array(after.length + 1),
  );
  for (let a = before.length - 1; a >= 0; a -= 1) {
    for (let b = after.length - 1; b >= 0; b -= 1) {
      longest[a][b] =
        before[a] === after[b]
          ? longest[a + 1][b + 1] + 1
          : Math.max(longest[a + 1][b], longest[a][b + 1]);
    }
  }
  const found = [];
  let [a, b] = [0, 0];
  while (a < before.length || b < after.length) {
    if (a < before.length && b < after.length && before[a] === after[b]) {
      found.push([0, before[a]]);
      a += 1;
      b += 1;
    } else if (b >= after.length || (a < before.length && longest[a + 1][b] >= longest[a][b + 1])) {
      found.push([-1, before[a]]);
      a += 1;
    } else {
      found.push([1, after[b]]);
      b += 1;
    }
  }
  return found;
}

const words = (line) => line.split(/(\s+)/).filter(Boolean);

/** Pieces of a line as { text, changed }, neighbours joined. */
function pieces(found, side) {
  const list = [];
  for (const [step, text] of found) {
    if (step === -side) continue;
    const changed = step !== 0;
    if (list.at(-1)?.changed === changed) list.at(-1).text += text;
    else list.push({ text, changed });
  }
  return list;
}

/** How much of two lines is shared, from 0 to 1. */
function likeness(found) {
  const length = (step) =>
    found.filter((one) => one[0] === step).reduce((sum, one) => sum + one[1].trim().length, 0);
  const same = length(0) * 2;
  return same / (same + length(1) + length(-1) || 1);
}

/**
 * The rows: { same } for a line in both, else { before, after }, each a list of pieces, or null where
 * that side has no line.
 */
export function rows(before, after) {
  const list = [];
  let gone = [];
  let came = [];
  const whole = (line) => (line === undefined ? null : [{ text: line, changed: true }]);
  const flush = () => {
    // Each line that went is paired with the first line still to come that reads like it. Between two
    // such pairs, the lines that went stand beside those that came, in their order.
    let lone = [];
    const beside = (others) => {
      for (let at = 0; at < Math.max(lone.length, others.length); at += 1)
        list.push({ before: whole(lone[at]), after: whole(others[at]) });
      lone = [];
    };
    for (const line of gone) {
      const found = came.map((other) => steps(words(line), words(other)));
      const at = found.findIndex((one) => likeness(one) > 0.4);
      if (at < 0) lone.push(line);
      else {
        beside(came.splice(0, at));
        came.shift();
        list.push({ before: pieces(found[at], -1), after: pieces(found[at], 1) });
      }
    }
    beside(came);
    gone = [];
    came = [];
  };
  for (const [step, line] of steps(before.split("\n"), after.split("\n"))) {
    if (step === -1) gone.push(line);
    else if (step === 1) came.push(line);
    else {
      flush();
      list.push({ same: line });
    }
  }
  flush();
  return list;
}

/** The rows with the long unchanged stretches folded into { hidden }, how many lines each has. */
export function folded(list, around = 1) {
  const near = list.map((_, index) =>
    list.slice(Math.max(0, index - around), index + around + 1).some((row) => !("same" in row)),
  );
  const shown = [];
  for (const [index, row] of list.entries()) {
    if (near[index]) shown.push(row);
    else if (shown.at(-1)?.hidden) shown.at(-1).hidden += 1;
    else shown.push({ hidden: 1 });
  }
  return shown;
}
