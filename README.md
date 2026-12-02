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

A library without an `ng-package.json` (such as `@tailormap-viewer/setup`, with shared config files and scripts) is
published as a plain npm package: `tm-publish-all-libraries` skips `ng build` and publishes it from `projects/NAME`
instead of `dist/NAME`. npm runs its `prepack` script on publish. In dry-run mode it runs `npm pack --dry-run` to show
the package contents.

An extension library can have a `tm-library.json` next to its `package.json`, read by the generic ng-add in
`@tailormap-viewer/core`. `tm-publish-all-libraries` copies it into the built package. Unless it sets `tailormapVersion`
itself, the copy gets `"tailormapVersion": "^<version>"` with the `@tailormap-viewer/core` version from the root
`package.json`: the library requires the Tailormap it was built against, and ng-add checks that.

and for an extension repo this looks like:

```json
{
    "coreProjectLocation": "node_modules/@tailormap-viewer/core",
    "libraries": [
        ["@tailormap-b3p", "hello-world"]
    ]
}
```

