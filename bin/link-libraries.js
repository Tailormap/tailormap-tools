#!/usr/bin/env node

/**
 * tm-link-libraries: links Tailormap extension libraries from their source (e.g. ../tailormap-pro) into the
 * tailormap-viewer workspace, so the viewer's dev server runs the viewer source with those libraries.
 *
 * A library is linked as its `ng add` would add it from npm, from what the library describes itself:
 * - package.json: the package name (the import path) and its dependencies;
 * - tm-library.json: provider, icons, root assets, styles, CommonJS dependencies and translations. The angular.json
 *   changes are made by the viewer's own ng-add helper (projects/core/schematics/ng-add/angular-json.cjs).
 *
 * Run from the root of the viewer workspace. What was linked is kept in .linked-libraries.json, so unlink removes
 * exactly that.
 */

import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { createRequire } from 'module';
import { consoleMarkup } from './helpers/shared.js';

const ROOT = process.cwd();
const PROJECTS_DIR = path.join(ROOT, 'projects');
const TSCONFIG_FILE = path.join(ROOT, 'tsconfig.json');
const ANGULAR_JSON = path.join(ROOT, 'angular.json');
const PACKAGE_JSON = path.join(ROOT, 'package.json');
const STATE_FILE = path.join(ROOT, '.linked-libraries.json');
const NG_ADD_HELPER = path.join(ROOT, 'projects/core/schematics/ng-add/angular-json.cjs');
const GENERIC_NG_ADD = '@tailormap-viewer/core/schematics/ng-add/index.cjs';

const log = message => console.log(message);
const warn = message => console.log(`${consoleMarkup.yellow('[WARNING]')} ${message}`);
const fail = message => {
  console.log(`${consoleMarkup.red('[ERROR]')} ${message}`);
  process.exit(1);
};

const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const writeJson = (file, data) => fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');

/** @returns {{ libraries: LinkedLibrary[] }} */
const readState = () => fs.existsSync(STATE_FILE) ? readJson(STATE_FILE) : { libraries: [] };
const writeState = state => state.libraries.length > 0 ? writeJson(STATE_FILE, state) : fs.rmSync(STATE_FILE, { force: true });

/**
 * @typedef {Object} LinkedLibrary
 * @property {string} name Folder name in projects/.
 * @property {string} packageName
 * @property {string} source Absolute path of the library's source folder.
 * @property {string} [provider] Provider function added to main.ts.
 * @property {string[]} commonJsDependencies allowedCommonJsDependencies this library added to angular.json.
 * @property {string[]} dependencies npm dependencies the library needs that the viewer doesn't have.
 */

// =============================================================================
// angular.json and main.ts
// =============================================================================

/**
 * The app project in angular.json, wrapped as the project definition the ng-add helper expects.
 */
function getAppProject(angularJson) {
  const { addLibraryToProject, resolveProjectName } = createRequire(import.meta.url)(NG_ADD_HELPER);
  const project = angularJson.projects[resolveProjectName(angularJson)];
  const projectLike = { extensions: project, targets: { get: name => project.architect?.[name] } };
  return { project, addLibraryToProject: (...args) => addLibraryToProject(projectLike, ...args) };
}

function getMainFile(project) {
  const options = project.architect.build.options;
  return path.join(ROOT, options.browser ?? options.main);
}

// Same as ng-add: the provider goes into main.ts, after provideTailormap(environment)
const PROVIDE_TAILORMAP = 'provideTailormap(environment),';

function addProvider(mainFile, packageName, provider) {
  const lines = fs.readFileSync(mainFile, 'utf8').split('\n');
  const providerLine = lines.findIndex(line => line.trim() === PROVIDE_TAILORMAP);
  if (providerLine === -1) {
    warn(`No '${PROVIDE_TAILORMAP}' line in ${path.relative(ROOT, mainFile)}, add ${provider}() yourself`);
    return false;
  }
  // Appended at the end of the providers array, as ng-add does
  const indent = lines[providerLine].match(/^\s*/)[0];
  const arrayEnd = lines.findIndex((line, index) => index > providerLine && line.trim().startsWith(']'));
  lines.splice(arrayEnd, 0, `${indent}${provider}(),`);
  const lastImport = lines.findLastIndex(line => line.startsWith('import '));
  lines.splice(lastImport + 1, 0, `import { ${provider} } from '${packageName}';`);
  fs.writeFileSync(mainFile, lines.join('\n'));
  return true;
}

function removeProvider(mainFile, packageName, provider) {
  const removed = [ `import { ${provider} } from '${packageName}';`, `${provider}(),` ];
  const lines = fs.readFileSync(mainFile, 'utf8').split('\n');
  fs.writeFileSync(mainFile, lines.filter(line => !removed.includes(line.trim())).join('\n'));
}

// =============================================================================
// npm dependencies
// =============================================================================

