import { describe, expect, it } from 'vitest';
import { locales, messages } from './i18n.ts';

describe('messages', () => {
  it.each(locales)('has a non-empty text for every key in %s', (locale) => {
    expect(Object.keys(messages[locale]).sort()).toEqual(Object.keys(messages.az).sort());
    for (const text of Object.values(messages[locale])) expect(text.trim()).not.toBe('');
  });
});
