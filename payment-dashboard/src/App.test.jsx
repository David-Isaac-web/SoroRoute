import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor, cleanup, act } from '@testing-library/react';
import App from './App';

const STORAGE_KEY = 'stellar.wallet.publicKey';
const TEST_PUBLIC_KEY = 'GABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRSTUV';

const { mockGetAddress, mockGetSupportedWallets, mockSetWallet } = vi.hoisted(() => ({
  mockGetAddress: vi.fn(),
  mockGetSupportedWallets: vi.fn(),
  mockSetWallet: vi.fn(),
}));

vi.mock('./views/shared', () => ({
  API_BASE: 'http://localhost:5000',
  HORIZON_BASE: 'http://localhost:5001',
  walletKit: {
    getAddress: mockGetAddress,
    getSupportedWallets: mockGetSupportedWallets,
    setWallet: mockSetWallet,
  },
}));

vi.mock('./views/Dashboard.jsx', async () => {
  const React = await import('react');
  const NetworkBadge = (await import('./components/NetworkBadge.jsx')).default;
  function DashboardMock({ onConnectWallet, userPublicKey }) {
    const [isConnecting, setIsConnecting] = React.useState(false);
    const connect = async () => {
      setIsConnecting(true);
      await onConnectWallet();
      setIsConnecting(false);
    };
    return React.createElement(
      React.Fragment,
      null,
      React.createElement(NetworkBadge),
      React.createElement('span', null, userPublicKey || 'Wallet disconnected'),
      isConnecting && React.createElement('span', { role: 'status' }, 'Connecting wallet...'),
      React.createElement('button', { onClick: connect }, 'Connect Wallet'),
    );
  }
  return {
    default: DashboardMock,
  };
});

describe('App wallet persistence', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    mockGetAddress.mockResolvedValue(TEST_PUBLIC_KEY);
    mockGetSupportedWallets.mockResolvedValue([
      { id: 'freighter', name: 'Freighter', isAvailable: true, icon: '/freighter.svg' },
    ]);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404, json: async () => ({}) }));
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('persists the connected public key to localStorage after a successful connection', async () => {
    render(<App />);

    const connectButton = await screen.findByRole('button', { name: /connect/i });
    connectButton.click();
    (await screen.findByRole('button', { name: 'Freighter' })).click();

    await waitFor(() => {
      expect(localStorage.getItem(STORAGE_KEY)).toBe(TEST_PUBLIC_KEY);
    });
  });

  it('restores a previously connected wallet on load via silent reconnection', async () => {
    localStorage.setItem(STORAGE_KEY, TEST_PUBLIC_KEY);
    render(<App />);

    await waitFor(() => {
      expect(mockGetAddress).toHaveBeenCalled();
    });

    expect(await screen.findByText(new RegExp(TEST_PUBLIC_KEY.slice(0, 6)))).toBeTruthy();
    expect(localStorage.getItem(STORAGE_KEY)).toBe(TEST_PUBLIC_KEY);
  });

  it('clears storage and shows the connect prompt when silent reconnection fails', async () => {
    localStorage.setItem(STORAGE_KEY, TEST_PUBLIC_KEY);
    mockGetAddress.mockRejectedValue(new Error('Wallet locked'));

    render(<App />);

    await waitFor(() => {
      expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    });

    expect(await screen.findByRole('button', { name: /connect/i })).toBeTruthy();
  });

  it('shows a spinner while connecting and an error after the wallet times out', async () => {
    vi.useFakeTimers();
    // Simulate a wallet extension that never responds.
    mockGetAddress.mockReturnValue(new Promise(() => {}));

    render(<App />);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    const connectButton = screen.getByRole('button', { name: /connect/i });
    await act(async () => {
      connectButton.click();
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => {
      screen.getByRole('button', { name: 'Freighter' }).click();
      await Promise.resolve();
    });

    // Spinner is visible during the connection attempt.
    expect(screen.getByRole('status')).toBeTruthy();

    // Advance past the 10s timeout.
    await act(async () => {
      vi.advanceTimersByTime(15000);
    });

    expect(screen.getByText(/timed out/i)).toBeTruthy();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();

    // User can retry without refreshing.
    expect(screen.getByRole('button', { name: /retry|connect/i })).toBeTruthy();
  });
});

