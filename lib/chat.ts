export type Turn = { role: "user" | "assistant"; content: string };
export const limits = { input: 6000, output: 12000, context: 24000, turns: 20 };

export function context(turns: Turn[], budget = limits.context): Turn[] {
  const selected: Turn[] = [];
  for (let i = turns.length - 1; i >= 0 && selected.length < limits.turns; i--) {
    const turn = turns[i];
    if (turn.content.length > budget) break;
    selected.unshift(turn);
    budget -= turn.content.length;
  }
  if (selected[0]?.role === "assistant") selected.shift();
  return selected;
}
