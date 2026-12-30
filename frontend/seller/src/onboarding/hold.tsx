import { LeaveGuard } from '@beautinique/frontend-auth-ui';
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

// What a page would lose if it were left now. A router asks one question at a time, and a page has a
// form and several fields of files, so they all tell the page, and the page asks.

/** A file that is on its way, or a form that is not saved. */
export type Hold = 'file' | 'form';

const HoldContext = createContext<(id: string, hold: Hold | null) => void>(() => undefined);

const WORDS: Readonly<Record<Hold, { title: string; stay: string; lost: string }>> = Object.freeze({
  file: {
    title: 'A file is still on its way',
    stay: 'Wait for it',
    lost: 'If you leave now, the file is not added.',
  },
  form: {
    title: 'Leave without saving?',
    stay: 'Stay here',
    lost: 'What you wrote on this page is not saved yet.',
  },
});

export function HoldProvider({ children }: { children: ReactNode }) {
  const [holds, setHolds] = useState<ReadonlyMap<string, Hold>>(() => new Map());
  const tell = useMemo(
    () => (id: string, hold: Hold | null) => {
      setHolds((now) => {
        if ((now.get(id) ?? null) === hold) return now;
        const next = new Map(now);
        if (hold === null) next.delete(id);
        else next.set(id, hold);
        return next;
      });
    },
    [],
  );
  const all = new Set(holds.values());
  const words = all.has('file') ? WORDS.file : all.has('form') ? WORDS.form : null;
  return (
    <HoldContext value={tell}>
      {children}
      {words === null ? null : (
        <LeaveGuard title={words.title} stay={words.stay}>
          {words.lost}
        </LeaveGuard>
      )}
    </HoldContext>
  );
}

/** Tells the page that leaving it now loses something; null while it does not. */
export function useHold(hold: Hold | null) {
  const tell = useContext(HoldContext);
  const id = useId();
  useEffect(() => {
    tell(id, hold);
    return () => {
      tell(id, null);
    };
  }, [tell, id, hold]);
}
