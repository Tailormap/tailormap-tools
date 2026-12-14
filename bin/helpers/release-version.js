import semver from 'semver';

/** Whether the version is a release candidate such as `12.11.0-rc.1`. */
const isReleaseCandidate = (version) => {
  const prerelease = semver.valid(version) ? semver.prerelease(version) : null;
  return prerelease?.length === 2 && prerelease[0] === 'rc' && typeof prerelease[1] === 'number';
};

const isRelease = (version) => semver.valid(version) !== null && semver.prerelease(version) === null;

const highest = (versions) => semver.rsort([...versions])[0] ?? null;

/**
 * The latest release and the highest release candidate of the versions, and whether that release candidate is newer
 * than the latest release (release candidates are in progress). Other versions, such as other prereleases, are ignored.
 */
const analyze = (versions) => {
  const release = highest(versions.filter(isRelease));
  const releaseCandidate = highest(versions.filter(isReleaseCandidate));
  const inProgress = releaseCandidate !== null && (release === null || semver.gt(releaseCandidate, release));
  return { release, releaseCandidate, inProgress };
};

/**
 * The version a release or release candidate with `--minor` or `--patch` is for: the next minor or patch version after
 * the latest release (or after the release candidates, if nothing was released yet).
 */
const targetVersion = ({ release, releaseCandidate }, level) => semver.inc(release ?? releaseCandidate, level);

/**
 * Proposes the release to publish after the given versions (the published versions of one or more libraries). With a
 * `level` (`minor` or `patch`), the next minor or patch version after the latest release. Without one, the release of
 * the release candidates in progress (`12.11.0` after `12.10.1` and `12.11.0-rc.1`), or else the next patch version.
 * Returns null when none of the versions is a release or release candidate.
 */
const nextRelease = (versions, level = undefined) => {
  const analysis = analyze(versions);
  if (analysis.release === null && analysis.releaseCandidate === null) {
    return null;
  }
  if (level) {
    return targetVersion(analysis, level);
  }
  // For a release candidate, the patch increment is its release
  return semver.inc(analysis.inProgress ? analysis.releaseCandidate : analysis.release, 'patch');
};

/**
 * Proposes the release candidate to publish after the given versions (the published versions of one or more
 * libraries). With a `level` (`minor` or `patch`), one for the next minor or patch version after the latest release: its
 * next `-rc.N` when it has release candidates, or else `-rc.0`. Without one, the next `-rc.N` of the release candidates
 * in progress, or else `-rc.0` of the next minor version. Returns null when none of the versions is a release or
 * release candidate.
 */
const nextReleaseCandidate = (versions, level = undefined) => {
  const analysis = analyze(versions);
  if (analysis.release === null && analysis.releaseCandidate === null) {
    return null;
  }
  if (!level) {
    return analysis.inProgress
      ? semver.inc(analysis.releaseCandidate, 'prerelease', 'rc')
      : semver.inc(analysis.release, 'preminor', 'rc', '0');
  }
  const target = targetVersion(analysis, level);
  const targetReleaseCandidate = highest(versions.filter(v => isReleaseCandidate(v) && semver.inc(v, 'patch') === target));
  return targetReleaseCandidate ? semver.inc(targetReleaseCandidate, 'prerelease', 'rc') : `${target}-rc.0`;
};

export { nextRelease, nextReleaseCandidate, isReleaseCandidate };
