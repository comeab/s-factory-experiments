# Agent procedure: software factory

Take assigned work issues from the queue to pull requests a person reviews and merges, then test what was
merged on the test environment and send the bugs back through the same line. One session is the
orchestrator: it starts an agent per stage, and scripts decide what follows. The orchestrator writes no
code, plan, review or verdict itself.

Everything the factory knows about this repository is in `factory.config.mjs` at its root: labels, checks,
services, test runners, the test environment, the registry and the documents of desires. Below,
`labels.ready` and the like name its fields.

```text
issue: assigned to you, labelled labels.factory (and labels.ready when requireReady)
  intake ───── is the text still true? a corrected one → the developer approves it
               questions → one comment on the issue, and the job waits for the answer
               a bug → a test that fails because of it, or it is not ready
  plan ─────── each acceptance criterion → where it goes and the test that proves it;
               the tasks, in order, that the builder commits one by one;
               the design, as a diagram of the files and how they use each other
  design ───── a structural change, or one the issue or the project asks for →
               the developer approves the planned design, or sends it back to the planner
  build ◀────────────┐  commits on <type>/<issue>-<slug>, in a worktree of its own
  gate (script) ─────┤  the checks that config.checks(paths) gives for the changed paths, the
                     │  project's boundaries, and the decision record the plan drafted
  review ────────────┘  code; architecture; security or interface when intake expects the change to
                        touch them, or the gate finds that it does
  verify               every criterion against its evidence
  hand-over (script)   pushes the branch and opens the pull request
merged               a person reviews and merges; the job waits until its deployment to the test
                       environment succeeded, and the open run starts the test by itself
  test                 uses what was delivered; each bug becomes an issue, and one the change
                       caused becomes a job of its own
  analysis             what each stage caught, missed and cost, and the lessons for the factory
delivered
```

A change of which nothing runs on the test environment, such as documentation, goes from the merge to the
analysis. With no `deployment` in the config, every merge does: there is no test after it.

While a pull request waits for its review, the factory follows it:

- **The team's comments** show on the dashboard. The developer sends them to the builder, all or some, or
  leaves them. No comment reaches an agent without that. One in a resolved thread, or already sent, no
  longer shows.
- **When `main` moves and it conflicts**, it goes back to the builder, as a round like any other. After the
  last round the developer is asked.
- **Closed without a merge**, its job is dropped.

The architecture review looks for up to three ways to simplify the code the change touches. The
builder carries them out in the next round, so a change that has any takes at least two.

A round is one pass of build, gate and review. After three, the job goes to the developer. When a
build changes only the pull request's text, the gate still stands, and the job returns to the
reviewers or the verifier that sent it back.

A sentence of `pr.md` that is not so never waits for a person. A reviewer or the verifier that finds
nothing else answers `TEXT`, with the corrections, and the builder fixes the text, even after the third
round, as no code changes. Only a text still untrue after that goes to the developer.

## The design

The planner draws the change in `plan.md` under `## Design`: a Mermaid flowchart with a box per file,
marked new, changed, reused or removed, and an arrow for each import, call or write between them
(see [`agents/planner.md`](agents/planner.md)). GitHub draws it, and so does the dashboard.

Intake decides whether the developer sees it before the build, with `DESIGN: review` for a structural
change: a new module, a new dependency between modules, the data model, a public interface, or a change
that cuts across the code. The issue's `labels.design` label asks for it too, and so does a risk the
project lists in `design.review` of `factory.config.mjs`, such as `["high"]`. Then the job waits in
`needs-design` after the plan. On the dashboard, or with `job approve <issue>`, the developer approves
it and the build starts; or says what to change, and it goes back to the planner, whose new design
waits again.

After each build, the factory draws the branch's own design from its diff and the imports of the files it
touches, and compares the two: a file the plan did not draw, one it drew and the branch did not touch, one
done otherwise than planned, and an import between drawn files that the plan has no arrow for. The
job's Design page draws both, the review brief says where they part, and `job design <issue>` prints them
as Mermaid. The architecture reviewer starts from it. Imports are followed in JavaScript and TypeScript;
in other languages the built design shows the changed files alone.

