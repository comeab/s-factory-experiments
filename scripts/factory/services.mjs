#!/usr/bin/env node
// A service the tests need, such as a database, in a container that goes when the command ends. The
// project's factory.config.mjs says which one (`services`), and when the tests need it; container()
// below runs it. A developer's own service has a password no agent knows, so the factory starts its own.
//
//   node scripts/factory/services.mjs <command> [argument...]   runs the command with the service
//
// Exits as the command does. Exit 2 also means that the service could not start.
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import { config } from "./config.mjs";
import { Refused } from "./pipeline.mjs";
import { alive, main } from "./state.mjs";

// Which process a container belongs to, so that one left by a killed command is found and removed.
const LABEL = "software-factory.pid";
// A cap, so that the service does not starve the developer's own beside it.
const MEMORY_MB = 2048;
const START_SECONDS = 180;

function docker(args, options) {
  const result = spawnSync("docker", args, { encoding: "utf8", ...options });
  if (result.error || result.status !== 0) {
    throw new Refused(
      `the tests' service needs Docker, and \`docker ${args[0]}\` failed:\n${(result.error?.message ?? result.stderr).trim()}`,
    );
  }
  return result.stdout.trim();
}

/** Removes the containers of commands that were killed before they could. */
function sweep() {
  const format = `{{.ID}} {{.Label "${LABEL}"}}`;
  const held = docker(["ps", "--all", "--filter", `label=${LABEL}`, "--format", format]);
  for (const line of held.split("\n").filter(Boolean)) {
    const [id, pid] = line.split(" ");
    if (!alive(Number(pid))) docker(["rm", "--force", "--volumes", id]);
  }
}

/** A password for this container alone, which no command line and no file holds. */
export const password = () => `Aa1!${randomBytes(18).toString("hex")}`;

/**
 * Starts `image` on a free port of 127.0.0.1, removes it when this process exits, and answers the
 * environment the tests read it from.
 *
 * - `port`: the port the service listens on inside the container.
 * - `env`: its settings. Values that are secrets go here too: Docker reads them from its own
 *   environment, so they are in no command line.
 * - `ready`: a command run inside the container that succeeds once the service answers.
 * - `answer(address, env)`: the environment for the tests, from "127.0.0.1:<port>" and `env`.
 * - `memory`: megabytes, 2048 unless said; `platform`: e.g. "linux/amd64".
 */
export function container({ image, port, env = {}, ready, answer, memory = MEMORY_MB, platform }) {
  sweep();
  const id = docker(
    [
      ...["run", "--detach", "--quiet", "--memory", `${memory}m`],
      ...(platform ? ["--platform", platform] : []),
      ...["--label", `${LABEL}=${process.pid}`, "--publish", `127.0.0.1::${port}`],
      ...Object.keys(env).flatMap((name) => ["--env", name]),
      image,
    ],
    { env: { ...process.env, ...env } },
  );
  process.on("exit", () => spawnSync("docker", ["rm", "--force", "--volumes", id]));

  const deadline = Date.now() + START_SECONDS * 1000;
  while (ready && spawnSync("docker", ["exec", id, ...ready]).status !== 0) {
    const running = docker(["inspect", "--format", "{{.State.Running}}", id]) === "true";
    if (!running || Date.now() > deadline) {
      const { stdout, stderr } = spawnSync("docker", ["logs", "--tail", "15", id], {
        encoding: "utf8",
      });
      throw new Refused(`${image} did not start:\n${(stdout + stderr).trim()}`);
    }
    spawnSync("sleep", ["1"]);
  }
  const address = docker(["port", id, `${port}/tcp`]).split("\n")[0];
  return answer(address, env);
}

/** Whether the tests need the project's service: for these changed paths, or these test files. */
export const servicesNeeded = (paths, testFiles = []) =>
  Boolean(config().services?.needed?.(paths, testFiles));

/** Starts the project's service, and answers its environment; {} when the project has none. */
export const startServices = () => config().services?.start() ?? {};

/** Leaves by `exit`, which removes the container, when the process is told to stop. */
export function leaveOnSignals() {
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => process.exit(2));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main(async ([command, ...args]) => {
    if (!command) throw new Refused("use: services.mjs <command> [argument...]");
    if (!config().services) throw new Refused("factory.config.mjs names no service");
    leaveOnSignals();
    const env = { ...process.env, ...startServices() };
    const child = spawn(command, args, { stdio: "inherit", env });
    process.on("exit", () => child.kill());
    process.exitCode = await new Promise((resolve, reject) => {
      child.on("error", (error) => reject(new Refused(`${command}: ${error.message}`)));
      child.on("close", (code) => resolve(code ?? 1));
    });
  });
}
