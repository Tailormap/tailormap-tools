import {spawn, execSync} from 'child_process';
import path from 'path';
import fs from 'fs/promises';
import {existsSync, readFileSync} from 'fs';

const getPathFromProjectRoot = (fileDirPath) => {
  if (!fileDirPath) {
    return path.resolve(process.cwd());
  }
  if (Array.isArray(fileDirPath)) {
    return path.resolve(process.cwd(), ...fileDirPath);
  }
  return path.resolve(process.cwd(), fileDirPath);
};

const tmProjectFilePath = getPathFromProjectRoot('tm-project.json');

if (!existsSync(tmProjectFilePath)) {
  console.error('A tm-project.json file is required for Tailormap tools to work. Please provide this, see README for more info. Also the scripts need to run from the root of the project.');
  process.exit(1);
}

const tmProjectJson = readFileSync(tmProjectFilePath);
const tmProjectContents = JSON.parse(tmProjectJson.toString())
const scopedLibraries = tmProjectContents.libraries;
const availableLibraries = scopedLibraries.map(scopedProject => scopedProject[1]);

const getTailormapProjectFile = () => {
  return tmProjectContents;
}

const getScopeForLibrary = (project) => {
  return scopedLibraries.find(scopedProject => {
    return scopedProject[1] === project;
  })[0];
};

const getCliArgument = (varName) => {
  const cliArgIdx = process.argv.findIndex(a => a.indexOf(varName) !== -1);
  return cliArgIdx !== -1 ? process.argv[cliArgIdx].substring(varName.length + 1).toLowerCase() : null;
}

const hasCliArgument = (varName) => {
  return process.argv.findIndex(a => a.indexOf(varName) !== -1) !== -1;
};

const checkCleanGitRepo = () => {
  const gitStatus = execSync('git status --short').toString();
  const gitDirty = gitStatus !== '';
  if (gitDirty) {
    console.error('Git repository is dirty, please commit first before making a new release');
    console.log('Git status:\n' + gitStatus);
    process.exit(1);
  }
};

const requestLibrary = async (message, callback) => {
  const inquirer = await import('inquirer');
  inquirer.default.prompt([{
    type: 'list',
    name: 'library',
    message: message,
    choices: availableLibraries,
  }])
    .then(answers => {
      const library = answers.library;
      if (!library) {
        console.error('Please select a library');
        process.exit(1);
      }
      callback(library);
    });
};

const getProbableVersion = async (library) => {
  const project = library || availableLibraries[0];
  if (!project) {
    return '';
  }
  await runCommand('npm', ['version', 'patch', '--no-git-tag-version'], getPathFromProjectRoot(`projects/${project}`), 'ignore');
  const version = await getCurrentVersion(project);
  await runCommand('git', ['checkout', '--', `projects/${project}/package.json`], getPathFromProjectRoot());
  return version;
}

const requestVersion = async (library) =>  {
  const inquirer = await import('inquirer');
  const answers = await inquirer.default.prompt([{
    type: 'input',
    name: 'version',
    message: 'What version do you want to release (e.g. 10.0.0-rc2)',
    default: await getProbableVersion(library),
    validate: function (value) {
      const versionRegex = new RegExp('^(0|[1-9]\\d*)\\.(0|[1-9]\\d*)\\.(0|[1-9]\\d*)(?:-((?:0|[1-9]\\d*|\\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\\.(?:0|[1-9]\\d*|\\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\\+([0-9a-zA-Z-]+(?:\\.[0-9a-zA-Z-]+)*))?$');
      if (!versionRegex.test(value)) {
        return 'Please provide a valid version (for example 10.0.0 or 10.0.0-rc2)';
      }
      return true;
    }
  }]);
  return answers.version;
};

const runCommand = (command, args, cwd, stdio = 'inherit') => {
  return new Promise((resolve, reject) => {
    const workingDir = cwd || path.resolve(path.dirname('../'));
    const cmd = spawn(command, args, {
      stdio: stdio,
      env: process.env,
      cwd: workingDir,
    });
    cmd.on('error', err => {
      console.error(err);
      reject();
    });
    cmd.on('close', (code) => {
      if (code !== 0) {
        reject('Exit code is not success');
      } else {
        resolve();
      }
    });
  });
};