## What the project knows

Four files of the project, versioned with its code, that the agents read and the gate holds a branch
to, each at the path `knowledge` in `factory.config.mjs` gives, agreed with the developer when the
factory is adopted ([`knowledge.md`](knowledge.md) has their formats):

- **Architecture decision records.** The accepted ones hold like the rules: the planner follows them
  and the reviewers find a change that breaks one. When a plan makes a choice that lasts, it drafts the
  record, and the job waits with its design for the developer to approve both; the builder commits it
  as the next record, and the gate fails a branch that leaves it out or rewrites an accepted one. An
  accepted record that names an open issue makes the sync read that issue again.
- **Every rule can be challenged.** The decisions, the boundaries and the rules hold until a person
  changes them. An agent that finds one in the way of a clearly better design follows it and makes the
  case; the review brief lists each under "Rules challenged" for the developer. When the better design
  belongs in the change, the planner drafts the record that replaces the rule, and the developer
  approves it with the design, or keeps the rule.
- **The glossary.** The product's terms, what each means and what the code calls it, so that the
  requirements, the issues and the code say the same thing. The code review finds a second name for
  one concept.
- **The boundaries.** Which code may not import which, as a table of globs. The gate fails a branch that
  adds an import breaking one; a job may not change the table.
- **The lessons.** What the analyst learned from each delivered job waits for the developer, on the
  dashboard's Lessons page or with `knowledge.mjs lesson`: accepted, joined to a lesson logged already,
  or rejected with a reason. Each decision goes to the log, for the developer to commit; the analyst
  reads it, and does not propose again what was rejected.

## What the factory never does

- **Choose work.** Planning makes an issue ready, and a developer assigns it to themselves and adds
  `labels.factory`. `create` refuses any other issue, except a bug the factory itself filed
  when it tested what it delivered. It also refuses one that somebody has an open pull request for. Intake judges that one like any bug: without a source that says
  what should happen, or a test that fails, it asks.
- **Decide behaviour or scope.** The documents of desires, the registry and the decision issues do. An open question
  stops the job.
- **Merge.** A person reviews and merges: a merge to `main` usually deploys, and that review is the
  project's last look.
- **Change what judges it.** The gate fails a branch that touches `config.protected`: the checks, the
  hooks, CI, the factory's scripts and the agents' procedures. That work is done outside the factory.

Nothing leaves the machine before the hand-over, except intake's questions, the developer's answer to
them, the descriptions the sync corrects, and the text intake corrects once the developer approves it. After the merge, the test leaves
synthetic records on the test environment, and its bugs are filed as issues assigned to the developer, with
`labels.bug`.

A bug that the change caused also gets `labels.factory`, and is fixed in a pull request that a person
merges. There it ends: what the test of that fix finds, like any bug that was there before, waits for the
developer to add the label. One bug never sets off a chain of them.

## Run it

```text
/factory run           every queued issue, two at a time; also resumes after a session ends
/factory run <issue>   one issue
/factory sync          the ready issues whose text something moved under
/factory sync all      every open work issue, twenty at a time
/factory sync <issue>  one issue
/factory formalize <source> | all    turn desires into requirements: a document's chapter or a batch
/factory <anything>    ask about a job, give feedback on it, or drop it
```

The dashboard shows every job live at <http://127.0.0.1:4700>, as a board with a column per stage: intake,
plan, build, review, pull request, on test and done. Each job is a card that says whose move it is and for
how long; a job that waits on the developer stays in the column where it stopped, first in it, with its
question. A job that waits can be answered on its card, and a pull request sent back for changes. A merge
shows within a minute of it. A job's own page has how long each stage took, its verdicts, and every file
and log of its folder. The answer is kept in the job's folder: an open run takes it
within seconds, and otherwise the next run does. The page answers this machine alone. A run starts it;
so does `node scripts/factory/dashboard.mjs`.

What it does for the developer beyond the board:

