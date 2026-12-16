# Tailormap tools

Repository with (dev) scripts/tools to use for Tailormap development

To use the tools it is required to add a `tm-project.json` file to the root of the project. In this `tm-project.json` file
you need to specify the projects in that specific project.

The structure for a `tm-project.json` file looks like:

```json
{
    "coreProjectLocation": "LOCATION_FOR_TAILORMAP_CORE",
    "projects": [
        ["PROJECT_SCOPE", "PROJECT_NAME"]
    ]
}
```

For tailormap-viewer this looks like:

```json
{
    "coreProjectLocation": "projects/core",
    "libraries": [
        ["@tailormap-viewer", "api"],
        ["@tailormap-viewer", "shared"],
        ["@tailormap-viewer", "map"],
        ["@tailormap-admin", "admin-api"],
        ["@tailormap-admin", "admin-core"],
        ["@tailormap-viewer", "core"]
    ]
}
```

and for an extension repo this looks like:

```json
{
    "coreProjectLocation": "node_modules/@tailormap-viewer/core",
    "libraries": [
        ["@tailormap-b3p", "hello-world"]
    ]
}
```

## Linking extension libraries into the viewer

`tm-link-libraries` (`npm run link-libraries` in tailormap-viewer) links extension libraries from their source into the
viewer, so its dev server runs the viewer source with them. Run it from the viewer root:

```bash
npm run link-libraries -- link ../tailormap-pro          # all libraries in its tm-project.json, in that order
npm run link-libraries -- link ../tailormap-pro/projects/timeline
npm run link-libraries -- unlink ../tailormap-pro        # or a library name, or --all
npm run link-libraries -- list
```

A library is added as its `ng add` adds it from npm: a `tsconfig.json` path for its package name, what its
`tm-library.json` describes in `angular.json` (with the viewer's own ng-add helper), and its provider in `main.ts`.
Dependencies the viewer doesn't have are installed without saving them. What a library's own ng-add does beyond
`tm-library.json` (user-layers' sql.js WebAssembly) is not linked. State is kept in `.linked-libraries.json`.

## Publishing

`tm-publish-library --library=NAME` releases one library, `tm-publish-all-libraries` releases all libraries in
`tm-project.json` with the same version. Both ask for the version (or take `--version=X`), update the `package.json` of
the library, build and publish it and commit the change. The commit message is `Released version X of NAME project` for
one library. For all libraries it is `Released version X of Tailormap` in tailormap-viewer, and names the workspace (the
`name` in the root `package.json`) in other repositories. `tm-publish-all-libraries` also creates a local `vX` tag,
except for release candidates. A release candidate (`X-rc.N`) is published with the npm tag `next`, a release with
`latest`.

With `--rc` both publish a release candidate without committing: afterwards the changed `package.json` files are
restored, so the repository is as before.

The proposed version is based on the versions of the libraries on the registry and in their `package.json` (with
`tm-publish-all-libraries`: of all libraries), so it is never a version that was published before (npm refuses that).
Without an option it continues what is in progress: when there are release candidates newer than the latest release,
it proposes their next release candidate, or with `--rc` omitted their release. Otherwise it proposes `-rc.0` of the next
minor version, or the next patch release. `--minor` or `--patch` propose a version for the next minor or patch version
after the latest release instead: a release candidate continues the release candidates of that version, if any.

| Latest release | Release candidates | `--rc` | `--rc --minor` | `--rc --patch` | (none) | `--minor` | `--patch` |
|----------------|--------------------|----------------|----------------|----------------|-----------|-----------|-----------|
| `12.10.1`      | `12.11.0-rc.1`     | `12.11.0-rc.2` | `12.11.0-rc.2` | `12.10.2-rc.0` | `12.11.0` | `12.11.0` | `12.10.2` |
| `12.11.0`      | `12.11.1-rc.0`     | `12.11.1-rc.1` | `12.12.0-rc.0` | `12.11.1-rc.1` | `12.11.1` | `12.12.0` | `12.11.1` |
| `12.11.0`      |                    | `12.12.0-rc.0` | `12.12.0-rc.0` | `12.11.1-rc.0` | `12.11.1` | `12.12.0` | `12.11.1` |

Edit the proposal for another version.

Before publishing, the `peerDependencies` of the library get the versions of the same packages in the root
`package.json`. After publishing, other libraries in the repository that use the released library as a peer dependency
or a dependency (such as a shared helper library) get `^<released version>`.

A library without an `ng-package.json` (such as `@tailormap-viewer/setup`, with shared config files and scripts) is
published as a plain npm package: publishing skips `ng build` and publishes it from `projects/NAME`
instead of `dist/NAME`. npm runs its `prepack` script on publish. In dry-run mode it runs `npm pack --dry-run` to show
the package contents.

An extension library can have a `tm-library.json` next to its `package.json`, read by the generic ng-add in
`@tailormap-viewer/core`. Publishing copies it into the built package. Unless it sets `tailormapVersion`
itself, the copy gets `"tailormapVersion": "^<version>"` with the `@tailormap-viewer/core` version from the root
`package.json`: the library requires the Tailormap it was built against, and ng-add checks that.
