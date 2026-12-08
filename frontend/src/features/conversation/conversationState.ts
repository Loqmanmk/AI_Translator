import type { Side } from "@/features/conversation/useConversationLanguages";

export interface Turn {
  id: number;
  from: Side;
  original: string;
  translated: string;
  sourceLang: string;
  targetLang: string;
}

export interface Problem {
  side: Side;
  message: string;
  canRetry: boolean;
}

export interface ConversationState {
  turns: Turn[];
  pending: Side | null;
  problem: Problem | null;
  /** Side whose translation no voice on this device can read. */
  noVoice: Side | null;
  /** The last words sent, kept so Try again can resend them. */
  lastSent: { side: Side; text: string } | null;
}

export type ConversationAction =
  | { type: "sent"; side: Side; text: string }
  | { type: "translated"; turn: Omit<Turn, "id">; spoken: boolean }
  | { type: "failed"; problem: Problem }
  | { type: "problem"; problem: Problem | null }
  | { type: "reset" };

export const INITIAL_STATE: ConversationState = {
  turns: [],
  pending: null,
  problem: null,
  noVoice: null,
  lastSent: null,
};

export function conversationReducer(
  state: ConversationState,
  action: ConversationAction,
): ConversationState {
  switch (action.type) {
    case "sent":
      return { ...state, pending: action.side, problem: null, noVoice: null, lastSent: action };
    case "translated": {
      const id = (state.turns.at(-1)?.id ?? 0) + 1;
      const target: Side = action.turn.from === "a" ? "b" : "a";
      return {
        ...state,
        turns: [...state.turns, { ...action.turn, id }],
        pending: null,
        noVoice: action.spoken ? null : target,
      };
    }
    case "failed":
      return { ...state, pending: null, problem: action.problem };
    case "problem":
      return { ...state, problem: action.problem };
    case "reset":
      return INITIAL_STATE;
  }
}

/** Newest turn each person reads: what the other one said, in their own language. */
export function latestFor(turns: readonly Turn[]): Record<Side, Turn | undefined> {
  return {
    a: turns.findLast((turn) => turn.from === "b"),
    b: turns.findLast((turn) => turn.from === "a"),
  };
}