- **It shows what the agents are doing.** A running job's page lists each agent of its stage, with its
  latest steps: the files it reads and changes, the commands it runs and whether they failed, and what it
  says. Its card says the latest. An agent looks stuck, on its card and its page, when it took no step for
  five minutes, ran one step that long, did the same step three times in its last eight, or failed three
  of its last five. It comes from the transcripts Claude Code keeps of each agent, so a run in GitHub
  Copilot shows none.
- **It tells them.** The tab's title and icon count the jobs that wait on them. With "Notify me" in the
  header, the browser says when a job asks or stops, a pull request is ready, conflicts or has comments, a
  test found bugs, or a change is delivered: only while the page is in the background, and a click opens
  the job.
- **Questions come as choices.** An agent that asks offers the answers it sees, the one it recommends
  first (see [`agents/job.md`](agents/job.md)). Each is a button that writes its line of the answer, and
  "Use every recommendation" writes them all, to edit before sending. Beside the question are the file it
  was asked in and the issue's text.
- **A brief for each pull request.** From the first build, the job's page opens on a review brief: where to
  look first, the criteria as verified, why the risk, what each round found and what the next did about
  it, the reviewers' notes, the requirements touched, the changed files, and the commands to try it. It
  reads well pasted into the pull request.
- **It draws the design.** A job's Design page draws the design the planner meant and, from the first
  build, the one the branch has, with where they part marked on both and listed below. A job that waits
  for its design to be approved opens on it, with the approval beside the question (see "The design"
  above). The drawing follows the arrows from left to right, or top to bottom when the page is narrow.
- **Lessons for the factory.** "See the lessons" lists what the analysts proposed, each with the job
  it comes from, to accept, join to the lesson it repeats, or reject with a reason, and the log of
  those accepted and still to make, made, and rejected (see "What the project knows" above).
- **The developer steers.** A running job can be paused, and resumed later; a job that stopped after its
  last round can be run again from the stage it stopped in, the files that stage wrote set aside; any job
  but a finished one can be dropped. The dashboard only writes the request, as `request.json` in the job's
  folder, and it can be cancelled until it is carried out: `job next` and `job show` carry it out, a pause
  or a drop of a running job once its agents finish, and `job queue` and `job wait` list a job with a
  request as one to move.
- **The numbers.** "See the numbers" shows the last eight weeks: pull requests and tokens by week, the
  median working time to a pull request, where the tokens and the time go by stage, and how often the
  gate failed, each review sent the work back and a job needed the developer. A job's page has its own
  time and tokens by stage. Waits for a person or the test environment are not working time.

The header chooses the dashboard's look, for this browser:

- **Classic board**: the columns above.
- **Assembly line**: a factory floor, with a machine and a worker at each station and a crate per job
  that glides along a conveyor belt. A job that waits on the developer is pulled off the line onto a red
  pallet and its station's andon lamp flashes; rework runs back on a belt of its own, and the shift log
  tells the latest moves.
- **Assembly line, isometric**: the same floor seen from above and turned, in depth. The machines
  stand along the back wall with their crew in front; the rework belt runs behind the main one; a job
  that waits on the developer is pulled off to a red pallet at the front, nearest the eye. A crate is
  larger for a job that has written more, and crates that queue at a stop pile up into a stack. The
  drawing scales to the page, so it suits a screen on a wall.
- **Silent picture**: the same floor in black and white, of giant gears, told in intertitles. A worker
  whose job needs rescuing is caught in the works until someone answers.
- **Restaurant kitchen**: order tickets from the printer to the stove, the chef's tasting and the pass;
  rework is a refire, and a ticket that needs the developer calls "Chef!".
- **Mission control**: rockets from the proposal to liftoff, orbit and splashdown, with a go/no-go poll
  at review; rework is a scrub and recycle, and a job that needs the developer calls Houston.
- **Pit lane**: cars from scrutineering through the pit stop to the podium, under the start lights;
  rework is "box, box" back to the garage, and a job that needs the developer is flagged.
- **Retro arcade**: pixel levels from "insert coin" to the high scores, a boss per reviewer, and lives
  that run out with the rounds; a job that needs the developer pauses the game.