const getPackageJsonPath = (project) => {
  return getPathFromProjectRoot(`projects/${project}/package.json`);
}

const getPackageJson = async (project) => {
  const packageJson = await fs.readFile(getPackageJsonPath(project));
  return JSON.parse(packageJson.toString());
};

const getMainPackageJson = async () => {
  const packageJson = await fs.readFile(getPathFromProjectRoot('package.json'));
  return JSON.parse(packageJson.toString());
}

/**
 * Caret range of the @tailormap-viewer/core version in the root package.json, e.g. "^12.10.0-rc.5". The generic ng-add
 * checks it with includePrerelease, so later release candidates and releases up to the next major are accepted.
 */
const getBuiltAgainstTailormapVersion = async () => {
  const spec = (await getMainPackageJson()).dependencies?.['@tailormap-viewer/core'];
  const version = spec?.replace(/^[\^~=v]+/, '');
  if (!version || !/^\d+\.\d+\.\d+/.test(version)) {
    console.warn(`No exact @tailormap-viewer/core version in package.json (${spec}), tm-library.json gets no tailormapVersion`);
    return undefined;
  }
  return `^${version}`;
};

const isAngularLibrary = (project) => {
  return existsSync(getPathFromProjectRoot(`projects/${project}/ng-package.json`));
};

const getCurrentVersion = async (project) => {
  return (await getPackageJson(project)).version;
};

/**
 * After releasing a library, makes the other libraries in this repository that use it require the released version, as
 * a peer dependency or a dependency (e.g. a shared helper library bundled with its dependents).
 */
const updatePeerDependencies = async (project) => {
  console.log('Updating peer dependencies and dependencies of other projects');
  const currentVersion = await getCurrentVersion(project);
  const libraryName = getScopeForLibrary(project) + '/' + project;
  for (const availableProject of availableLibraries) {
    const packageJson = await getPackageJson(availableProject);
    let madeChanges = false;
    for (const section of ['peerDependencies', 'dependencies']) {
      if (packageJson[section]?.[libraryName]) {
        console.log(`Updating ${section} of ${availableProject}: ${libraryName} from ${packageJson[section][libraryName]} to ^${currentVersion}`);
        packageJson[section][libraryName] = `^${currentVersion}`;
        madeChanges = true;
      }
    }
    if (madeChanges) {
      await fs.writeFile(getPackageJsonPath(availableProject), JSON.stringify(packageJson, null, 2));
    }
  }
}

const updateProjectPeerDependencies = async (project) => {
  console.log('Updating peer dependencies of ' + project);
  const mainPackageJson = await getMainPackageJson();
  const mainDependencies = mainPackageJson.dependencies || {};
  const packageJson = await getPackageJson(project);
  let madeChanges = false;
  const keys = Object.keys(packageJson.peerDependencies || {});
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(mainDependencies, key) && packageJson.peerDependencies[key] !== mainDependencies[key]) {
      console.log('Updating peer dependency for ' + key + ' from ' + packageJson.peerDependencies[key] + ' to ' + mainDependencies[key]);
      packageJson.peerDependencies[key] = mainDependencies[key];
      madeChanges = true;
    }
  }
  if (madeChanges) {
    await fs.writeFile(getPackageJsonPath(project), JSON.stringify(packageJson, null, 2));
  }
}