/**
 * Dependencies of a library the viewer doesn't have: not in its package.json, and not a library with a tsconfig path
 * (a linked one such as @tailormap-pro/pro-shared, which must not come from the registry).
 */
function findMissingDependencies(packageJson, tsconfigPaths) {
  const viewerPackageJson = readJson(PACKAGE_JSON);
  const existing = { ...viewerPackageJson.dependencies, ...viewerPackageJson.devDependencies, ...tsconfigPaths };
  return Object.entries(packageJson.dependencies ?? {})
    .filter(([ name ]) => !(name in existing))
    .map(([ name, version ]) => `${name}@${version}`);
}

/**
 * Installs the dependencies all linked libraries need, without saving them to package.json or package-lock.json. In one
 * npm command, because npm removes packages installed with --no-save earlier that it isn't given again. Without any, a
 * plain npm install removes those installed before.
 */
function installDependencies(before, after) {
  const needed = [ ...new Set(after.libraries.flatMap(library => library.dependencies)) ].sort();
  const installed = [ ...new Set(before.libraries.flatMap(library => library.dependencies)) ].sort();
  if (needed.join() === installed.join()) {
    return;
  }
  const args = needed.length > 0 ? [ 'install', '--no-save', ...needed ] : [ 'install' ];
  log(`npm ${args.join(' ')}`);
  execFileSync('npm', args, { stdio: 'inherit', cwd: ROOT });
}

// =============================================================================
// Link and unlink
// =============================================================================

/**
 * The library folders to link for a path: the path itself when it is a library (has a package.json), or the libraries
 * of a workspace (tm-project.json), in the order listed there.
 */
function findLibraryFolders(sourcePath) {
  const tmProjectFile = path.join(sourcePath, 'tm-project.json');
  if (fs.existsSync(tmProjectFile)) {
    return readJson(tmProjectFile).libraries.map(([ , name ]) => path.join(sourcePath, 'projects', name));
  }
  if (!fs.existsSync(path.join(sourcePath, 'package.json'))) {
    fail(`${sourcePath} is not a library (no package.json) or a workspace (no tm-project.json)`);
  }
  return [ sourcePath ];
}

/**
 * A library has its own ng-add when its schematics collection doesn't point to the generic one of core. What that
 * ng-add does beyond tm-library.json is not linked.
 */
function hasOwnNgAdd(source, packageJson) {
  if (!packageJson.schematics) {
    return false;
  }
  const factory = readJson(path.join(source, packageJson.schematics)).schematics?.['ng-add']?.factory;
  return !!factory && !factory.startsWith(GENERIC_NG_ADD);
}

function linkLibrary(source, state) {
  const packageJson = readJson(path.join(source, 'package.json'));
  const packageName = packageJson.name;
  const name = path.basename(source);
  if (state.libraries.some(library => library.name === name)) {
    log(`${packageName} is already linked`);
    return;
  }
  const target = path.join(PROJECTS_DIR, name);
  if (fs.existsSync(target)) {
    fail(`projects/${name} already exists`);
  }
  const tmLibraryFile = path.join(source, 'tm-library.json');
  const config = fs.existsSync(tmLibraryFile) ? readJson(tmLibraryFile) : {};

  log(consoleMarkup.green(`Linking ${packageName} from ${source}`));
  fs.symlinkSync(source, target, 'dir');

  const tsconfig = readJson(TSCONFIG_FILE);
  tsconfig.compilerOptions.paths[packageName] = [ `./projects/${name}/src` ];
  writeJson(TSCONFIG_FILE, tsconfig);

  const angularJson = readJson(ANGULAR_JSON);
  const { project, addLibraryToProject } = getAppProject(angularJson);
  const commonJsBefore = [ ...project.architect.build.options.allowedCommonJsDependencies ?? [] ];
  addLibraryToProject(packageName, config, `projects/${name}/assets`).forEach(message => log(`  ${message}`));
  writeJson(ANGULAR_JSON, angularJson);

  const providerAdded = !!config.provider && addProvider(getMainFile(project), packageName, config.provider);
  if (providerAdded) {
    log(`  Added ${config.provider}() to main.ts`);
  }
  if (hasOwnNgAdd(source, packageJson)) {
    warn(`${packageName} has its own ng-add: what it adds beyond tm-library.json is not linked, see its schematics/ng-add`);
  }

  state.libraries.push({
    name,
    packageName,
    source,
    provider: providerAdded ? config.provider : undefined,
    commonJsDependencies: (project.architect.build.options.allowedCommonJsDependencies ?? []).filter(dependency => !commonJsBefore.includes(dependency)),
    dependencies: findMissingDependencies(packageJson, tsconfig.compilerOptions.paths),
  });
}

/**
 * @param {LinkedLibrary} library
 */