- **Metro map**: a transit diagram with a train per job; rework takes the loop line, and a job that needs
  the developer waits at a red signal. The plainest of the floors, for a screen across a room.
- **Post office**: parcels posted, sorted, franked, cleared by customs and sent out in the van; a parcel
  that needs the developer is held for them.
- **Medieval guild**: scrolls drafted, forged, assayed, judged by the masters' council and sealed in wax.
- **Faces**: a face for each agent and script of the crew, in the mood its jobs put it in: working,
  stern after asking for changes, sweating on the last round, puzzled when it asked a question, stuck
  when it needs the developer, celebrating a delivery.

Under a themed floor, the jobs that wait on the developer keep their cards, to answer them on. The
project's default is `dashboard` in `factory.config.mjs`; `?theme=` and `?faces=` in the address win over
both, for a link or a screen on a wall. A theme is a stylesheet over `tokens.css`, and may draw the board
as a scene on the shared floor of `dashboard/scenes/floor.js` (the isometric one draws its own, from
`dashboard/scenes/iso.js`): `dashboard/themes.js` lists them. `FACTORY_DEMO=1 node scripts/factory/dashboard.mjs` shows the
dashboard with made-up jobs that move along the line, and keeps no answer.

Tokens are counted from the transcripts Claude Code keeps of each agent. The session that runs the
factory is not counted, and neither is a run in GitHub Copilot, whose agents leave no such transcript.

## Requirements and their proof

A requirement of [`docs/specs`](../specs/README.md) is proven when every test its `Proofs` cites ran and
passed, not proven when one skipped or did not run, and failed when one failed.
`scripts/factory/proof.mjs` runs those tests, by the runners of `config.proof`, and reads their results
one by one.

- **The gate**, once every check passed, proves the requirements the branch touches: those it adds or
  rewrites in a spec, and those whose cited tests it changes. `checks.md` shows them beside their state
  on main, and the reviewers and the verifier read it. It writes `proof.json` beside it.
- **`node scripts/factory/proof.mjs`** proves every requirement of `origin/main`, in a checkout of
  the factory's own at `.factory/worktrees/main`, and writes `.factory/proof.json`. The dashboard's
  Requirements page shows it, item by item in the groups of `config.groups`, with the registry's parts
  beside the specs and what was asked for in [`docs/desired`](../desired/README.md). Run it after merges; the page says which commit it shows and when it ran.

A requirement with no spec yet is "not described", which says nothing of whether it is built.

Tests that need a service, such as a database, get it from `config.services`: the gate starts it for the
paths that need it, in a container of its own on a free port, and removes it when the checks end. An agent
does the same for the tests it runs with `node scripts/factory/services.mjs <command>`. It leaves the
developer's own services alone.

## Keep the issues true

An issue is written in planning and built later, while decisions close, the registry and the specs change,
and other work merges. The sync finds the open work issues that something moved under and corrects their
descriptions, with nobody in between.

1. `scripts/factory/issue-freshness.mjs` finds them, without an agent: a closed decision on the same section or
   part, a part of the registry that changed state, a requirement of `docs/specs/` rewritten, a comment the
   text does not follow, or a pull request that may have built it. An issue that is only old is read when
   it is ready to be built, and otherwise left alone.
2. An agent for each reads what moved and corrects the text, or says that it holds, is built, is no longer
   wanted, or hangs on an answer nobody gave. Two issues that name each other are read one after the other,
   so that their texts agree.
3. The script writes the text to the issue, and stamps it with the commit it was read against.

As nobody reads a text before it is written:

- it follows only what is recorded. Where a reading had to be chosen, the question stands in the issue,
  under `### To confirm`, and intake asks it before anything is built;
- one that lost a field of the issue is refused;
- when somebody changed or commented on the issue meanwhile, nothing is written, and it is read again.

It changes descriptions, and takes off `labels.needsRefresh`. It never closes an issue, and never
touches a decision, a tracking issue, or an issue whose job is on the line, as intake reads that one. What
needs a person is listed on the dashboard, with each correction beside the text it replaced. GitHub keeps
every earlier text of an issue under "edited".

## Orchestrator

