import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { isReleaseCandidate, nextRelease, nextReleaseCandidate } from '../bin/helpers/release-version.js';

describe('nextReleaseCandidate', () => {

  test('next release candidate of the highest release candidate', () => {
    assert.equal(nextReleaseCandidate(['12.10.1', '12.11.0-rc.0']), '12.11.0-rc.1');
  });

  test('highest over the versions of all libraries, not the latest published', () => {
    // core and setup: setup has a later release candidate than core
    assert.equal(nextReleaseCandidate(['12.10.0-rc.5', '12.10.0', '12.10.1', '12.11.0-rc.0']), '12.11.0-rc.1');
  });

  test('compares numerically', () => {
    assert.equal(nextReleaseCandidate(['12.9.0', '12.10.0-rc.9', '12.10.0-rc.10']), '12.10.0-rc.11');
  });

  test('first release candidate of the next minor version after a release', () => {
    assert.equal(nextReleaseCandidate(['12.10.0-rc.5', '12.10.0', '12.10.1']), '12.11.0-rc.0');
  });

  test('a release comes after its release candidates', () => {
    assert.equal(nextReleaseCandidate(['12.11.0', '12.11.0-rc.3']), '12.12.0-rc.0');
  });

  test('the same version published by several libraries', () => {
    assert.equal(nextReleaseCandidate(['12.10.1', '12.10.1', '12.10.0']), '12.11.0-rc.0');
    assert.equal(nextReleaseCandidate(['12.11.0-rc.1', '12.11.0-rc.1']), '12.11.0-rc.2');
  });

  test('ignores other versions', () => {
    assert.equal(nextReleaseCandidate(['0.0.0-snapshot', 'latest']), null);
    assert.equal(nextReleaseCandidate(['12.10.1', '13.0.0-beta.1']), '12.11.0-rc.0');
    assert.equal(nextReleaseCandidate([]), null);
  });

});

describe('with a level', () => {

  // [published versions, --rc --minor, --rc --patch, --minor, --patch]
  const cases = [
    ['release candidates for the next minor version in progress', ['12.10.1', '12.11.0-rc.1'], '12.11.0-rc.2', '12.10.2-rc.0', '12.11.0', '12.10.2'],
    ['release candidates for the next patch version in progress', ['12.11.0', '12.11.1-rc.0'], '12.12.0-rc.0', '12.11.1-rc.1', '12.12.0', '12.11.1'],
    ['no release candidates in progress', ['12.11.0-rc.3', '12.11.0'], '12.12.0-rc.0', '12.11.1-rc.0', '12.12.0', '12.11.1'],
  ];
  for (const [name, versions, rcMinor, rcPatch, minor, patch] of cases) {
    test(name, () => {
      assert.equal(nextReleaseCandidate(versions, 'minor'), rcMinor);
      assert.equal(nextReleaseCandidate(versions, 'patch'), rcPatch);
      assert.equal(nextRelease(versions, 'minor'), minor);
      assert.equal(nextRelease(versions, 'patch'), patch);
    });
  }

  test('continues the highest release candidate of the target, not of a later version', () => {
    assert.equal(nextReleaseCandidate(['12.10.1', '12.10.2-rc.0', '12.10.2-rc.1', '12.11.0-rc.4'], 'patch'), '12.10.2-rc.2');
  });

  test('without a release, from the release candidates', () => {
    assert.equal(nextReleaseCandidate(['12.11.0-rc.1'], 'minor'), '12.11.0-rc.2');
    assert.equal(nextRelease(['12.11.0-rc.1'], 'minor'), '12.11.0');
  });

});

describe('without a level', () => {

  test('continues the release candidates in progress', () => {
    assert.equal(nextReleaseCandidate(['12.11.0', '12.11.1-rc.0']), '12.11.1-rc.1');
    assert.equal(nextRelease(['12.11.0', '12.11.1-rc.0']), '12.11.1');
  });

});

describe('nextRelease', () => {

  test('release of the highest release candidate', () => {
    assert.equal(nextRelease(['12.10.1', '12.11.0-rc.1']), '12.11.0');
  });

  test('next patch version of the highest release, over all libraries', () => {
    // core and setup, and a package.json that is behind the registry
    assert.equal(nextRelease(['12.10.0-rc.5', '12.10.0', '12.10.1', '12.10.0']), '12.10.2');
  });

  test('a release after its release candidates is the highest', () => {
    assert.equal(nextRelease(['12.11.0-rc.3', '12.11.0']), '12.11.1');
  });

  test('ignores other versions', () => {
    assert.equal(nextRelease(['latest']), null);
  });

});

describe('isReleaseCandidate', () => {

  test('only versions ending in an rc number', () => {
    assert.equal(isReleaseCandidate('12.11.0-rc.1'), true);
    assert.equal(isReleaseCandidate('12.11.0'), false);
    assert.equal(isReleaseCandidate('12.11.0-beta.1'), false);
  });

});
