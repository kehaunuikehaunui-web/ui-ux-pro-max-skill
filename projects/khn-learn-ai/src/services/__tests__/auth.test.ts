import { sendPasswordReset } from '../auth';

const mockReset = jest.fn();
jest.mock('@/lib/supabase', () => ({ requireSupabase: () => ({ auth: { resetPasswordForEmail: mockReset } }) }));
jest.mock('expo-linking', () => ({ createURL: (path: string) => `khnlearnai://${path.replace(/^\//, '')}` }));

// Messages returned by Auth (GoTrue) when it throttles e-mails.
const hourlyLimit = { status: 429, code: 'over_email_send_rate_limit', message: 'email rate limit exceeded' };
const perAddressLimit = { status: 429, code: 'over_email_send_rate_limit', message: 'For security purposes, you can only request this after 42 seconds.' };

describe('sendPasswordReset', () => {
  beforeEach(() => mockReset.mockReset());

  it('sends the link back to the reset screen', async () => {
    mockReset.mockResolvedValue({ error: null });
    await expect(sendPasswordReset('  camille@example.com ')).resolves.toBeUndefined();
    expect(mockReset).toHaveBeenCalledWith('camille@example.com', { redirectTo: 'khnlearnai://reset-password' });
  });

  it('says so when the project has reached its e-mail limit (no e-mail will arrive)', async () => {
    mockReset.mockResolvedValue({ error: hourlyLimit });
    await expect(sendPasswordReset('camille@example.com')).rejects.toEqual(expect.objectContaining({ code: 'email_rate_limited' }));
  });

  it('answers like a success otherwise, so the screen never reveals whether an account exists', async () => {
    // Auth only applies the per-address delay to existing accounts: reporting it would leak them.
    for (const error of [perAddressLimit, { status: 400, message: 'Unable to process request' }]) {
      mockReset.mockResolvedValue({ error });
      await expect(sendPasswordReset('camille@example.com')).resolves.toBeUndefined();
    }
  });
});
