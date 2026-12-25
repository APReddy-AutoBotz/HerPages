const { withAndroidManifest, withDangerousMod } = require("expo/config-plugins");
const { mkdirSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");

/**
 * `allowBackup: false` stops cloud backup, but Android 12 and later still copy
 * app files during a phone-to-phone transfer. The vault key can't move with
 * them, so the new phone would hold a vault nobody can open. Nothing is copied;
 * people move with their own encrypted copy instead.
 */
const DOMAINS = ["root", "file", "database", "sharedpref", "external"];
const excludes = DOMAINS.map((domain) => `    <exclude domain="${domain}" path="." />`).join("\n");
const RULES = `<?xml version="1.0" encoding="utf-8"?>
<data-extraction-rules>
  <cloud-backup>
${excludes}
  </cloud-backup>
  <device-transfer>
${excludes}
  </device-transfer>
</data-extraction-rules>
`;

module.exports = function withNoDeviceTransfer(config) {
  config = withDangerousMod(config, [
    "android",
    (mod) => {
      const directory = join(mod.modRequest.platformProjectRoot, "app/src/main/res/xml");
      mkdirSync(directory, { recursive: true });
      writeFileSync(join(directory, "no_device_transfer.xml"), RULES);
      return mod;
    },
  ]);
  return withAndroidManifest(config, (mod) => {
    mod.modResults.manifest.application[0].$["android:dataExtractionRules"] = "@xml/no_device_transfer";
    return mod;
  });
};
