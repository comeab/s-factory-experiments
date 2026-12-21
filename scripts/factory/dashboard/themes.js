// The dashboard's themes, and which one a developer sees. Choosing touches nothing on the page, so
// the factory's tests read it too; look.js applies the choice.

/**
 * Every theme. `scene` draws the board as a factory floor instead of columns; `style` restyles the
 * whole page through the names of tokens.css. A theme without either is the plain board.
 */
export const THEMES = [
  { id: "classic", name: "Classic board" },
  {
    id: "assembly-line",
    name: "Assembly line",
    scene: "/scenes/assembly-line.js",
    style: "/themes/assembly-line.css",
  },
  {
    id: "silent-picture",
    name: "Silent picture",
    scene: "/scenes/silent-picture.js",
    style: "/themes/silent-picture.css",
  },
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
