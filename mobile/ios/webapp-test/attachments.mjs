// Ignore XCTest's implicit screenshots and all other attachments. Only keep the named probe evidence.
import { copyFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const [source, destination] = process.argv.slice(2);
const manifest = JSON.parse(readFileSync(join(source, 'manifest.json'), 'utf8'));
const allowed = ['01-safari', '02-share', '03-add-action', '04-confirm', '05-icon',
  '06-launched', '07-settled', '99-stopped', 'live-products'];
for (const test of manifest) {
  if (!test.testIdentifier?.includes('testHomeScreenInstallation')) continue;
  for (const attachment of test.attachments || []) {
    const { suggestedHumanReadableName: suggested, exportedFileName: file } = attachment;
    const name = allowed.find(item => suggested?.startsWith(item + '_') || suggested?.startsWith(item + '.'));
    if (!name || !/^[0-9a-f-]+[.][a-z0-9]+$/i.test(file)) continue;
    // Vision and sips detect the image format from its contents.
    copyFileSync(join(source, file), join(destination, name + (name === 'live-products' ? '.txt' : '.image')));
  }
}
