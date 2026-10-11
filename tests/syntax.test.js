const test = require('node:test');
const assert = require('node:assert/strict');
const { readdirSync } = require('node:fs');
const { join, relative } = require('node:path');
const { spawnSync } = require('node:child_process');

const root = join(__dirname, '..');
const ignoredDirectories = new Set(['.git', 'node_modules', 'uploads']);

function findJavaScriptFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    if (entry.isDirectory()) {
      return ignoredDirectories.has(entry.name)
        ? []
        : findJavaScriptFiles(join(directory, entry.name));
    }

    return entry.isFile() && entry.name.endsWith('.js')
      ? [join(directory, entry.name)]
      : [];
  });
}

test('all project JavaScript files have valid syntax', () => {
  const files = findJavaScriptFiles(root);
  const failures = [];

  for (const file of files) {
    const result = spawnSync(process.execPath, ['--check', file], {
      encoding: 'utf8',
    });

    if (result.status !== 0) {
      failures.push(`${relative(root, file)}:\n${result.stderr.trim()}`);
    }
  }

  assert.ok(files.length >= 50, `expected to check the project, found only ${files.length} JavaScript files`);
  assert.deepEqual(failures, [], failures.join('\n\n'));
});
