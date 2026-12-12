import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const configPath = resolve(root, process.argv[2] || '');
if (!process.argv[2]) throw new Error('Pass a room YAML file, such as community/rooms/yourname-room.yaml');
const config = parse(readFileSync(configPath, 'utf8')) || {};
const stem = basename(configPath, extname(configPath));
const username = config.communityUsername || process.env.GITHUB_USER || stem.split('-')[0];
const roomName = config.roomName || stem.replace(new RegExp(`^${username}-`, 'i'), '').replace(/-/g, ' ');
const titleCase = (value) => value.replace(/\b\w/g, (letter) => letter.toUpperCase());
const output = join(root, 'community/room-site');
mkdirSync(output, {recursive:true});

const sourceHtml = readFileSync(join(root, 'site/installation-guide.html'), 'utf8');
const main = sourceHtml.match(/<main>([\s\S]*?)<\/main>/)?.[1];
if (!main) throw new Error('Could not find the installation guide content in site/installation-guide.html');
const localLinks = new Map([
  ['index.html', 'https://tungufoss.github.io/deck-the-halls/'],
  ['tldr.html', 'https://tungufoss.github.io/deck-the-halls/tldr.html'],
  ['methods.html', 'https://tungufoss.github.io/deck-the-halls/methods.html'],
  ['student-challenge.html', 'https://tungufoss.github.io/deck-the-halls/student-challenge.html'],
]);
let content = main
  .replace('<main>', '<div class="community-room-guide">')
  .replace('</main>', '</div>')
  .replace('TWINKLY DOTS · LIVING ROOM', `${titleCase(roomName)} · @${username}`)
  .replace('Choose the lighting plan you are installing, then follow its branch routes below. This guide is designed to use on a phone while working around the room.', 'Choose the lighting plan you are installing, then follow its branch routes below. This guide is designed for your room and is ready to use on a phone while installing.')
  .replaceAll('tungufoss.github.io/deck-the-halls/installation-guide.html', 'tungufoss.github.io/deck-the-halls/installation-guide.html');
for (const [from, to] of localLinks) content = content.replaceAll(`href="${from}"`, `href="${to}"`);

writeFileSync(join(output, '_quarto.yml'), `project:\n  type: website\n  output-dir: _site\n  render: [index.qmd]\n  resources:\n    - plan.js\n    - coverage.js\n    - guide.js\n    - style.css\n    - assets/\n    - img/\nwebsite:\n  title: "${titleCase(roomName)} · @${username}"\n  navbar: false\nformat:\n  html:\n    css: style.css\n    toc: false\n    page-layout: full\n    title-block-style: none\n`, 'utf8');
writeFileSync(join(output, 'index.qmd'), `---\ntitle: ""\npagetitle: "${titleCase(roomName)} installation guide"\n---\n\n\`\`\`{=html}\n${content}\n\`\`\`\n\n<script defer src="plan.js"></script>\n<script defer src="coverage.js"></script>\n<script defer src="guide.js"></script>\n`, 'utf8');

for (const file of ['plan.js', 'coverage.js', 'guide.js', 'style.css']) cpSync(join(root, 'site', file), join(output, file));
for (const directory of ['assets', 'img']) cpSync(join(root, 'site', directory), join(output, directory), {recursive:true});
console.log(`Built the Quarto guide for ${titleCase(roomName)} (@${username}) in ${output}.`);
