#!/usr/bin/env node

import {
  checkCleanGitRepo,
  clearCache,
  publishLibrary,
  requestVersion,
  getIncrementLevel,
  runCommand,
  availableLibraries,
  getCliArgument,
  hasCliArgument,
  getPathFromProjectRoot,
  getMainPackageJson,
  isReleaseCandidate,
  restoreAfterReleaseCandidate,
} from './helpers/shared.js';

checkCleanGitRepo();

(async function main() {
  const dryRun = hasCliArgument('--dry-run');
  const releaseCandidate = hasCliArgument('--rc');
  const version = getCliArgument('--version') || await requestVersion(availableLibraries, releaseCandidate, getIncrementLevel());

  if (!version) {
    console.error('Supply version');
    process.exit(1);
  }
  if (releaseCandidate && !isReleaseCandidate(version)) {
    console.error(`--rc needs a release candidate version, not ${version}`);
    process.exit(1);
  }

  try {
    await clearCache();
    for (const lib of availableLibraries) {
      await publishLibrary(lib, version, dryRun, true);
      // await sleep(5000);
    }
    if (releaseCandidate) {
      await restoreAfterReleaseCandidate();
    } else if (!dryRun) {
      const tagVersion = version.startsWith('v') ? version : `v${version}`;
      await runCommand('git', ['add', '-A']);
      // The viewer releases Tailormap, other workspaces release their own libraries
      const workspaceName = (await getMainPackageJson()).name;
      const releaseName = workspaceName === 'tailormap-viewer' || !workspaceName ? 'Tailormap' : workspaceName;
      await runCommand('git', ['commit', '-m', `Released version ${version} of ${releaseName}`])
      if (tagVersion.indexOf('-rc') !== -1) {
        console.log('Release candidate, not tagging in Git');
      } else {
        console.log('Tagging release in Git with tag: ' + tagVersion);
        await runCommand('git', ['tag', tagVersion], getPathFromProjectRoot());
      }
    }
  } catch (e) {
    console.log('Error occurred: ', e);
    process.exit(1);
  }
})();