`job` below is `node scripts/factory/job.mjs`, run from the repository root. Each call prints the
job's stage and one of these:

- `spawn`: start every agent listed, in one message and in the background, with the `agent` as
  `subagent_type`, the `model` when there is one, and the `prompt` word for word;
- `run`: run the command in the background, since the gate and the hand-over take many minutes;
- `wait`: the job waits for a person, for the reason given.

**Run.** Start `node scripts/factory/dashboard.mjs` in the background, and give the developer its
address. It exits at once when it is already running, which is fine. Then `job queue` prints a line per job, its first word saying what to do:

| Word | Do |
| --- | --- |
| `resume` | `job show <issue>` |
| `next` | `job next <issue>`: it waited, and can move on, for the reason given |
| `new` | `job create <issue>` |
| `hold`, `wait` | nothing |

Then, whenever everything a job was given has finished, `job next <issue>` moves it on. After the
gate, do this for exit 0 and for exit 1. Between these, end the turn with one line on each job that
moved. When a job stops or waits, run `job queue` again for the next one.

While any job waits, keep one `job wait` running in the background. It returns when one
can move on, as when the developer answered, resumed, ran again or dropped a job on the dashboard, a pull request conflicts, or a merged
change was deployed to the test environment: `job next <issue>` for each issue it prints, then start it again. When a test found bugs, `job queue` lists those the factory takes up as
`new`: start them in the same run, and tell the developer which, and which wait for their label.

When nothing is left to start, report: list the pull requests to review with the tokens each took, the
jobs delivered with the first paragraph of their `performance.md`, and the jobs that wait, with the reason.
Say which pull requests have comments to read. Then, while any job waits, the run stays open with its
`job wait` in the background, and ends its turn: a merged change is tested as soon as its deployment
succeeded, without the developer typing anything. The run is over when no job waits. A run closed meanwhile
loses nothing: the next one lists the job as `next`.

A merged change counts as deployed when `config.deployment.commit()` answers a commit that has it. Write that
function to answer only once the whole deployment succeeded, not as soon as the first part of it serves.

**Sync.** `sync` below is `node scripts/factory/sync.mjs`. Each call prints the agents to `spawn`, as for a
job, and what `asks` for a person; what was written goes to standard error.

1. `sync resume` in a new session, then `sync start`, with `--all` or the issues the developer named.
2. Start the agents it lists. Whenever one finishes, `sync next` writes what it answered and gives the next.

It is over when nothing is drafted: say which were corrected, and list those that need a person, with the
reason.

A **run** does this too, beside its jobs: `sync start --mine --max 5` when it begins, and
`sync start --all --mine --max 5` after the merge of a change to `docs/specs/`, the decision log or the
registry. `--mine` leaves out what is assigned to
somebody else, whose own run reads it.

**Formalize.** `formalize` below is `node scripts/factory/formalize.mjs`, and the rules are in
[`docs/desired/README.md`](../desired/README.md). A source is a chapter of a document of `config.documents`,
`<document>/<chapter>`, or a batch of desires in `config.desires`; `node scripts/factory/desired.mjs
sources` lists them. Each call prints the
agents to `spawn`, the sources `ready` for the developer, and those that `asks` for a person.

1. `formalize resume` in a new session, then `formalize start` with the sources, or `--all`.
2. Start the agents it lists. Whenever one finishes, `formalize next` gives the next: a formalizer
   writes the requirements until the script's check passes, then a checker reads them against the
   source, and the formalizer corrects what it found, for at most three rounds. One formalizer works at
   a time, since two would write the same items' files.

It is over when nothing is spawned, writing or checking. List the sources ready, and those that wait for
a person: a conflict waits for a decision issue. The developer reads what was written and commits it;
from then on, only a later source or a closed decision changes it.

**A script that refuses** exits 2 and says why.

- The agent left its file out or malformed: start it again once, adding the refusal to its prompt.
  If it is refused again, stop that job and tell the developer.
- Anything else, such as Docker not running or a busy port: stop that job and tell the developer
  what to fix. `job show <issue>` continues it afterwards.

**The developer's words.**

