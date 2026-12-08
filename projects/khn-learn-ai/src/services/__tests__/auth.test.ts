import { signUp, sendPasswordReset } from '../auth';

const mockReset = jest.fn();
const mockSignUp = jest.fn();
jest.mock('@/lib/supabase', () => ({
  requireSupabase: () => ({ auth: { resetPasswordForEmail: mockReset, signUp: mockSignUp } }),
}));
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

describe('signUp', () => {
  const input = { displayName: ' Camille ', email: ' camille@example.com ', password: 'Motdepasse1', birthYear: 1990, locale: 'fr' as const };
  // Errors returned by Auth (GoTrue) on a hosted project without custom SMTP.
  const notAuthorized = { status: 400, code: 'email_address_not_authorized', message: 'Email address not authorized.' };
  const invalidAddress = { status: 400, code: 'email_address_invalid', message: 'Email address "camille@example.com" is invalid' };

  beforeEach(() => mockSignUp.mockReset());

  it('asks for the e-mail confirmation when Auth returns no session', async () => {
    mockSignUp.mockResolvedValue({ data: { user: { id: 'u1' }, session: null }, error: null });
    await expect(signUp(input)).resolves.toEqual({ needsConfirmation: true });
    expect(mockSignUp).toHaveBeenCalledWith({
      email: 'camille@example.com',
      password: 'Motdepasse1',
      options: { data: { display_name: 'Camille', birth_year: 1990, locale: 'fr' } },
    });
  });

  it('explains that the server cannot e-mail this address yet (no custom SMTP)', async () => {
    mockSignUp.mockResolvedValue({ data: { user: null, session: null }, error: notAuthorized });
    await expect(signUp(input)).rejects.toEqual(expect.objectContaining({ code: 'email_delivery_unavailable' }));
  });

  it('reports the e-mail limit and a refused address with their own messages', async () => {
    mockSignUp.mockResolvedValue({ data: { user: null, session: null }, error: hourlyLimit });
    await expect(signUp(input)).rejects.toEqual(expect.objectContaining({ code: 'email_rate_limited' }));
    mockSignUp.mockResolvedValue({ data: { user: null, session: null }, error: invalidAddress });
    await expect(signUp(input)).rejects.toEqual(expect.objectContaining({ code: 'email_invalid' }));
  });

  it('keeps the under-15 refusal and a generic failure for anything else', async () => {
    mockSignUp.mockResolvedValue({ data: { user: null, session: null }, error: { status: 500, message: 'Database error saving new user' } });
    await expect(signUp(input)).rejects.toEqual(expect.objectContaining({ code: 'account_holder_too_young' }));
    mockSignUp.mockResolvedValue({ data: { user: null, session: null }, error: { status: 422, code: 'signup_disabled', message: 'Signups not allowed for this instance' } });
    await expect(signUp(input)).rejects.toEqual(expect.objectContaining({ code: 'sign_up_failed' }));
  });
});
