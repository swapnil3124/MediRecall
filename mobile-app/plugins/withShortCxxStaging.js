const { withAppBuildGradle } = require('expo/config-plugins');

/**
 * Shortens CMake build staging path and sets CMAKE_OBJECT_PATH_MAX on Windows
 * so Ninja object file paths stay well below the 260-character MAX_PATH limit.
 */
module.exports = function withShortCxxStaging(config) {
  return withAppBuildGradle(config, (cfg) => {
    if (process.platform === 'win32') {
      if (!cfg.modResults.contents.includes('buildStagingDirectory')) {
        cfg.modResults.contents = cfg.modResults.contents.replace(
          /android\s*\{/,
          `android {\n    externalNativeBuild {\n        cmake {\n            buildStagingDirectory file("C:/c")\n        }\n    }`
        );
      }
      if (!cfg.modResults.contents.includes('CMAKE_OBJECT_PATH_MAX')) {
        cfg.modResults.contents = cfg.modResults.contents.replace(
          /defaultConfig\s*\{/,
          `defaultConfig {\n        externalNativeBuild {\n            cmake {\n                arguments "-DCMAKE_OBJECT_PATH_MAX=190"\n            }\n        }`
        );
      }
    }
    return cfg;
  });
};
