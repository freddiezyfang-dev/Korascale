import { describe, expect, it } from 'vitest';
import { initialReferrer } from './referrals';

describe('approved public referral origins', () => {
  it.each([
    ['chat.openai.com', 'chatgpt.com'], ['chatgpt.com', 'chatgpt.com'],
    ['www.perplexity.ai', 'perplexity.ai'], ['claude.ai', 'claude.ai'],
    ['gemini.google.com', 'gemini.google.com'], ['copilot.microsoft.com', 'copilot.microsoft.com'],
    ['www.google.co.jp', 'google.co.jp'], ['google.com.hk', 'google.com.hk'], ['www.google.fr', 'google.fr'],
    ['google.co.uk', 'google.co.uk'], ['r.search.yahoo.com', 'search.yahoo.com'], ['search.yahoo.co.jp', 'search.yahoo.co.jp'],
    ['search.naver.com', 'search.naver.com'], ['yandex.ru', 'yandex.ru'], ['duckduckgo.com', 'duckduckgo.com'],
    ['www.reddit.com', 'reddit.com'], ['www.tripadvisor.com', 'tripadvisor.com'], ['www.youtube.com', 'youtube.com'],
    ['www.pinterest.com', 'pinterest.com'], ['t.co', 'x.com'], ['l.threads.net', 'threads.com'],
    ['www.facebook.com', 'facebook.com'], ['l.instagram.com', 'instagram.com'],
  ])('%s becomes %s with no visitor-controlled components', (host, source) => {
    expect(initialReferrer('https://' + host + '/patient/private?email=test%40example.org#passport')).toBe('https://' + source + '/');
  });

  it.each(['https://tenant.google.com', 'https://google.invalid', 'https://google.co.uk.example.org/',
    'https://fakechatgpt.com/', 'https://user.claude.ai', 'https://mail.yahoo.com',
    'https://google.com@evil.org', 'https://user:secret@google.com/',
    'https://google.com:9999/', 'ftp://google.com/', 'android-app://com.reddit.frontpage/', '', 'malformed',
  ])('omits unapproved or non-web source %s', raw => expect(initialReferrer(raw)).toBe(''));

  it('requires separate, exact approval of each public partner host', () => {
    expect(initialReferrer('https://www.sungrowpower.com/en/summit?invite=personal')).toBe('https://www.sungrowpower.com/');
    for (const host of ['sungrowpower.com', 'support.sungrowpower.com', 'www.sungrowpower.com.example.org']) {
      expect(initialReferrer('https://' + host)).toBe('');
    }
  });
});
