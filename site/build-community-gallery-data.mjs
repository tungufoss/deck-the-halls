import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const siteDir = dirname(fileURLToPath(import.meta.url));
const submissionsDir = resolve(siteDir, '../community/submissions');
const submissions = readdirSync(submissionsDir)
  .filter((name) => name.endsWith('.json'))
  .sort()
  .map((name) => ({ file: name, data: JSON.parse(readFileSync(join(submissionsDir, name), 'utf8')) }));

writeFileSync(
  join(siteDir, 'community-gallery-data.js'),
  `// Generated from community/submissions/*.json during the Quarto pre-render.\nwindow.communityGallerySubmissions = ${JSON.stringify(submissions)};\n`,
  'utf8',
);
