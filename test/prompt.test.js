import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { defaultConfig } from '../src/config.js';
import { renderSystemPrompt, SYSTEM_PROMPT_TEMPLATE } from '../src/prompt.js';

test('canonical prompt: file and renderer template match, all variables fill', () => {
  const file = readFileSync(new URL('../prompts/system-prompt.md', import.meta.url), 'utf8');
  assert.equal(SYSTEM_PROMPT_TEMPLATE, file);
  const out = renderSystemPrompt(defaultConfig);
  assert.ok(!/\{\{\w+\}\}/.test(out), 'unfilled placeholder remains');
  assert.match(out, /Bright Smile Dental/);
  assert.match(out, /AI assistant/);
  assert.match(out, /One question at a time/);
  assert.match(out, /Never repeat a question/);
  assert.match(out, /at most 5 options/);
  assert.match(out, /Shall I book your appointment/);
  assert.match(out, /Your booking is confirmed/);
});
