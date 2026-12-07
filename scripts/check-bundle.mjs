import { readFileSync } from 'node:fs';
import { bundle } from './bundle.mjs';

if (!Buffer.from(bundle()).equals(readFileSync('openapi.yaml'))) {
  console.error('openapi.yaml difere das fontes. Execute a geração do contrato e inclua o resultado no PR.');
  process.exitCode = 1;
} else {
  console.log('openapi.yaml corresponde às fontes em spec/.');
}
