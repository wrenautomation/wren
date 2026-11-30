/**
 * A page hands the side chat a turn (designs/2026-11-05-variants.md, option A). One store, no
 * provider: the panel sits outside the page's tree and may be unmounted when the page speaks.
 */
import { useSyncExternalStore } from "react";

export interface Hand {
  id: number;
  text: string;
  /** Typed into the box, not sent: the person reads it, edits it and sends. */
  draft?: boolean | undefined;
}

let hand: Hand | null = null;
let n = 0;
const subs = new Set<() => void>();
const tell = () => {
  for (const f of subs) f();
};
const sub = (f: () => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};

/** Open the chat and hand it `text`: sent as the person's turn, or typed only (`draft`). A second hand-off replaces one not yet taken. */
export function handToChat(text: string, { draft }: { draft?: boolean } = {}): void {
  hand = { id: ++n, text, draft };
  tell();
}

/** The chat took the turn: the hand-off is spent. */
export function takeHand(id: number): void {
  if (hand?.id !== id) return;
  hand = null;
  tell();
}

export const useHand = (): Hand | null =>
  useSyncExternalStore(
    sub,
    () => hand,
    () => null,
  );
