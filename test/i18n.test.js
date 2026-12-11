// First-run language guess and the voice pause rule. Both are pure, so no browser is needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultLang } from '../web/src/i18n.js';

globalThis.window ??= {};
const { pauseFor } = await import('../web/src/voice.js');

test('first-run language follows the device', () => {
  assert.equal(defaultLang({ languages: ['hi-IN', 'en-IN'] }, true), 'hi', 'a phone set to Hindi reads Devanagari');
  assert.equal(defaultLang({ languages: ['ta-IN'] }, true), 'ta');
  assert.equal(defaultLang({ languages: ['en-IN', 'hi-IN'] }, true), 'hinglish', 'an English (India) phone gets Hinglish');
  assert.equal(defaultLang({ languages: ['en-US'] }, false), 'hinglish', 'a laptop gets Hinglish too');
  assert.equal(defaultLang({ language: '' }, true), 'hinglish');
});

test('a sentence that is clearly not finished gets a longer pause', () => {
  assert.ok(pauseFor('2 kilo cheeni aur') > pauseFor('500 ki sale cash'));
  assert.ok(pauseFor('Ramesh ko') > pauseFor('500 ki sale cash'));
  assert.ok(pauseFor('चीनी और') > pauseFor('500 ki sale cash'));
});

test('speech language does not follow an English screen', async () => {
  const { defaultSpeech } = await import('../web/src/i18n.js');
  assert.equal(defaultSpeech('en'), 'hi-IN', 'owners who read English still talk Hinglish');
  assert.equal(defaultSpeech('hinglish'), 'hi-IN');
  assert.equal(defaultSpeech('ta'), 'ta-IN');
});

test('a sale that ends on how they paid ends the turn fast; an amount alone is not "unfinished"', () => {
  assert.ok(pauseFor('doodh 30 cash') < pauseFor('doodh 30'));
  assert.ok(pauseFor('2 किलो चीनी, ₹110, यूपीआई।') <= 700);
  assert.ok(pauseFor('doodh 30') < pauseFor('doodh aur'));
});
