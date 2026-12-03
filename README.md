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

## Publishing

`tm-publish-library --library=NAME` releases one library, `tm-publish-all-libraries` releases all libraries in
`tm-project.json` with the same version. Both ask for the version, update the `package.json` of the library, build and
publish it and commit the change. The commit message is `Released version X of NAME project` for one library. For all
libraries it is `Released version X of Tailormap` in tailormap-viewer, and names the workspace (the `name` in the root
`package.json`) in other repositories. `tm-publish-all-libraries` also creates a local `vX` tag, except for release
candidates.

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
