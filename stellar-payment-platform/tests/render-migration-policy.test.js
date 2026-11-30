'use strict';

const fs = require('node:fs');
const path = require('node:path');

const repositoryRoot = path.resolve(__dirname, '..', '..');

describe('Render migration policy', () => {
  it('sets strict mode and documents fail-fast deployment behavior', () => {
    const renderConfig = fs.readFileSync(path.join(repositoryRoot, 'render.yaml'), 'utf8');
    const checklist = fs.readFileSync(
      path.join(repositoryRoot, 'DEPLOYMENT_CHECKLIST.md'),
      'utf8',
    );
    const readme = fs.readFileSync(path.join(repositoryRoot, 'README.md'), 'utf8');

    expect(renderConfig).toMatch(/- key: MIGRATION_POLICY\s+value: strict/);
    expect(checklist).toMatch(/MIGRATION_POLICY:\s*strict/);
    expect(readme).toMatch(/### Render deployment[\s\S]*MIGRATION_POLICY=strict/);
  });
});
