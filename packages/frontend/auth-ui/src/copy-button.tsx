import { Button, type ButtonProps } from '@beautinique/frontend-components';
import { CheckIcon, CopyIcon } from '@beautinique/frontend-icons';
import { useEffect, useState, type RefObject } from 'react';

export interface CopyButtonProps extends Omit<ButtonProps, 'onPress' | 'children' | 'startIcon'> {
  /** What goes to the clipboard. */
  text: string;
  /** The button's label, such as "Copy key". */
  label: string;
  /** Said once it is copied, such as "Key copied". */
  copiedLabel: string;
  /** Without a clipboard, this is selected to copy by hand. */
  target: RefObject<HTMLElement | null>;
}

/** A button that copies, says so for two seconds, and selects the text when it cannot. */
export function CopyButton({ text, label, copiedLabel, target, ...button }: CopyButtonProps) {
  const [state, setState] = useState<'idle' | 'copied' | 'selected'>('idle');
  useEffect(() => {
    if (state !== 'copied') return;
    const timer = window.setTimeout(() => {
      setState('idle');
    }, 2000);
    return () => {
      window.clearTimeout(timer);
    };
  }, [state]);
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        {...button}
        startIcon={state === 'copied' ? <CheckIcon size={16} /> : <CopyIcon size={16} />}
        onPress={() => {
          navigator.clipboard.writeText(text).then(
            () => {
              setState('copied');
            },
            () => {
              // No clipboard (an old browser, a policy): the text is selected to copy by hand.
              const node = target.current;
              const selection = window.getSelection();
              if (node !== null && selection !== null) selection.selectAllChildren(node);
              setState('selected');
            },
          );
        }}
      >
        {state === 'copied' ? copiedLabel : label}
      </Button>
      <span role="status" className="sr-only">
        {state === 'copied' ? copiedLabel : state === 'selected' ? 'Selected. Copy it.' : ''}
      </span>
    </>
  );
}
