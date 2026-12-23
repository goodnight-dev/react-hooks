import type { KnipConfiguration } from 'knip';

/**
 * knip reads the package from its entry points and fails on a file that
 * nothing loads, an export that no other module imports, a dependency that
 * package.json declares and nothing imports, a package that the code imports
 * without declaring it, and an import cycle. Its plugins find every entry
 * point in the tools' own configs, so none is declared here. The subpaths
 * package.json exports are the published API, so their exports count as
 * used, as they would for any library.
 */
const config: KnipConfiguration = {
  // knip looks for import cycles only when run with --cycles, and reports them
  // as warnings unless this makes them errors. The `knip` script runs it twice:
  // once for everything else, then with --cycles.
  rules: { cycles: 'error' },
  // An exception that knip no longer needs fails the check, so none outlives
  // its reason.
  treatConfigHintsAsErrors: true,
};

export default config;
