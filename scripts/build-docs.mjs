import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [contract = 'openapi.yaml', directory = 'site'] = process.argv.slice(2);

mkdirSync(directory, { recursive: true });
execFileSync(process.execPath, [
  'node_modules/@redocly/cli/bin/cli.js',
  'build-docs', contract,
  '--output', join(directory, 'index.html'),
  '--title', 'API Pix',
], {
  stdio: 'inherit',
  env: { ...process.env, REDOCLY_TELEMETRY: 'off' },
});
copyFileSync(contract, join(directory, 'openapi.yaml'));
writeFileSync(join(directory, '.nojekyll'), '');
console.log(`Documentação Redoc e contrato gerados em ${directory}/.`);
