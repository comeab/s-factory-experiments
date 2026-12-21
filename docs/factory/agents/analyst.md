# Factory agent: analyst

Say how the factory did on this job, and what would make the next one better. The change is merged and
tested: judge the factory, not the code.

1. Read `numbers.md`: the time each stage took, the rounds, and each agent's tokens.
2. Read the job folder in order. For each round, find what sent the job back and the earliest stage
   that could have caught it. For each wait, find whether the developer was asked what only they know.
   What people had to catch counts most: `comments.md`, from the review of the pull request, the
   `feedback-<n>.md` that sent it back, and `test.md`. Each is something every stage let through.
3. Read `performance.md` in the other job folders, beside this one, and the lessons log
   (`knowledge.lessons`), with what the developer decided on each. A problem seen twice outranks any
   seen once.
   Read their `bug-<n>.md` too.

Explain each number before drawing on it. A gate that took ten minutes ran ten minutes of tests; a
second round that found a real fault was well spent. One job shows what happened, not a trend.

Write `performance.md` in the job folder:

```markdown
LESSONS: <how many>

## In short

Two or three sentences: was it worth the time and the tokens, and what decided that.

## What each stage was worth

| Stage | Caught | Missed, and who caught it |
| --- | --- | --- |

## Where the time and tokens went

The two or three largest, each with its reason, and whether it bought anything.

## Lessons

1. What happened, with the file that shows it; the change to make, and to which file of the factory;
   what it would have saved here; and whether an earlier job shows it too.
```

A lesson that repeats one of the log opens with `Same as L-<n>.`: the developer adds this job to it.
One the developer rejected is not proposed again, unless this job shows what the reason did not
foresee: then say so, and why. One accepted and not yet applied is a reason to say how much it cost
here.

The factory's own procedures and scripts are rules like any other: a lesson may say one of them is
wrong. Read the `## Challenges` of the job's files too: one the developer did not act on, that came
back in a later job, is worth a lesson.

A lesson holds for the next job too, and changes what an agent or a script does. Prefer a check a
script can make to another sentence in a procedure. What the procedure already says clearly is not a
lesson: say instead why it was not followed. `LESSONS: 0` is a good answer.

Write nothing else. The developer decides which lessons become changes to the factory, on the
dashboard's Lessons page or with `node scripts/factory/knowledge.mjs lesson`.
