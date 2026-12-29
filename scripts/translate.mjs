// Run from the repository root with Node 22+. Only missing static UI copy is submitted.
import { readFileSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

try { process.loadEnvFile(); } catch { /* The environment can supply the key. */ }
const key = process.env.SARVAM_API_KEY;
if (!key) throw new Error('Set SARVAM_API_KEY in the root .env.');
const path = new URL('../mobile/src/translations.json', import.meta.url);
const copy = JSON.parse(readFileSync(path, 'utf8'));
const save = () => writeFileSync(path, JSON.stringify(copy, null, 2) + '\n');

async function translate(input, target, retry = true) {
  const response = await fetch('https://api.sarvam.ai/translate', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30000),
    headers: { 'api-subscription-key': key, 'content-type': 'application/json' },
    body: JSON.stringify({
      model: 'mayura:v1', input, source_language_code: 'en-IN',
      target_language_code: target + '-IN', numerals_format: 'international',
    }),
  });
  if (response.status === 429 && retry) {
    await sleep(15000);
    return translate(input, target, false);
  }
  if (!response.ok) throw new Error('Mayura returned HTTP ' + response.status);
  const { translated_text } = await response.json();
  if (!translated_text?.trim()) throw new Error('Missing Mayura translation.');
  return translated_text.trim();
}

for (const target of ['hi', 'te']) {
  // Numbered lines save calls. Never assign a translation to a mismatched key.
  const missing = Object.keys(copy).filter(text => !copy[text][target] && !text.includes('{'));
  while (missing.length) {
    const batch = [];
    let length = 0;
    while (missing.length && length + missing[0].length + 8 <= 960) {
      const text = missing.shift();
      batch.push(text);
      length += text.length + 8;
    }
    if (!batch.length) throw new Error('Shorten the UI message to fit the Mayura limit.');
    const result = await translate(batch.map((text, i) => (1001 + i) + '. ' + text).join('\n'), target);
    const lines = result.split(/\b(10\d{2})\s*[.।:)]\s*/);
    for (let i = 1; i < lines.length; i += 2) {
      const index = Number(lines[i]) - 1001;
      const text = lines[i + 1].trim();
      if (batch[index] && text && !/\b10\d{2}\b/.test(text)) copy[batch[index]][target] = text;
    }
    save();
  }
  console.log(target, Object.values(copy).filter(row => !row[target]).length, 'entries need review.');
}
