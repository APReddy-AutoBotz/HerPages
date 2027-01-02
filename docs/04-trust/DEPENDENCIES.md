# Libraries and tools

HerPages is built on about 650 packages written by others. The exact versions and checksums are in `pnpm-lock.yaml`; an install that does not match them stops.

## What is checked

[The dependency check](../../.github/workflows/dependencies.yml) runs every Monday and whenever the list of packages changes. It fails when

- a known security hole of any severity has no decision below, or
- a package comes with a license that is not on the list in `scripts/licenses.mjs`.

It also writes a machine-readable list of every package (CycloneDX) and keeps it for 90 days. A release needs its own copy.

A package is taken only a day after it was published at the earliest (the default of pnpm 11), because stolen accounts are usually noticed within hours. Install scripts are refused except for `esbuild`.

## Holes that are closed by force

`overrides` in `pnpm-workspace.yaml` moves twelve packages that others ask for to a repaired version within the range they ask for. A line goes when the package that asks for it has moved by itself.

## Holes that stay open, decided on 2026-12-26

| Package | What could happen | Why it cannot happen here | Look again |
|---|---|---|---|
| `decode-uri-component` 0.2.2, through `expo-router` | A link made for the purpose keeps the app busy | The phone app opens no screen from a link that comes from outside (`app/+native-intent.ts`). The repaired version cannot be loaded by `expo-router` | When links into the app are wanted, or with the next Expo SDK |
| `css-what`, `css-select`, `domutils`, through `react-native-svg` | A style sheet or document made for the purpose keeps the app busy | They only run for drawings that carry a style sheet. The app draws its own shapes and loads no drawing from anywhere | When drawings from outside are shown |
| `minimatch` 10, through Expo's build tools | A file pattern made for the purpose keeps the build busy | The patterns are our own, and it is not in the app | With the next Expo SDK |
| `glob` 14, through Expo's build tools (decided on 2027-01-02) | A folder name made for the purpose makes a search for files find what it was told to leave out, or leave out what lies beside it | Only Expo's build tools search with it, in our own repository, whose folder names are ours. It is not in the app. The repaired version is the next major one, which those tools do not ask for | With the next Expo SDK |

## Licenses

Everything that is delivered is under a permissive license, with two exceptions that ask for care:

- `lightningcss` (MPL-2.0) is a build tool and is used unchanged.
- `sharp-libvips` (LGPL-3.0) is an optional part of Next.js for resizing pictures. The website uses no picture resizing. It stays a separate, unchanged file in the website's image.

The phone app shows the texts under Privacy and storage, Open-source licenses. `node scripts/app-licenses.mjs` makes that list from what really ends up in the two apps, and the dependency check fails when it is out of date.
