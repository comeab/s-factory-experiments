// What is worth telling the developer while they look elsewhere: a job that needs them, a pull
// request ready, a test that filed bugs. The tab's title and icon count what waits for them; the
// browser's notifications say what changed. The page asks the browser once, from a button.

/**
 * Whether a job waits on the developer now: a question, a design to approve, a stop, a conflict or
 * comments to send on.
 */
export const needsYou = (job) =>
  job.stage === "needs-info" ||
  job.stage === "needs-design" ||
  job.stage === "needs-human" ||
  (job.stage === "handed-over" && (job.conflicts || job.comments?.length > 0));

const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

/**
 * What changed between two answers of the dashboard that the developer would want to hear of, as
 * [{ issue, tag, title, body }]. A job that was not there before is news only when it needs them.
 */
export function newsBetween(before, after) {
  const known = new Map(before.map((job) => [job.issue, job]));
  const news = [];
  const tell = (job, kind, title, body = job.title) =>
    news.push({ issue: job.issue, tag: `${job.issue}-${kind}`, title, body });
  for (const job of after) {
    const was = known.get(job.issue);
    const entered = (stage) => job.stage === stage && was?.stage !== stage;
    if (entered("needs-info")) tell(job, "asks", `#${job.issue} has a question for you`);
    if (entered("needs-design")) tell(job, "design", `#${job.issue}: its design waits for your approval`);
    if (entered("needs-human")) tell(job, "stopped", `#${job.issue} is stopped and needs you`, job.why ?? job.title);
    if (!was) continue;
    if (entered("handed-over")) tell(job, "ready", `#${job.issue}: its pull request is ready`);
    if (job.stage === "handed-over" && job.conflicts && !was.conflicts) {
      tell(job, "conflicts", `#${job.issue} conflicts with main`);
    }
    const comments = (job.comments?.length ?? 0) - (was.comments?.length ?? 0);
    if (job.stage === "handed-over" && comments > 0) {
      tell(job, "comments", `#${job.issue}: ${plural(comments, "new review comment")}`);
    }
    const bugs = (job.bugs?.length ?? 0) - (was.bugs?.length ?? 0);
    if (bugs > 0) tell(job, "bugs", `Testing #${job.issue} filed ${plural(bugs, "bug")}`);
    if (entered("delivered")) tell(job, "delivered", `#${job.issue} is delivered`);
  }
  return news;
}

/** The tab's icon: the factory's mark, with how many jobs wait on the developer. */
export function iconFor(count) {
  const mark = `<rect x="4" y="22" width="56" height="38" rx="6" fill="#2453b3"/>
    <path d="M10 22V8h10v14M26 22V12h10v10" fill="#2453b3"/>
    <rect x="12" y="34" width="10" height="10" rx="2" fill="#fff"/>
    <rect x="27" y="34" width="10" height="10" rx="2" fill="#fff"/>
    <rect x="42" y="34" width="10" height="10" rx="2" fill="#fff"/>`;
  const badge =
    count > 0
      ? `<circle cx="46" cy="18" r="17" fill="#d12f2f" stroke="#fff" stroke-width="3"/>
    <text x="46" y="25" text-anchor="middle" font-family="Arial, sans-serif" font-weight="700"
      font-size="${count > 9 ? 17 : 21}" fill="#fff">${count > 99 ? "99" : count}</text>`
      : "";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${mark}${badge}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

// ---- On the page -------------------------------------------------------------------------------

const CHOICE = "factory.notify";

const supported = () => typeof Notification !== "undefined";
const wanted = () => supported() && Notification.permission === "granted" && localStorage.getItem(CHOICE) !== "off";

/** The header's button: asks the browser once, then turns the notifications on and off. */
export function bindNotifications(button) {
  if (!supported()) return;
  button.hidden = false;
  const show = () => {
    const permission = Notification.permission;
    button.disabled = permission === "denied";
    button.title = permission === "denied" ? "Allow notifications for this page in the browser's site settings" : "";
    button.textContent =
      permission === "denied"
        ? "Notifications blocked"
        : permission === "default"
          ? "Notify me"
          : wanted()
            ? "Notifications on"
            : "Notifications off";
    if (permission === "granted") button.setAttribute("aria-pressed", String(wanted()));
    else button.removeAttribute("aria-pressed");
  };
  button.addEventListener("click", async () => {
    if (Notification.permission === "default") {
      await Notification.requestPermission();
      localStorage.setItem(CHOICE, "on");
    } else localStorage.setItem(CHOICE, wanted() ? "off" : "on");
    show();
  });
  show();
}

let last = null;

/**
 * Tells the developer what changed since the last answer, while the page is not in front of them.
 * The first answer only sets what is known.
 */
export function notifyChanges(jobs) {
  const news = last ? newsBetween(last, jobs) : [];
  last = jobs;
  if (!wanted() || (document.visibilityState === "visible" && document.hasFocus())) return;
  for (const { issue, tag, title, body } of news) {
    const note = new Notification(title, { body, tag, icon: iconFor(0) });
    note.addEventListener("click", () => {
      window.focus();
      location.hash = `#${issue}`;
      note.close();
    });
  }
}

/** The tab's title and icon, with what waits on the developer. */
export function markTab(name, jobs) {
  const count = jobs.filter(needsYou).length;
  document.title = count > 0 ? `(${count}) ${name}` : name;
  const icon = document.querySelector("#icon");
  const href = iconFor(count);
  if (icon && icon.getAttribute("href") !== href) icon.setAttribute("href", href);
}
