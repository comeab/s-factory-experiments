// The dashboard's themes, and which one a developer sees. Choosing touches nothing on the page, so
// the factory's tests read it too; look.js applies the choice.

/** A theme that draws the board as a floor: its scene in scenes/, its stylesheet in themes/. */
const floorTheme = (id, name, hat) => ({
  id,
  name,
  hat,
  scene: `/scenes/${id}.js`,
  style: `/themes/${id}.css`,
});

/**
 * Every theme. `scene` draws the board as a factory floor instead of columns; `style` restyles the
 * whole page through the names of tokens.css; `hat`, one of faces.js's hats, goes on every member of
 * the crew. A theme without a scene or a style is the plain board.
 */
export const THEMES = [
  { id: "classic", name: "Classic board" },
  floorTheme("assembly-line", "Assembly line"),
  floorTheme("isometric", "Assembly line, isometric"),
  floorTheme("silent-picture", "Silent picture", "bowler"),
  floorTheme("kitchen", "Restaurant kitchen", "toque"),
  floorTheme("mission-control", "Mission control", "headset"),
  floorTheme("pit-lane", "Pit lane", "helmet"),
  floorTheme("arcade", "Retro arcade"),
  floorTheme("metro", "Metro map", "conductor"),
  floorTheme("post-office", "Post office", "postal"),
  floorTheme("guild", "Medieval guild", "hood"),
];

export const DEFAULT_THEME = "classic";

export const themeOf = (id) => THEMES.find((theme) => theme.id === id) ?? null;

/**
 * The theme to show: the first known one of, in this order, the page's address (`?theme=`), the
 * developer's last choice in this browser, and the project's `dashboard.theme`.
 */
export const chooseTheme = (...wanted) => wanted.find((id) => themeOf(id)) ?? DEFAULT_THEME;

const YES = new Set([true, "on", "1", "true", "yes"]);
const NO = new Set([false, "off", "0", "false", "no"]);

/** Whether the crew's faces show, from the same places in the same order (`?faces=on`). */
export function chooseFaces(...wanted) {
  for (const value of wanted) {
    if (YES.has(value)) return true;
    if (NO.has(value)) return false;
  }
  return false;
}
