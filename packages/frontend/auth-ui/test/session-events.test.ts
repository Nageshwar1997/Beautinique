import { waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SESSION_CHANNEL, createSessionEvents, type SessionEvents } from '../src/index.ts';

// D-504 rule 6: the end of a session, told inside a tab and between the tabs of an app.

const made: SessionEvents[] = [];
const events = () => {
  const next = createSessionEvents();
  made.push(next);
  return next;
};
afterEach(() => {
  for (const one of made.splice(0)) one.close();
  vi.unstubAllGlobals();
});

describe('createSessionEvents', () => {
  it("tells this tab's listeners when the client ends the session, until they leave", () => {
    const tab = events();
    const first = vi.fn();
    const second = vi.fn();
    const leave = tab.onSessionEnded(first);
    tab.onSessionEnded(second);
    tab.sessionEnded();
    leave();
    tab.sessionEnded();
    expect(first).toHaveBeenCalledOnce();
    expect(second).toHaveBeenCalledTimes(2);
  });

  it('D-535: the code of the refused refresh says whether another device ended the session', () => {
    const tab = events();
    const heard = vi.fn();
    tab.onSessionEnded(heard);
    tab.sessionEnded('IDENTITY_SIGNED_OUT_ELSEWHERE');
    tab.sessionEnded('UNAUTHENTICATED');
    tab.sessionEnded();
    expect(heard.mock.calls).toEqual([
      [{ byOtherDevice: true }],
      [{ byOtherDevice: false }],
      [{ byOtherDevice: false }],
    ]);
  });

  it('D-535: the other tabs hear that another device did it, and nothing else about it', async () => {
    const here = events();
    const there = events();
    const heard = vi.fn();
    there.onSignedOutElsewhere(heard);
    const spy = new BroadcastChannel(SESSION_CHANNEL);
    const seen = vi.fn();
    spy.onmessage = (event: MessageEvent<unknown>) => {
      seen(event.data);
    };
    here.broadcastSignedOut({ byOtherDevice: true });
    here.broadcastSignedOut({ byOtherDevice: false });
    await waitFor(() => {
      expect(heard).toHaveBeenCalledTimes(2);
      expect(seen).toHaveBeenCalledTimes(2);
    });
    expect(heard.mock.calls).toEqual([[{ byOtherDevice: true }], [{ byOtherDevice: false }]]);
    expect(seen.mock.calls).toEqual([
      [{ kind: 'signedOut', byOtherDevice: true }],
      [{ kind: 'signedOut' }],
    ]);
    spy.close();
  });

  it('a sign-out reaches the other tabs, never the tab that sent it', async () => {
    const here = events();
    const there = events();
    const heard = vi.fn();
    const heardHere = vi.fn();
    there.onSignedOutElsewhere(heard);
    here.onSignedOutElsewhere(heardHere);
    here.broadcastSignedOut();
    await waitFor(() => {
      expect(heard).toHaveBeenCalledOnce();
    });
    expect(heardHere).not.toHaveBeenCalled();
  });

  it('the message carries nothing but its kind; other messages are not a sign-out', async () => {
    const tab = events();
    const heard = vi.fn();
    tab.onSignedOutElsewhere(heard);
    const spy = new BroadcastChannel(SESSION_CHANNEL);
    const seen = vi.fn();
    spy.onmessage = (event: MessageEvent<unknown>) => {
      seen(event.data);
    };
    const sender = new BroadcastChannel(SESSION_CHANNEL);
    sender.postMessage({ kind: 'other' });
    sender.postMessage('signedOut');
    sender.postMessage(null);
    sender.postMessage({ kind: 'signedOut' });
    await waitFor(() => {
      expect(heard).toHaveBeenCalledOnce();
    });
    events().broadcastSignedOut();
    await waitFor(() => {
      expect(seen).toHaveBeenLastCalledWith({ kind: 'signedOut' });
    });
    spy.close();
    sender.close();
  });

  it('close() stops it all', async () => {
    const here = events();
    const there = events();
    const heard = vi.fn();
    const ended = vi.fn();
    there.onSignedOutElsewhere(heard);
    there.onSessionEnded(ended);
    there.close();
    // A channel still open hears the message: by then a closed one that still listened would too.
    const spy = new BroadcastChannel(SESSION_CHANNEL);
    const seen = vi.fn();
    spy.onmessage = () => {
      seen();
    };
    here.broadcastSignedOut();
    there.sessionEnded();
    await waitFor(() => {
      expect(seen).toHaveBeenCalledOnce();
    });
    spy.close();
    expect(heard).not.toHaveBeenCalled();
    expect(ended).not.toHaveBeenCalled();
  });

  it('a browser without BroadcastChannel still works in its own tab', () => {
    vi.stubGlobal('BroadcastChannel', undefined);
    const tab = events();
    const ended = vi.fn();
    tab.onSessionEnded(ended);
    expect(() => {
      tab.onSignedOutElsewhere(() => undefined);
      tab.broadcastSignedOut();
    }).not.toThrow();
    tab.sessionEnded();
    expect(ended).toHaveBeenCalledOnce();
  });
});
