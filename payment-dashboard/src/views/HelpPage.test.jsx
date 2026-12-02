import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import HelpPage from './HelpPage';

vi.mock('@creit.tech/stellar-wallets-kit', () => {
  class Stub {}
  return {
    StellarWalletsKit: Stub,
    WalletNetwork: { TESTNET: 'TESTNET' },
    FreighterModule: Stub,
    xBullModule: Stub,
    AlbedoModule: Stub,
    LobstrModule: Stub,
  };
});

const mockFaqItems = [
  { question: 'What are the fees?', answer: 'Fees are 1% per transaction.' },
  { question: 'How do I reset my password?', answer: 'Use the forgot password link.' },
  { question: 'How do I contact support?', answer: 'Email support@example.com.' },
];

describe('HelpPage', () => {
  const renderPage = () => render(
    <HelpPage
      onDisconnectWallet={() => {}}
      onDashboardClick={() => {}}
      onAnalyticsClick={() => {}}
      onHistoryClick={() => {}}
      onRegisterClick={() => {}}
      canRegister={false}
    />,
  );

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('renders all FAQ items fetched from /faq.json', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(mockFaqItems),
    }));

    renderPage();

    await waitFor(() => {
      expect(screen.getByText('What are the fees?')).toBeInTheDocument();
    });

    mockFaqItems.forEach((item) => {
      expect(screen.getByText(item.question)).toBeInTheDocument();
      expect(screen.getByText(item.answer)).toBeInTheDocument();
    });

    expect(globalThis.fetch).toHaveBeenCalledWith('/faq.json');
  });

  it('shows a loading state while the fetch is in progress', () => {
    let resolveFetch = () => {};
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(
      new Promise((resolve) => {
        resolveFetch = () => resolve({
          ok: true,
          json: () => Promise.resolve(mockFaqItems),
        });
      })
    ));

    renderPage();

    expect(screen.getByText(/loading/i)).toBeInTheDocument();

    resolveFetch();
  });

  it('shows an error state when the fetch fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Network error')));

    renderPage();

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/unable to load help content/i);
    });
  });
});
