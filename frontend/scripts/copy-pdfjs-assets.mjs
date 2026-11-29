import { cp, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const frontendRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const sourceRoot = join(frontendRoot, 'node_modules', 'pdfjs-dist');
const destinationRoot = join(frontendRoot, 'public', 'pdfjs');
const assetDirectories = ['cmaps', 'iccs', 'standard_fonts', 'wasm'];

await mkdir(destinationRoot, { recursive: true });
await Promise.all(assetDirectories.map((directory) => cp(
  join(sourceRoot, directory),
  join(destinationRoot, directory),
  { recursive: true, force: true },
)));
