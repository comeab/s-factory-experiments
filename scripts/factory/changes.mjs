// What a branch's diff says by itself, whatever intake expected or the builder wrote: the surfaces it
// touches, which decide its reviewers, and the tests it took out or loosened.

import { config } from "./config.mjs";

/**
 * Where a change needs its reviewer, whoever made it: the project's `surfaces`, path patterns that err
 * towards a review too many. A test of the project's own can hold that each one still matches a file,
 * so a folder that moves does not go unnoticed.
 */
export const touches = () => config().surfaces;

/** The surfaces the changed paths touch. A test shows nobody anything and lets nobody in. */
export function surfacesOf(paths) {
  const code = paths.filter((path) => !config().tests.file.test(path));
  const surfaces = touches();
  return Object.keys(surfaces).filter((surface) =>
    surfaces[surface].some((place) => code.some((path) => place.test(path))),
  );
}

const TEST_NAMES = [
  // it("…", and the second call of it.each([…])("…",
  /(?:(?:^|\s)(?:it|test)(?:\.\w+)*|\))\(\s*(["'`])(?<name>.+?)\1,/,
  /^\s*public (?:async )?(?:Task|ValueTask|void) (?<name>\w+)\(/,
];
const nameIn = (line) => TEST_NAMES.map((shape) => shape.exec(line)?.groups.name).find(Boolean);
const SKIPS =
  /\b(?:it|test|describe)(?:\.\w+)*\.(?:skip|skipIf|runIf|only|todo|fixme|fails)\b|\bx(?:it|describe)\(|\bSkip\s*=|\bAssert\.Skip\w*\(/;
const ASSERTS = /\bexpect\w*(?:\.\w+)*\(|\bassert\w*(?:\.\w+)*\(|\bAssert\.\w+|\.Should\w*\(/;

/** The lines a diff made with `-U0 --no-renames` takes out of and adds to each file. */
function filesIn(diff) {
  return diff
    .split(/^diff --git /m)
    .slice(1)
    .map((part) => {
      const [head, ...hunks] = part.split(/^@@ .*$/m);
      const lines = hunks.join("\n").split("\n");
      const starting = (sign) => lines.filter((l) => l.startsWith(sign)).map((l) => l.slice(1));
      return {
        path: /^\S* b\/(.+)$/m.exec(head)[1],
        removed: starting("-"),
        added: starting("+"),
      };
    });
}

/**
 * What the diff does to the tests that were there, a line each: those gone by name from everywhere,
 * those now skipped, and how many assertions were there before and are not as they were. It cannot
 * tell right from wrong, so it stops nothing: the builder accounts for each, and a reviewer checks.
 */
export function testChanges(diff) {
  const files = filesIn(diff);
  const { file: TEST, settings: TEST_SETTINGS } = config().tests;
  const tests = files.filter(({ path }) => TEST.test(path));
  const kept = new Set(tests.flatMap(({ added }) => added.map(nameIn)));
  const written = new Set(tests.flatMap(({ added }) => added.map((line) => line.trim())));
  return [
    ...files
      .filter(({ path }) => TEST_SETTINGS.test(path))
      .map(({ path }) => `\`${path}\`: the tests' settings changed`),
    ...tests.flatMap(({ path, removed, added }) => {
      const gone = removed.map(nameIn).filter((name) => name && !kept.has(name));
      const skipped = added.filter((line) => SKIPS.test(line));
      const changed = removed.filter((line) => ASSERTS.test(line) && !written.has(line.trim()));
      return [
        ...gone.map((name) => `\`${path}\`: «${name}» is gone, or renamed`),
        ...skipped.map((line) => `\`${path}\`: skips, or runs alone: \`${line.trim()}\``),
        ...(changed.length > 0
          ? [`\`${path}\`: assertions gone or changed: ${changed.length}`]
          : []),
      ];
    }),
  ];
}
