const { withAndroidManifest } = require("expo/config-plugins");

/**
 * The code scanner on Android is Google's ML Kit. It reads codes on the phone, but would also
 * report how it is used to Google. The parts that send those reports are left out of the app,
 * so the reports have nowhere to go. Reading codes doesn't need them.
 *
 * A phone without a camera may still install the app: the 24 words do the same job.
 */
const SENDERS = {
  service: [
    "com.google.android.datatransport.runtime.backends.TransportBackendDiscovery",
    "com.google.android.datatransport.runtime.scheduling.jobscheduling.JobInfoSchedulerService",
  ],
  receiver: ["com.google.android.datatransport.runtime.scheduling.jobscheduling.AlarmManagerSchedulerBroadcastReceiver"],
};

module.exports = (config) =>
  withAndroidManifest(config, (mod) => {
    const { manifest } = mod.modResults;
    manifest.$["xmlns:tools"] = "http://schemas.android.com/tools";
    manifest["uses-feature"] = [
      ...(manifest["uses-feature"] ?? []).filter((entry) => !entry.$["android:name"].startsWith("android.hardware.camera")),
      ...["android.hardware.camera", "android.hardware.camera.autofocus"].map((name) => ({ $: { "android:name": name, "android:required": "false" } })),
    ];
    const [application] = manifest.application;
    for (const [kind, names] of Object.entries(SENDERS)) {
      const others = (application[kind] ?? []).filter((entry) => !names.includes(entry.$["android:name"]));
      application[kind] = [...others, ...names.map((name) => ({ $: { "android:name": name, "tools:node": "remove" } }))];
    }
    return mod;
  });
