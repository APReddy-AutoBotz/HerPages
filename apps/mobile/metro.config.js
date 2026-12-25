const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

config.resolver.resolveRequest = (context, moduleName, platform) => {
  // The browser demo's in-memory SQLite probes for Node built-ins it never uses.
  if (platform === "web" && context.originModulePath.includes("sql.js") && ["fs", "path", "crypto"].includes(moduleName)) {
    return { type: "empty" };
  }
  // Workspace packages are TypeScript source that imports "./file.js".
  if (moduleName.startsWith(".") && moduleName.endsWith(".js") && /[\\/]packages[\\/]/.test(context.originModulePath)) {
    return context.resolveRequest(context, moduleName.slice(0, -3), platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};

// Settings are built into the files, so a build with other settings must not reuse them:
// a demo could otherwise carry the address of a real service.
const settings = Object.entries(process.env).filter(([name]) => name.startsWith("EXPO_PUBLIC_")).sort();
config.cacheVersion = [config.cacheVersion, JSON.stringify(settings)].join(" ");

module.exports = config;
