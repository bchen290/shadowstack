// Prints the release notes for the version in package.json, taken from CHANGELOG.md.
import fs from 'node:fs';

const { version } = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const section = fs.readFileSync('CHANGELOG.md', 'utf8').replace(/\r\n/g, '\n').split(/^(?=## )/m).find(s => s.startsWith(`## [${version}]`));
const body = section?.slice(section.indexOf('\n')).trim();
if (!body) { console.error(`CHANGELOG.md has no section for ${version}.`); process.exit(1); }
console.log(`**Download \`shadowstack.html\` below and double-click it.** If you have an older copy, save your design first, then replace the old file. You can also [use the app on the web](https://bchen290.github.io/shadowstack/), but use the download if you want AI to design scenes with your own model.

${body}

**Cut one test sheet first.** These files haven't been tested on a real cutting machine yet, and the thickness limits are estimates.

[All changes](https://github.com/bchen290/shadowstack/blob/main/CHANGELOG.md)`);
