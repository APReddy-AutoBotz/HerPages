/**
 * What a person is told about where an item lives (FR-005). Local save, backup
 * and sharing are different facts and must never collapse into one label.
 */
export type SaveState = "unsaved" | "saving" | "saved" | "failed";
export type BackupState = "off" | "pending" | "backed_up" | "failed";
export type Audience = "device" | "selected_people" | "community" | "ai_processing";

export type StorageLabelId =
  | "not_saved"
  | "saving_locally"
  | "save_failed"
  | "on_this_device"
  | "backup_pending"
  | "backed_up"
  | "backup_failed"
  | "shared_selected"
  | "community_visible"
  | "sent_for_ai";

export function storageLabels(input: {
  save: SaveState;
  backup: BackupState;
  audience?: Audience;
}): StorageLabelId[] {
  if (input.save === "failed") return ["save_failed"];
  if (input.save === "saving") return ["saving_locally"];
  if (input.save === "unsaved") return ["not_saved"];

  const labels: StorageLabelId[] = [];
  const audience = input.audience ?? "device";
  if (audience === "selected_people") labels.push("shared_selected");
  if (audience === "community") labels.push("community_visible");
  if (audience === "ai_processing") labels.push("sent_for_ai");
  if (audience === "device" || input.backup === "off") labels.push("on_this_device");
  if (input.backup === "pending") labels.push("backup_pending");
  if (input.backup === "backed_up") labels.push("backed_up");
  if (input.backup === "failed") labels.push("backup_failed");
  return labels;
}
