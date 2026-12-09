import { readFile, writeFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { resolve } from 'node:path';

if (!process.argv[2]) {
  throw new Error('Usage: node skirmish/build.mjs path/to/Last-Causeway.html');
}

const inputs = [
  '../src/sim/rng.ts',
  'maps.ts',
  'combat-input.ts',
  'classes.ts',
  'items.ts',
  'progression.ts',
  'specializations.ts',
  'timed-effects.ts',
  'abilities.ts',
  'match.ts',
  'campaign.ts',
  'combat-art.ts',
  'target-portrait.ts',
  'battlefield.ts',
  'client.ts',
];
const read = (name) => readFile(new URL(name, import.meta.url), 'utf8');
const [template, css, license, ...modules] = await Promise.all(
  ['index.html', 'style.css', '../LICENSE', ...inputs].map(read),
);
const script = modules
  .map((source) =>
    stripTypeScriptTypes(
      source.replace(/^import [\s\S]*? from ['"][^'"\n]+['"];?\n/gm, '').replace(/^export /gm, ''),
    ),
  )
  .join('\n');
const html = template
  .replace('<!-- STYLES -->', () => `<style>\n${css}</style>`)
  .replace(
    '<!-- SCRIPT -->',
    () => `<!--\n${license}\n-->\n<script type="module">\n${script}</script>`,
  );
await writeFile(resolve(process.argv[2]), html);
