import { render, act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLatencyTracker } from './useLatencyTracker';

describe('useLatencyTracker', () => {
  const mockFetch = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    mockFetch.mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', mockFetch);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function TestComponent() {
    useLatencyTracker();
    return null;
  }

  it('clears the polling interval on unmount and does not fire callbacks afterwards', async () => {
    const { unmount } = render(<TestComponent />);

    // Allow any initial effect-triggered fetch to settle.
    await act(async () => {
      vi.advanceTimersByTime(0);
    });

    const callsBeforeUnmount = mockFetch.mock.calls.length;

    unmount();

    // Advance timers well past the 30s polling interval.
    await act(async () => {
      vi.advanceTimersByTime(120000);
    });

    expect(mockFetch.mock.calls.length).toBe(callsBeforeUnmount);
  });

  it('does not update state after unmount (no React warnings)', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const { unmount } = render(<TestComponent />);

    await act(async () => {
      vi.advanceTimersByTime(0);
    });

    unmount();

    await act(async () => {
      vi.advanceTimersByTime(120000);
    });

    const stateUpdateWarnings = consoleErrorSpy.mock.calls.filter((call) =>
      String(call[0]).includes('unmounted component')
    );
    expect(stateUpdateWarnings).toHaveLength(0);

    consoleErrorSpy.mockRestore();
  });
});