- A question: answer from the job's folder, `.factory/jobs/<issue>/`.
- Feedback on a job that waits, or on its pull request: pass it word for word to
  `job feedback <issue>` on standard input, and continue from what it prints. To a job in
  `needs-info` it is the answer to intake's questions, and is also posted on the issue: say so first
  when the words do not read as one.
- Approve the planned design of a job in `needs-design`: `job approve <issue>`. To change it, the
  feedback goes to `job feedback <issue>` as above, and back to the planner.
- Stop a job: `job drop <issue>`. Its branch and worktree stay.

Read an agent's file only to answer the developer. The next agent reads it, and your context has to
last the whole run.

## Where things are

| Part | Place |
| --- | --- |
| Everything specific to this repository | `factory.config.mjs`, read by `scripts/factory/config.mjs` |
| Rules of the pipeline, with no input or output | `scripts/factory/pipeline.mjs` |
| Commands on jobs, and all that reaches GitHub | `scripts/factory/job.mjs` |
| What people did and said on a pull request | `scripts/factory/pull.mjs` |
| Which commit the test environment runs | `scripts/factory/deployed.mjs`, from `config.deployment` |
| The gate, and what it reads in a diff | `scripts/factory/gate.mjs`, `scripts/factory/changes.mjs` |
| What was asked for, its sources, and its check | `scripts/factory/desired.mjs`, `scripts/factory/formalize.mjs` |
| A document's section, with the decisions on it | `scripts/factory/section.mjs`, `scripts/factory/sources.mjs` |
| Requirements and their proof | `scripts/factory/check-specs.mjs`, `scripts/factory/proof.mjs`, `scripts/factory/requirements.mjs` |
| What moved since the issue was written | `scripts/factory/issue-freshness.mjs` |
| The texts of issues: the commands, and what is kept of each | `scripts/factory/sync.mjs`, `scripts/factory/texts.mjs` |
| The services the tests need | `scripts/factory/services.mjs`, from `config.services` |
| The dashboard, its server and its page | `scripts/factory/dashboard.mjs`, `scripts/factory/dashboard/` |
| The registry's shape, and the work issue's fields | [`registry.md`](registry.md), [`issue-form.md`](issue-form.md) |
| What every agent shares | [`job.md`](agents/job.md) |
| The agents | [`intake`](agents/intake.md), [`planner`](agents/planner.md), [`builder`](agents/builder.md), [`reviewers`](agents/reviewers.md), [`verifier`](agents/verifier.md), [`analyst`](agents/analyst.md), [`tester`](agents/tester.md), [`sync`](agents/sync.md), [`formalizer`](agents/formalizer.md), [`formal checker`](agents/formal-checker.md) |
| Tokens, and the numbers of a job | `scripts/factory/tokens.mjs`, `scripts/factory/numbers.mjs` |
| What a running job's agents are doing | `scripts/factory/activity.mjs`, `scripts/factory/dashboard/activity.js` |
| What the project knows: decisions, terms, boundaries, lessons | [`knowledge.md`](knowledge.md), `scripts/factory/knowledge.mjs`, `scripts/factory/lessons.mjs` |
| What a repository has for the factory, read when it is adopted | `scripts/factory/survey.mjs` |
| Jobs, texts and worktrees, ignored by Git | `.factory/` in the main checkout |

The agents run in Claude Code, from `.claude/`, or in GitHub Copilot, from `.github/agents/` and
`.github/skills/factory/`, wherever Copilot can start a custom agent as a subagent: the pipeline depends
on subagents. The scripts do not. Each agent file of either is a pointer to its procedure here, and the
two sets name the same agents with the same descriptions.

The reviews borrow ideas, in our own words, from three MIT-licensed sets: Matt Pocock's
`improve-codebase-architecture` and `diagnosing-bugs` (architecture, reproduction), Lauren Tan's pstack
(proof by a run, blast radius, retries, judging a test by two edits), and Cursor's `thermos` (following
a finding to its end). The limits on what the factory starts by itself, and reading the review before
judging the factory, answer the questions of Matt Pocock's `software-factory`.
