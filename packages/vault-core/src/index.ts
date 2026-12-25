export * from "./types.js";
export { LIMITS, VaultStore, normalizeForSearch, type VaultStoreDeps } from "./vault-store.js";
export { PORTABLE_TABLES, type PortableRow, type PortableTable } from "./portable.js";
export { MIGRATIONS, SCHEMA_VERSION, UnsupportedSchemaError, currentVersion, migrate } from "./schema.js";
