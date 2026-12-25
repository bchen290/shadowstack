import { esc } from './guide';
import { isNewer } from './update';

export interface Release { version: string; date: string; body: string }
/** Reads the "## [1.2.3] - 2026-01-31" sections of CHANGELOG.md, newest first. */
export function readChangelog(md: string): Release[] {
  return md.replace(/\r\n/g, '\n').split(/^(?=## )/m).flatMap(s => {
    const m = /^## \[?(\d+\.\d+\.\d+)\]?(?: - (\d{4}-\d{2}-\d{2}))?[^\n]*\n?/.exec(s);
    return m ? [{ version: m[1], date: m[2] ?? '', body: s.slice(m[0].length).trim() }] : [];
  });
}

const inline = (s: string) => esc(s)
  .replace(/`([^`]+)`/g, '<code>$1</code>')
  .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
  .replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
/** Just the Markdown the changelog uses: small headings, bullets, bold, code and links. Everything else stays plain text. */
export function changesHtml(body: string): string {
  return body.split(/\n{2,}/).map(block => {
    const lines = block.trim().split('\n');
    if (lines[0].startsWith('### ')) return `<h4>${inline(lines[0].slice(4))}</h4>${lines.length > 1 ? changesHtml(lines.slice(1).join('\n')) : ''}`;
    if (lines[0].startsWith('- ')) return `<ul>${block.trim().split(/\n(?=- )/).map(l => `<li>${inline(l.slice(2).replace(/\s*\n\s*/g, ' '))}</li>`).join('')}</ul>`;
    return lines[0] ? `<p>${inline(lines.join(' '))}</p>` : '';
  }).join('');
}

/** Everything that changed after the version someone has. */
export async function changesSince(current: string, latest: string): Promise<Release[]> {
  const r = await fetch(`https://raw.githubusercontent.com/bchen290/shadowstack/v${latest}/CHANGELOG.md`, { signal: AbortSignal.timeout(10_000), credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!r.ok) throw new Error('No changelog');
  const list = readChangelog(await r.text()).filter(x => isNewer(x.version, current));
  if (!list.length) throw new Error('No changes listed');
  return list;
}
