// Publishes the package if its current version is not yet on npm.
//
// Why this exists instead of `changeset publish`:
//   As of mid-2026, `changeset publish` does not drive npm's OIDC trusted-
//   publishing handshake — it returns ENEEDAUTH even on npm >= 11.5.1 with a
//   trusted publisher configured. To publish over OIDC (no stored token) we do
//   it ourselves: `pnpm pack` builds the tarball, and `npm publish <tarball>`
//   performs the OIDC auth + provenance attestation.
//
// A published version gets a `name@version` git tag and a matching GitHub
// Release whose notes come from CHANGELOG.md.
//
// See docs/adr/0002-oidc-trusted-publishing.md.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import packageJson from '../package.json' with { type: 'json' };

const run = (command, commandArguments, options = {}) =>
  execFileSync(command, commandArguments, { encoding: 'utf8', ...options });

const { name, version } = packageJson;

// Pull the changelog section for a version (everything under `## <version>` up
// to the next `## ` heading), to use as GitHub Release notes.
const changelogNotes = (release) => {
  const changelogPath = 'CHANGELOG.md';
  if (!existsSync(changelogPath)) {
    return '';
  }
  const lines = readFileSync(changelogPath, 'utf8').split('\n');
  const start = lines.findIndex((line) => line.trim() === `## ${release}`);
  if (start === -1) {
    return '';
  }
  let end = lines.length;
  for (let index = start + 1; index < lines.length; index++) {
    if (lines[index].startsWith('## ')) {
      end = index;
      break;
    }
  }
  return lines
    .slice(start + 1, end)
    .join('\n')
    .trim();
};

const isPublished = (packageName, packageVersion) => {
  try {
    run('npm', ['view', `${packageName}@${packageVersion}`, 'version']);
    return true;
  } catch {
    return false;
  }
};

if (isPublished(name, version)) {
  process.stdout.write(
    `${name}@${version} already on npm — nothing to publish.\n`,
  );
} else {
  const packDirectory = mkdtempSync(path.join(tmpdir(), 'release-'));

  process.stdout.write(`packing ${name}@${version}\n`);
  const packOutput = run('pnpm', ['pack', '--pack-destination', packDirectory]);
  const tarball = packOutput
    .split('\n')
    .map((line) => line.trim())
    .findLast((line) => line.endsWith('.tgz'));
  if (!tarball) {
    throw new Error('Could not locate packed tarball');
  }

  process.stdout.write(
    `publishing ${name}@${version} via OIDC trusted publishing\n`,
  );
  run('npm', ['publish', tarball, '--provenance', '--access', 'public'], {
    stdio: 'inherit',
  });

  const tag = `${name}@${version}`;
  run('git', ['tag', tag]);
  run('git', ['push', '--tags'], { stdio: 'inherit' });
  process.stdout.write(`published and tagged ${tag}\n`);

  // Mirror the published version as a GitHub Release. Non-fatal: the package
  // is already on npm, so a Release-page failure must not fail the run.
  try {
    run('gh', [
      'release',
      'create',
      tag,
      '--title',
      tag,
      '--notes',
      changelogNotes(version) || tag,
    ]);
    process.stdout.write(`created GitHub release ${tag}\n`);
  } catch (error) {
    process.stderr.write(
      `WARN: could not create GitHub release ${tag}: ${error.stderr ?? error.message}\n`,
    );
  }
}