function unlinkLibrary(library, state) {
  const { name, packageName } = library;
  log(consoleMarkup.green(`Unlinking ${packageName}`));
  const target = path.join(PROJECTS_DIR, name);
  if (fs.existsSync(target) && fs.lstatSync(target).isSymbolicLink()) {
    fs.unlinkSync(target);
  }

  const tsconfig = readJson(TSCONFIG_FILE);
  delete tsconfig.compilerOptions.paths[packageName];
  writeJson(TSCONFIG_FILE, tsconfig);

  // Everything addLibraryToProject() added: paths in the library's folder, its CommonJS dependencies and the
  // prebundle exclude
  const angularJson = readJson(ANGULAR_JSON);
  const { project } = getAppProject(angularJson);
  const isOwn = file => file.startsWith(`projects/${name}/`);
  const options = project.architect.build.options;
  options.assets = options.assets?.filter(asset => typeof asset === 'string' || !isOwn(asset.input));
  options.styles = options.styles?.filter(style => !isOwn(style));
  if (options.allowedCommonJsDependencies) {
    options.allowedCommonJsDependencies = options.allowedCommonJsDependencies.filter(dependency => !library.commonJsDependencies.includes(dependency));
  }
  for (const locale of Object.values(project.i18n?.locales ?? {})) {
    if (Array.isArray(locale.translation)) {
      locale.translation = locale.translation.filter(file => !isOwn(file));
    }
  }
  const serveOptions = project.architect.serve?.options;
  if (serveOptions?.prebundle?.exclude) {
    serveOptions.prebundle.exclude = serveOptions.prebundle.exclude.filter(excluded => excluded !== packageName);
    if (serveOptions.prebundle.exclude.length === 0) {
      delete serveOptions.prebundle;
    }
  }
  writeJson(ANGULAR_JSON, angularJson);

  if (library.provider) {
    removeProvider(getMainFile(project), packageName, library.provider);
  }
  state.libraries = state.libraries.filter(linked => linked !== library);
}

// =============================================================================
// Commands
// =============================================================================

function cmdLink(paths) {
  if (paths.length === 0) {
    fail('Give the path of a library or of a workspace with a tm-project.json');
  }
  const before = readState();
  const state = readState();
  paths.flatMap(sourcePath => findLibraryFolders(path.resolve(ROOT, sourcePath)))
    .forEach(source => linkLibrary(source, state));
  writeState(state);
  installDependencies(before, state);
}

function cmdUnlink(args) {
  if (args.length === 0) {
    fail('Give the name or path of a library or workspace to unlink, or --all');
  }
  const before = readState();
  const state = readState();
  const toUnlink = args.includes('--all') ? [ ...state.libraries ] : args.flatMap(arg => {
    // A folder name, package name, or the path of a library or of the workspace it comes from
    const resolved = path.resolve(ROOT, arg);
    const matches = state.libraries.filter(library => library.name === arg || library.packageName === arg
      || library.source === resolved || library.source.startsWith(resolved + path.sep));
    if (matches.length === 0) {
      warn(`${arg} is not linked`);
    }
    return matches;
  });
  toUnlink.forEach(library => unlinkLibrary(library, state));
  writeState(state);
  installDependencies(before, state);
}

function cmdList() {
  const { libraries } = readState();
  if (libraries.length === 0) {
    log('No linked libraries');
  }
  for (const library of libraries) {
    const target = path.join(PROJECTS_DIR, library.name);
    const ok = fs.existsSync(target) && fs.lstatSync(target).isSymbolicLink();
    log(`${ok ? consoleMarkup.green('✓') : consoleMarkup.red('✗ (symlink missing)')} ${library.packageName} -> ${library.source}`);
  }
}

function cmdHelp() {
  log(`
Links Tailormap extension libraries from their source into the viewer workspace, as ng add would add them from npm.
Run from the root of tailormap-viewer.

USAGE:
    tm-link-libraries link <path>...     Link a library folder, or all libraries of a workspace (its tm-project.json)
    tm-link-libraries unlink <name>...   Unlink by folder name, package name, or library or workspace path
    tm-link-libraries unlink --all       Unlink everything
    tm-link-libraries list               List linked libraries

EXAMPLES:
    tm-link-libraries link ../tailormap-pro
    tm-link-libraries link ../tailormap-pro/projects/timeline
    tm-link-libraries unlink ../tailormap-pro

For each library, link:
    - symlinks it to projects/<folder name>
    - adds a tsconfig.json path for its package name
    - adds what its tm-library.json describes to angular.json, and its provider to main.ts
    - installs its dependencies the viewer doesn't have, without saving them
`);
}

const [ command = 'help', ...args ] = process.argv.slice(2);
switch (command) {
  case 'link': cmdLink(args); break;
  case 'unlink': cmdUnlink(args); break;
  case 'list': cmdList(); break;
  case 'help': case '--help': case '-h': cmdHelp(); break;
  default: cmdHelp(); fail(`Unknown command: ${command}`);
}
