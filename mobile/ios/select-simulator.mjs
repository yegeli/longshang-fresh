// Read CoreSimulator's installed runtimes, never attach to an existing device.
import { readFileSync } from 'node:fs';

const [file, sdk] = process.argv.slice(2);
const { runtimes, devices } = JSON.parse(readFileSync(file, 'utf8'));
const [sdkMajor, sdkMinor] = sdk.split('.').map(Number);
const rank = runtime => {
  const [major, minor] = runtime.version.split('.').map(Number);
  if (major === sdkMajor && minor === sdkMinor) return 0;
  if (major === sdkMajor) return 1;
  return major < sdkMajor ? 2 : 3;
};

const installed = runtimes.filter(runtime => runtime.isAvailable
  && runtime.identifier.startsWith('com.apple.CoreSimulator.SimRuntime.iOS-')
  && (!process.env.IOS_TEST_RUNTIME || process.env.IOS_TEST_RUNTIME === runtime.identifier));
installed.sort((a, b) => rank(a) - rank(b) || b.version.localeCompare(a.version, 'en', { numeric: true }));

for (const runtime of installed) {
  const models = [
    ...(devices[runtime.identifier] || []).map(d => d.deviceTypeIdentifier),
    ...(runtime.supportedDeviceTypes || []).map(d => d.identifier)
  ].filter(id => id?.startsWith('com.apple.CoreSimulator.SimDeviceType.iPhone-'));
  const standard = models.filter(id => /iPhone-\d+$/.test(id)).sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
  const model = process.env.IOS_TEST_DEVICE || standard[0] || models[0];
  if (model) {
    console.log(runtime.identifier, model);
    process.exit(0);
  }
}
throw new Error('No available iPhone simulator. Install an iOS runtime in Xcode and run again.');
