// Only for the test build that talks to stand-ins on this computer: lets it use plain http to
// 127.0.0.1 and nothing else. The app people get has no such file and refuses plain http.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const main = "android/app/src/main";
mkdirSync(`${main}/res/xml`, { recursive: true });
writeFileSync(`${main}/res/xml/herpages_test_network.xml`, `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <domain-config cleartextTrafficPermitted="true"><domain includeSubdomains="false">127.0.0.1</domain></domain-config>
</network-security-config>
`);
const manifest = readFileSync(`${main}/AndroidManifest.xml`, "utf8");
const changed = manifest.replace("<application ", '<application android:networkSecurityConfig="@xml/herpages_test_network" ');
if (changed === manifest || manifest.includes("networkSecurityConfig")) throw new Error("The manifest looks different from what this script expects");
writeFileSync(`${main}/AndroidManifest.xml`, changed);