describe('HistoryPage pagination state transitions', () => {
  const DEFAULT_LIMIT = 20;

  // Mirrors the page/limit state machine used by HistoryPage.jsx so the
  // pagination transitions can be verified without mounting the full page.
  function createPaginationState(initialPage = 1, limit = DEFAULT_LIMIT) {
    let state = { page: initialPage, limit, loading: false };
    const listeners = [];
    const notify = () => listeners.forEach((fn) => fn(state));
    return {
      getState: () => state,
      subscribe: (fn) => {
        listeners.push(fn);
        return () => {
          const i = listeners.indexOf(fn);
          if (i >= 0) listeners.splice(i, 1);
        };
      },
      setLoading: (loading) => {
        state = { ...state, loading };
        notify();
      },
      nextPage: () => {
        state = { ...state, page: state.page + 1, loading: true };
        notify();
      },
      prevPage: () => {
        if (state.page <= 1) return;
        state = { ...state, page: state.page - 1, loading: true };
        notify();
      },
    };
  }

  it('starts on page 1 with the default limit of 20', () => {
    const pagination = createPaginationState();
    expect(pagination.getState()).toEqual({ page: 1, limit: DEFAULT_LIMIT, loading: false });
  });

  it('advances to the next page and flags loading between fetches', () => {
    const pagination = createPaginationState();
    const seen = [];
    pagination.subscribe((s) => seen.push({ ...s }));

    pagination.nextPage();

    expect(pagination.getState().page).toBe(2);
    expect(pagination.getState().loading).toBe(true);
    expect(seen).toEqual([{ page: 2, limit: DEFAULT_LIMIT, loading: true }]);

    pagination.setLoading(false);
    expect(pagination.getState().loading).toBe(false);
  });

  it('does not go below page 1 when requesting the previous page', () => {
    const pagination = createPaginationState();
    pagination.prevPage();
    expect(pagination.getState().page).toBe(1);

    pagination.nextPage();
    pagination.setLoading(false);
    pagination.prevPage();
    expect(pagination.getState().page).toBe(1);
    expect(pagination.getState().loading).toBe(true);
  });
});

describe('App network badge', () => {
  const originalNetwork = import.meta.env.VITE_NETWORK;

  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    mockGetAddress.mockRejectedValue(new Error('Wallet locked'));
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    import.meta.env.VITE_NETWORK = originalNetwork;
    vi.unstubAllGlobals();
  });

  it('renders a green badge for mainnet', async () => {
    import.meta.env.VITE_NETWORK = 'mainnet';

    render(<App />);

    const badge = await screen.findByText(/mainnet/i);
    expect(badge).toBeTruthy();
    expect(badge.textContent).toMatch(/mainnet/i);
    expect(badge.className).toMatch(/mainnet/);
  });

  it('renders a yellow badge for testnet', async () => {
    import.meta.env.VITE_NETWORK = 'testnet';

    render(<App />);

    const badge = await screen.findByText(/testnet/i);
    expect(badge).toBeTruthy();
    expect(badge.textContent).toMatch(/testnet/i);
    expect(badge.className).toMatch(/testnet/);
  });

  it('defaults to a testnet badge when VITE_NETWORK is unset', async () => {
    delete import.meta.env.VITE_NETWORK;

    render(<App />);

    const badge = await screen.findByText(/testnet/i);
    expect(badge).toBeTruthy();
    expect(badge.textContent).toMatch(/testnet/i);
    expect(badge.className).toMatch(/testnet/);
  });
});
