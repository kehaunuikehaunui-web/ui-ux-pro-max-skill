import type { ParentalControls } from '@/db/types';

import { assistantAccess, uploadsAllowed } from '../assistants';

const controls: ParentalControls = {
  learnerId: 'l1',
  aiEnabled: true,
  allowedAssistants: ['teacher', 'math'],
  dailyAiMessages: 30,
  courseGenerationEnabled: false,
  imageUploadEnabled: false,
  dailyMinutesLimit: null,
  updatedAt: '2026-01-01T00:00:00Z',
};

describe('assistantAccess', () => {
  it('requires an account', () => {
    expect(assistantAccess({ id: 'teacher', isGuest: true, isChild: false, controls: null })).toBe('guest');
  });

  it('respects an administrator switch-off', () => {
    expect(assistantAccess({ id: 'teacher', isGuest: false, isChild: false, controls: null, enabledOnServer: false })).toBe('disabled');
    expect(assistantAccess({ id: 'teacher', isGuest: false, isChild: false, controls: null, enabledOnServer: undefined })).toBe('ok');
  });

  it('fails closed for a child without parental controls', () => {
    expect(assistantAccess({ id: 'teacher', isGuest: false, isChild: true, controls: null })).toBe('ai_disabled');
    expect(assistantAccess({ id: 'teacher', isGuest: false, isChild: true, controls: { ...controls, aiEnabled: false } })).toBe('ai_disabled');
  });

  it('applies the parent allow-list to children only', () => {
    expect(assistantAccess({ id: 'math', isGuest: false, isChild: true, controls })).toBe('ok');
    expect(assistantAccess({ id: 'coding', isGuest: false, isChild: true, controls })).toBe('not_allowed');
    expect(assistantAccess({ id: 'coding', isGuest: false, isChild: false, controls })).toBe('ok');
  });
});

describe('uploadsAllowed', () => {
  it('follows the parent setting for children', () => {
    expect(uploadsAllowed(false, null)).toBe(true);
    expect(uploadsAllowed(true, null)).toBe(false);
    expect(uploadsAllowed(true, controls)).toBe(false);
    expect(uploadsAllowed(true, { ...controls, imageUploadEnabled: true })).toBe(true);
  });
});
