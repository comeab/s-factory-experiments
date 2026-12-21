// The page's look: the theme and faces a developer chose in the header, applied to the page.
import { CREW, crewMoods, MOOD_WORDS } from "./crew.js";
import { el } from "./dom.js";
import { faceSvg } from "./faces.js";
import { chooseFaces, chooseTheme, THEMES, themeOf } from "./themes.js";

const KEPT = { theme: "factory.theme", faces: "factory.faces" };
const themeField = document.querySelector("#theme-choice");
const facesField = document.querySelector("#faces-choice");
const notice = document.querySelector("#look-notice");

function kept(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function keep(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // A browser that keeps nothing still shows the choice until the page reloads.
  }
}

/** The look to show, from the address, this browser, and the project's config. */
export function currentLook(configured = {}) {
  const asked = new URLSearchParams(location.search);
  const theme = themeOf(
    chooseTheme(asked.get("theme"), kept(KEPT.theme), configured.theme),
  );
  const faces = chooseFaces(asked.get("faces"), kept(KEPT.faces), configured.faces);
  return { theme, faces, hat: theme.id === "silent-picture" ? "bowler" : undefined };
}

/** Puts the developer's choice in this browser and in the address, if the address held one. */
function choose(key, value) {
  keep(KEPT[key], value);
  const url = new URL(location.href);
  if (url.searchParams.has(key)) {
    url.searchParams.set(key, value);
    history.replaceState(null, "", url);
  }
}

/** Fills the header's fields, and redraws when the developer changes one. */
export function bindLook(redraw) {
  themeField.replaceChildren(
    ...THEMES.map(({ id, name }) => el("option", { value: id }, name)),
  );
  themeField.addEventListener("change", () => {
    choose("theme", themeField.value);
    redraw();
  });
  facesField.addEventListener("change", () => {
    choose("faces", facesField.checked ? "on" : "off");
    redraw();
  });
}

const scenes = new Map();

/** The theme's scene module, or null when it has none or it failed to load. */
async function sceneOf(theme) {
  if (!theme.scene) return null;
  if (!scenes.has(theme.scene)) {
    scenes.set(
      theme.scene,
      import(theme.scene).catch((error) => {
        console.error(error);
        return null;
      }),
    );
  }
  return scenes.get(theme.scene);
}

/**
 * Applies the look to the page: the theme's stylesheet and the header's fields. Answers the scene to
 * draw the board with, or null for the columns.
 */
export async function applyLook(look) {
  const root = document.documentElement;
  const scene = await sceneOf(look.theme);
  const failed = look.theme.scene && !scene;
  const shown = failed ? themeOf("classic") : look.theme;
  root.dataset.look = shown.id;
  root.classList.toggle("faces", look.faces);
  let sheet = document.querySelector("#theme-style");
  if (shown.style && sheet?.getAttribute("href") !== shown.style) {
    sheet?.remove();
    sheet = el("link", { id: "theme-style", rel: "stylesheet", href: shown.style });
    document.head.append(sheet);
  } else if (!shown.style) {
    sheet?.remove();
  }
  if (document.activeElement !== themeField) themeField.value = look.theme.id;
  facesField.checked = look.faces;
  notice.hidden = !failed;
  notice.textContent = failed
    ? `The ${look.theme.name} theme did not load: run npm install, then reload. Showing the classic board.`
    : "";
  return failed ? null : scene;
}

// ---- Faces -------------------------------------------------------------------------------------

const memberOf = (id) => CREW.find((one) => one.id === id);

/** A member's face, with its name and mood for a screen reader. */
export function faceNode(id, mood, look, size = "small") {
  return el("span", {
    className: `face ${mood} ${size}`,
    role: "img",
    ariaLabel: `${memberOf(id).name}: ${MOOD_WORDS[mood]}`,
    title: `${memberOf(id).name}: ${MOOD_WORDS[mood]}`,
    // Built from faces.js's own constants only, never from a job's text.
    innerHTML: faceSvg(id, mood, { hat: look.hat }),
  });
}

/** The whole crew in a row, each in the mood its jobs put it in. */
export function crewStrip(jobs, look) {
  const moods = crewMoods(jobs);
  return el(
    "section",
    { className: "crew", ariaLabel: "The crew" },
    el(
      "ol",
      {},
      CREW.map(({ id, name }) => {
        const { mood, issue } = moods[id];
        return el(
          "li",
          { className: mood },
          faceNode(id, mood, look, "large"),
          el("span", { className: "name" }, name),
          el(
            "span",
            { className: "mood" },
            issue ? el("a", { href: `#${issue}` }, `${MOOD_WORDS[mood]}, #${issue}`) : MOOD_WORDS[mood],
          ),
        );
      }),
    ),
  );
}
