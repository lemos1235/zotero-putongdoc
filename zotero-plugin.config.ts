import { defineConfig } from 'zotero-plugin-scaffold';
import pkg from './package.json';

export default defineConfig({
  source: ['src', 'addon'],
  dist: 'dist',
  name: pkg.config.addonName,
  id: pkg.config.addonID,
  namespace: pkg.config.addonRef,
  // Served from the repository; `npm run release` commits the generated manifests.
  updateURL: `https://raw.githubusercontent.com/{{owner}}/{{repo}}/main/${
    pkg.version.includes('-') ? 'update-beta.json' : 'update.json'
  }`,
  xpiName: pkg.config.xpiName,
  xpiDownloadLink:
    'https://github.com/{{owner}}/{{repo}}/releases/download/v{{version}}/{{xpiName}}.xpi',

  build: {
    assets: ['addon/**/*.*'],
    define: {
      ...pkg.config,
      author: pkg.author,
      description: pkg.description,
      homepage: pkg.homepage,
      buildVersion: pkg.version,
      buildTime: '{{buildTime}}',
    },
    prefs: {
      prefix: pkg.config.prefsPrefix,
    },
    esbuildOptions: [
      {
        entryPoints: ['src/index.ts'],
        define: {
          __env__: `"${process.env.NODE_ENV}"`,
        },
        bundle: true,
        target: 'firefox115',
        outfile: `dist/addon/content/scripts/${pkg.config.addonRef}.js`,
      },
    ],
  },

  // Published locally (no CI): bump, build and stage update*.json, commit, tag v{version},
  // push, then upload the XPI. The manifests ship in the release commit, not a GitHub release.
  release: {
    bumpp: {
      execute: 'npm run release:prepare',
      // Include the staged update*.json; requires a clean working tree.
      all: true,
    },
    github: {
      enable: 'local',
      updater: false,
    },
  },

  // If you need to see a more detailed log, uncomment the following line:
  // logLevel: "trace",
});
