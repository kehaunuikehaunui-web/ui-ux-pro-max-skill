import type { ParentalControls } from '@/db/types';

import { assistantAccess, toolAccess, uploadsAllowed } from '../assistants';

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

describe('toolAccess', () => {
  const child = { isGuest: false, isChild: true };

  it('course creation follows its own parental switch, not the allow-list', () => {
    const agents = ['creator', 'exam', 'teacher'] as const;
    expect(toolAccess({ ...child, assistants: [...agents], feature: 'course', controls })).toBe('feature_disabled');
    expect(toolAccess({ ...child, assistants: [...agents], feature: 'course', controls: { ...controls, courseGenerationEnabled: true } })).toBe('ok');
  });

  it('any agent switched off by an administrator disables the tool', () => {
    expect(toolAccess({ isGuest: false, isChild: false, assistants: ['creator', 'exam'], controls: null, status: { exam: false } })).toBe('disabled');
  });

  it('uploads need the parental permission', () => {
    expect(toolAccess({ ...child, assistants: ['teacher'], feature: 'upload', controls })).toBe('feature_disabled');
    expect(toolAccess({ ...child, assistants: ['teacher'], feature: 'upload', controls: { ...controls, imageUploadEnabled: true } })).toBe('ok');
    expect(toolAccess({ isGuest: false, isChild: false, assistants: ['teacher'], feature: 'upload', controls: null })).toBe('ok');
  });

  it('every assistant of the tool must be allowed for a child', () => {
    expect(toolAccess({ ...child, assistants: ['teacher', 'language'], controls })).toBe('not_allowed');
  });
});
