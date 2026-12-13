import { describe, it, expect } from 'vitest';
import { authError, authErrorKind, otpErrorText, otpMessage } from '../../src/lib/auth-errors.js';

describe('authError', () => {
  it('Supabase-ის შეცდომა # ან ? ნაწილში', () => {
    expect(authError({ hash: '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid', search: '' })).toBe(true);
    expect(authError({ hash: '', search: '?error=server_error&error_description=x' })).toBe(true);
    expect(authError({ hash: '#error_code=otp_expired', search: '?ref=0123456789' })).toBe(true);
  });
  it('საიტის შიგნით გადამისამართება: ?e=link', () => {
    expect(authError({ hash: '', search: '?e=link' })).toBe(true);
    expect(authError({ hash: '', search: '?e=other' })).toBe(false);
  });
  it('ჩვეულებრივი მისამართი შეცდომა არ არის', () => {
    for (const loc of [{ hash: '', search: '' }, { hash: '#slides', search: '?u=tester' }, { hash: '#access_token=abc&type=magiclink', search: '' }, {}, null, undefined]) {
      expect(authError(loc)).toBe(false);
    }
  });
});

describe('authErrorKind', () => {
  it('მეილის ბმული: link', () => {
    expect(authErrorKind({ hash: '#error=access_denied&error_code=otp_expired', search: '' })).toBe('link');
    expect(authErrorKind({ hash: '#error=access_denied', search: '' })).toBe('link');
    expect(authErrorKind({ hash: '', search: '?e=link' })).toBe('link');
  });
  it('Google/Discord-ის შეცდომა: provider (მაგ. Discord-ის დაუდასტურებელი ელფოსტა)', () => {
    expect(authErrorKind({ hash: '', search: '?error=server_error&error_code=unexpected_failure&error_description=Error+getting+user+email+from+external+provider' })).toBe('provider');
    expect(authErrorKind({ hash: '#error=access_denied&error_code=provider_email_needs_verification', search: '' })).toBe('provider');
    expect(authErrorKind({ hash: '', search: '?error=server_error' })).toBe('provider');
    expect(authErrorKind({ hash: '', search: '?e=provider' })).toBe('provider');
  });
  it('შეცდომის გარეშე: null', () => {
    expect(authErrorKind({ hash: '', search: '?next=%2Fdev%2F' })).toBeNull();
    expect(authErrorKind(null)).toBeNull();
  });
});

describe('ბმულის გაგზავნის პასუხი', () => {
  it('წარმატება', () => {
    expect(otpErrorText(null)).toBe('');
    expect(otpMessage(null)).toMatch(/^ბმული გამოგზავნილია\./);
    expect(otpMessage(null)).toContain('სპამ');
  });
  it('ლიმიტი (429): დაელოდოს; მისამართის შემოწმებას არ ურჩევს', () => {
    const text = otpMessage({ status: 429, code: 'over_email_send_rate_limit' });
    expect(text).toMatch(/^ბმული ვერ გაიგზავნა/);
    expect(text).toContain('დაელოდე');
    expect(text).not.toContain('შეამოწმე მისამართი');
  });
  it('სხვა შეცდომა', () => {
    for (const e of [{ status: 500 }, { status: 400, code: 'email_address_invalid' }, { message: 'network' }]) {
      expect(otpMessage(e)).toBe('ბმული ვერ გაიგზავნა. შეამოწმე მისამართი და სცადე ცოტა ხანში.');
    }
  });
});
