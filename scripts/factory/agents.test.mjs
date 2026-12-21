// The agents and the /factory command, as Claude Code and GitHub Copilot each read them: two sets of
// pointers to the same procedures, which must not drift apart.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");

function parse(path) {
  const [, head, body] = read(path).match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  const field = (name) => head.match(new RegExp(`^${name}: (.*)$`, "m"))?.[1];
  const links = [...body.matchAll(/\]\(([^)]+)\)/g)].map((match) => match[1]);
  return { field, links };
}

const CLAUDE = readdirSync(join(ROOT, ".claude/agents")).filter((name) => name.endsWith(".md"));
const COPILOT = readdirSync(join(ROOT, ".github/agents")).filter((name) => name.endsWith(".agent.md"));

test("Copilot has the same agents as Claude Code, under the same names and descriptions", () => {
  assert.deepEqual(
    COPILOT.map((name) => name.replace(/\.agent\.md$/, "")).sort(),
    CLAUDE.map((name) => name.replace(/\.md$/, "")).sort(),
  );
  for (const name of CLAUDE) {
    const claude = parse(`.claude/agents/${name}`);
    const copilot = parse(`.github/agents/${name.replace(/\.md$/, ".agent.md")}`);
    assert.equal(copilot.field("name"), claude.field("name"), name);
    assert.equal(copilot.field("description"), claude.field("description"), name);
    assert.deepEqual(copilot.links, claude.links, `${name} points at the same procedure`);
    // A Claude agent with all tools has all of Copilot's too; one with a list keeps a list.
    assert.equal(Boolean(copilot.field("tools")), Boolean(claude.field("tools")), name);
  }
});

test("both /factory commands are the same command, over the same procedure", () => {
  const claude = parse(".claude/skills/factory/SKILL.md");
  const copilot = parse(".github/skills/factory/SKILL.md");
  for (const field of ["name", "description", "argument-hint", "disable-model-invocation"]) {
    assert.equal(copilot.field(field), claude.field(field), field);
  }
  assert.deepEqual(copilot.links, claude.links);
});

test("every link of an agent or a command leads to a file", () => {
  const files = [
    ...CLAUDE.map((name) => `.claude/agents/${name}`),
    ...COPILOT.map((name) => `.github/agents/${name}`),
    ".claude/skills/factory/SKILL.md",
    ".github/skills/factory/SKILL.md",
  ];
  for (const file of files) {
    for (const link of parse(file).links) {
      assert.ok(existsSync(join(ROOT, dirname(file), link)), `${file} → ${link}`);
    }
  }
});
