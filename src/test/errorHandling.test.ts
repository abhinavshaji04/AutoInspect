import { describe, expect, it } from 'vitest';
import { FirebaseError } from 'firebase/app';
import { getFriendlyErrorMessage } from '../utils/errorHandling';

describe('getFriendlyErrorMessage', () => {
  it('maps Firebase auth error codes cleanly', () => {
    const err = new FirebaseError('auth/invalid-credential', 'raw error');
    expect(getFriendlyErrorMessage(err)).toBe('Invalid email or password.');

    const disabled = new FirebaseError('auth/user-disabled', 'disabled');
    expect(getFriendlyErrorMessage(disabled)).toContain('deactivated');
  });

  it('falls back to Error.message for standard errors', () => {
    expect(getFriendlyErrorMessage(new Error('Duplicate VIN detected'))).toBe('Duplicate VIN detected');
  });
});

