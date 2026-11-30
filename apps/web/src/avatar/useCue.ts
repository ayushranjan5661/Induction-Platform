/** Plays each cue once: a cue is replayed only when its `nonce` changes. */
import { useEffect, useRef } from 'react';

export function useCue<T extends { nonce: number }>(
  cue: T | null | undefined,
  play: (cue: T) => void,
): void {
  const last = useRef<number | null>(null);
  const handler = useRef(play);
  handler.current = play;
  useEffect(() => {
    if (!cue || cue.nonce === last.current) return;
    last.current = cue.nonce;
    handler.current(cue);
  }, [cue]);
}