const publishLibrary = async (project, version, dryRun, skipCommit) => {
  const packageJson = await getPackageJson(project);
  const registryFromPackageJson = packageJson.publishConfig?.registry;
  if (!registryFromPackageJson) {
    console.error(`Error: Did not find a publishConfig with registry URL in ${getPackageJsonPath(project)}`);
    process.exit(1);
  }
  console.log(`Publishing release for ${project}. Supplied version: ${version}. Dry-run: ${dryRun ? 'true' : 'false'}`);
  const npmVersion = version.startsWith('v') ? version.substring(1) : version;
  const versionCommand = version ? ['version', npmVersion] : ['version', 'patch'];
  await updateProjectPeerDependencies(project);
  await runCommand('npm', versionCommand, getPathFromProjectRoot(`projects/${project}`));
  // A project without ng-package.json is a plain npm package (e.g. config files and scripts): no Angular build,
  // published from its source directory. npm runs its prepack script, if any, on publish.
  const angularLibrary = isAngularLibrary(project);
  const publishDir = angularLibrary ? `dist/${project}` : `projects/${project}`;
  if (angularLibrary) {
    await runCommand('ng', ['build', project]);
  }
  if (packageJson.scripts?.build) {
    console.log('Found build command for ' + project);
    await runCommand('npm', ['run', 'build'], getPathFromProjectRoot(`projects/${project}`));
    console.log('Ran build command for ' + project);
  } else if (existsSync(getPathFromProjectRoot(`projects/${project}/tsconfig.schematics.json`))) {
    console.log('Building schematics for ' + project);
    await runCommand('tsc', ['-p', 'tsconfig.schematics.json'], getPathFromProjectRoot(`projects/${project}`));
    console.log('Done building schematics for ' + project);
  }
  // tm-library.json describes an extension library for the generic ng-add in @tailormap-viewer/core. It sits next to
  // package.json, so it has to be copied into the built package (ng-packagr only copies listed assets).
  const libraryDescription = getPathFromProjectRoot(`projects/${project}/tm-library.json`);
  if (angularLibrary && existsSync(libraryDescription)) {
    const description = JSON.parse(readFileSync(libraryDescription, 'utf8'));
    if (!description.tailormapVersion) {
      // Unless set by hand, the library requires the Tailormap version it was built against
      description.tailormapVersion = await getBuiltAgainstTailormapVersion();
    }
    await fs.writeFile(getPathFromProjectRoot(`${publishDir}/tm-library.json`), JSON.stringify(description, null, 2) + '\n');
    console.log(`Copied tm-library.json for ${project}, requires Tailormap ${description.tailormapVersion ?? '(any version)'}`);
  }
  // note that the push url is not the same as the (anonymous) download url
  if (dryRun) {
    console.log('Would publish ' + project + ` to ${registryFromPackageJson}, but running in dry-run mode`);
    if (!angularLibrary) {
      // Shows the package contents and runs prepack, so a broken prepack script fails the dry run too
      await runCommand('npm', ['pack', '--dry-run'], getPathFromProjectRoot(publishDir));
    }
  } else {
    const scope = getScopeForLibrary(project);
    const tag = npmVersion.indexOf('-rc') !== -1 ? 'next' : 'latest';
    await runCommand('npm', ['publish', `--scope=${scope}`, `--registry=${registryFromPackageJson}`, `--tag=${tag}`], getPathFromProjectRoot(publishDir));
  }
  await updatePeerDependencies(project);
  if (dryRun) {
    console.log('Would add all changed files to Git, but running in dry-run mode');
  } else if (!skipCommit) {
    await runCommand('git', ['add', '-A']);
  }
  const currentVersion = await getCurrentVersion(project);
  const message = `Released version ${currentVersion} of ${project} project`;
  if (dryRun) {
    console.log('Would commit: ' + message + ', but running in dry-run mode');
  } else if (!skipCommit) {
    await runCommand('git', ['commit', '-m', `Released version ${currentVersion} of ${project} project`])
  }
  console.log(message);
}

const sleep = (ms) => {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

const clearCache = async () => {
  await runCommand('rm', ['-rf', 'dist'], getPathFromProjectRoot());
  await runCommand('rm', ['-rf', '.angular'], getPathFromProjectRoot());
  await runCommand('rm', ['-rf', '.nx'], getPathFromProjectRoot());
}


// Colors for terminal output
const consoleMarkup = {
  red: (text) => `\x1b[31m${text}\x1b[0m`,
  green: (text) => `\x1b[32m${text}\x1b[0m`,
  yellow: (text) => `\x1b[33m${text}\x1b[0m`,
  blue: (text) => `\x1b[34m${text}\x1b[0m`,
  bold: (text) => `\x1b[1m${text}\x1b[0m`,
  boldGreen: (text) => `\x1b[1m\x1b[32m${text}\x1b[0m`,
};

export {
  requestLibrary,
  requestVersion,
  checkCleanGitRepo,
  runCommand,
  availableLibraries,
  getCliArgument,
  hasCliArgument,
  publishLibrary,
  sleep,
  clearCache,
  getPathFromProjectRoot,
  getTailormapProjectFile,
  getMainPackageJson,
  consoleMarkup,
};
