// An agent's questions to the developer, read as choices: numbered questions, each with the answers it
// offers as `-` items under it, the one it recommends marked. Nothing here touches the page, so the
// factory's tests read it too.
//
//   1. Should a partial refund show as its own line?
//      - **Recommended:** its own line, under the order's total: the total stays what was paid.
//      - a new total: the order shows what it costs now.

const NUMBERED = /^(\d+)\.\s+(.*)$/;
const OPTION = /^\s+[-*]\s+(.*)$/;
const RECOMMENDED = /^\*\*Recommended[:.]?\*\*[:.]?\s*|\s*\(recommended\)\s*$/i;

/** [{ number, text, options: [{ text, recommended }] }], in the order asked. */
export function questionsIn(markdown) {
  const questions = [];
  for (const line of (markdown ?? "").split(/\r?\n/)) {
    const numbered = NUMBERED.exec(line);
    const option = OPTION.exec(line);
    const last = questions.at(-1);
    if (numbered) {
      questions.push({ number: Number(numbered[1]), text: numbered[2].trim(), options: [] });
    } else if (option && last) {
      const text = option[1].replace(RECOMMENDED, "").trim();
      last.options.push({ text, recommended: RECOMMENDED.test(option[1]) });
    } else if (line.trim() && last && last.options.length === 0) {
      last.text = `${last.text} ${line.trim()}`;
    }
  }
  return questions;
}

/** Whether the questions offer any answer to choose. */
export const offersChoices = (questions) => questions.some(({ options }) => options.length > 0);

const lineOf = (number) => new RegExp(`^${number}\\.\\s`);

/** The answer's line for a question, or null. */
export function chosen(draft, number) {
  const line = (draft ?? "").split("\n").find((one) => lineOf(number).test(one));
  return line ? line.replace(lineOf(number), "") : null;
}

/**
 * The draft with `text` as the answer to question `number`: its line replaced, or added among the
 * numbered lines in order. Whatever else the developer typed stays.
 */
export function choose(draft, number, text) {
  const lines = (draft ?? "").split("\n").filter((line, index, all) => line || index < all.length - 1);
  const answer = `${number}. ${text}`;
  const at = lines.findIndex((line) => lineOf(number).test(line));
  if (at >= 0) {
    lines[at] = answer;
    return lines.join("\n");
  }
  const after = lines.findIndex((line) => Number(NUMBERED.exec(line)?.[1]) > number);
  if (after >= 0) lines.splice(after, 0, answer);
  else {
    const lastNumbered = lines.findLastIndex((line) => NUMBERED.test(line));
    lines.splice(lastNumbered + 1, 0, answer);
  }
  return lines.join("\n").replace(/^\n+/, "");
}

/** The draft with every recommended answer chosen, where the developer chose nothing yet. */
export function chooseRecommended(draft, questions) {
  return questions.reduce((text, { number, options }) => {
    const recommended = options.find((option) => option.recommended);
    return recommended && chosen(text, number) === null
      ? choose(text, number, recommended.text)
      : text;
  }, draft ?? "");
}
