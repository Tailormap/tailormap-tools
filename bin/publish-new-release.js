#!/usr/bin/env node

import {
  checkCleanGitRepo,
  requestLibrary,
  getCliArgument,
  hasCliArgument,
  publishLibrary,
  requestVersion,
  getIncrementLevel,
  isReleaseCandidate,
  restoreAfterReleaseCandidate,
} from './helpers/shared.js';

checkCleanGitRepo();

(async function main() {
  const dryRun = hasCliArgument('--dry-run');
  const releaseCandidate = hasCliArgument('--rc');
  const library = getCliArgument('--library') || await requestLibrary('Select the library for which to make a release');
  const version = getCliArgument('--version') || await requestVersion([library], releaseCandidate, getIncrementLevel());

  if (!version) {
    console.error('Supply version');
    process.exit(1);
  }
  if (releaseCandidate && !isReleaseCandidate(version)) {
    console.error(`--rc needs a release candidate version, not ${version}`);
    process.exit(1);
  }

  try {
    await publishLibrary(library, version, dryRun, releaseCandidate);
    if (releaseCandidate) {
      await restoreAfterReleaseCandidate();
    }
  } catch (e) {
    console.log('Error occurred: ', e);
    process.exit(1);
  }
})();
