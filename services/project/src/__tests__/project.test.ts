import { chmodSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startLocalPostgres, type LocalPostgres } from "@herpages/service-db/testing";
import pg from "pg";
import { beforeEach, describe, expect, it } from "vitest";
import { check } from "../check.js";
import { loginUrl, migrate, migrations, scramVerifier } from "../database.js";
import { person } from "../person.js";
import { findAdb } from "../phone.js";
import { BUCKET, othersWhoCanRead, ownerSettings, privateFolder, readValues, type Computer } from "../settings.js";
import { setUp } from "../setup.js";
import { tryOut } from "../try.js";
import { startProjectStandIn } from "./project-stand-in.js";

const quiet = () => undefined;
let folder: string;

function fillIn(values: Record<string, string>) {
  const all = {
    DATABASE_ADDRESS: "postgresql://postgres.abcd:[YOUR-PASSWORD]@aws-1-ap-south-1.pooler.supabase.com:5432/postgres", DATABASE_PASSWORD: "p#a@ss/w%rd",
    SUPABASE_URL: "https://abcd.supabase.co", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_made_up", SUPABASE_SECRET_KEY: "sb_secret_made_up_for_tests",
    STORAGE_ACCESS_KEY_ID: "made-up-storage-key", STORAGE_SECRET_ACCESS_KEY: "made-up-storage-secret", STORAGE_REGION: "", MADE_UP_PEOPLE_ONLY: "", ...values,
  };
  writeFileSync(join(folder, "owner.env"), Object.entries(all).map(([name, value]) => `${name}='${value}'`).join("\n"));
}

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "herpages-project-"));
  return () => rmSync(folder, { recursive: true, force: true });
});

describe("what the owner fills in", () => {
  it("makes the file to fill in, readable by its owner only, and names what is still empty", () => {
    expect(() => ownerSettings(folder)).toThrow(/Fill it in/);
    // Windows has no such mode. There the folder is closed instead, which the next line asks about on every system.
    if (process.platform !== "win32") expect(statSync(join(folder, "owner.env")).mode & 0o777).toBe(0o600);
    expect(othersWhoCanRead(folder)).toEqual([]);
    expect(() => ownerSettings(folder)).toThrow(/Still empty.*DATABASE_ADDRESS, DATABASE_PASSWORD/);
  });

  it("closes a folder that others could read, the next time any command runs", () => {
    if (process.platform === "win32") return; // The Windows way is the next test.
    chmodSync(folder, 0o755);
    expect(othersWhoCanRead(folder)).toEqual(["other accounts"]);
    expect(() => ownerSettings(folder)).toThrow(/Fill it in/);
    expect(statSync(folder).mode & 0o777).toBe(0o700);
  });

  it("on Windows, takes the folder with the keys away from every other account of the computer", () => {
    // What a Windows laptop answered on 2027-01-02 for a folder on its second drive, before and after.
    const inherited = [
      "F:\\made-up\\.herpages BUILTIN\\Administrators:(I)(F)",
      "                        BUILTIN\\Administrators:(I)(OI)(CI)(IO)(F)",
      "                        NT AUTHORITY\\SYSTEM:(I)(F)",
      "                        NT AUTHORITY\\Authenticated Users:(I)(M)",
      "                        NT AUTHORITY\\Authenticated Users:(I)(OI)(CI)(IO)(M)",
      "                        BUILTIN\\Users:(I)(RX)",
      "                        BUILTIN\\Users:(I)(OI)(CI)(IO)(GR,GE)",
      "",
      "Successfully processed 1 files; Failed processing 0 files",
    ].join("\r\n");
    const closed = "F:\\made-up\\.herpages LAPTOP\\her:(OI)(CI)(F)\r\n\r\nSuccessfully processed 1 files; Failed processing 0 files\r\n";
    const asked: string[][] = [];
    let answer = inherited;
    const windows: Computer = {
      platform: "win32",
      env: { USERDOMAIN: "LAPTOP", USERNAME: "her" },
      run(command, args) {
        asked.push([command, ...args]);
        if (args.length > 1) answer = closed;
        return answer;
      },
    };
    const there = "F:\\made-up\\.herpages";
    expect(othersWhoCanRead(there, windows)).toEqual(["BUILTIN\\Administrators", "NT AUTHORITY\\SYSTEM", "NT AUTHORITY\\Authenticated Users", "BUILTIN\\Users"]);
    privateFolder(join(folder, "keys"), windows);
    expect(asked.at(-1)).toEqual(["icacls", join(folder, "keys"), "/inheritance:r", "/grant:r", "LAPTOP\\her:(OI)(CI)F"]);
    expect(othersWhoCanRead(there, windows)).toEqual([]);
    // A drive that keeps no rights: nothing fails, and the check can say that it does not know.
    const stick: Computer = { ...windows, run: () => { throw new Error("not supported"); } };
    expect(() => privateFolder(join(folder, "keys"), stick)).not.toThrow();
    expect(othersWhoCanRead(there, stick)).toBeUndefined();
  });

  it("puts the password into the copied address, whatever characters it has", () => {
    fillIn({});
    const owner = ownerSettings(folder);
    expect(decodeURIComponent(new URL(owner.ownerUrl).password)).toBe("p#a@ss/w%rd");
    expect(owner.ca).toContain("BEGIN CERTIFICATE");
    expect(owner.storage).toMatchObject({ endpoint: "https://abcd.storage.supabase.co/storage/v1/s3", region: "ap-south-1" });
    expect(new URL(loginUrl(owner.ownerUrl, "hp_api_login", "x")).username).toBe("hp_api_login.abcd");
  });

  it.each([
    ["the direct connection", { DATABASE_ADDRESS: "postgresql://postgres:[YOUR-PASSWORD]@db.abcd.supabase.co:5432/postgres" }, /Session pooler/],
    ["the transaction pooler", { DATABASE_ADDRESS: "postgresql://postgres.abcd:[YOUR-PASSWORD]@aws-1-ap-south-1.pooler.supabase.com:6543/postgres" }, /port 5432/],
    ["two different projects", { SUPABASE_URL: "https://wxyz.supabase.co" }, /same project/],
    ["swapped keys", { SUPABASE_PUBLISHABLE_KEY: "sb_secret_made_up_for_tests" }, /swapped/],
    ["an address without https", { SUPABASE_URL: "http://abcd.supabase.co" }, /https/],
  ])("notices %s", (_, values, words) => {
    fillIn(values);
    expect(() => ownerSettings(folder)).toThrow(words);
  });

  it("knows the example from the SCRAM standard", () => {
    // RFC 7677, section 3: user "user", password "pencil".
    expect(scramVerifier("pencil", Buffer.from("W22ZaJ0SNY7soEsUEjb6gQ==", "base64")))
      .toBe("SCRAM-SHA-256$4096:W22ZaJ0SNY7soEsUEjb6gQ==$WG5d8oPm3OtcPnkdi4Uo7BkeZkBFzpcXkuLmtbsT4qY=:wfPLwcE6nTWhTAmQ7tl2KeoiWGPlZqQxSrmfPwDl2dU=");
  });
});

describe("a project from empty to ready", () => {
  let db: LocalPostgres;
  let project: Awaited<ReturnType<typeof startProjectStandIn>>;
  beforeEach(async () => {
    db = await startLocalPostgres({ empty: true, passwords: true });
    project = await startProjectStandIn();
    fillIn({ DATABASE_ADDRESS: db.ownerUrl, DATABASE_PASSWORD: "x", SUPABASE_URL: project.origin, STORAGE_REGION: "ap-south-1" });
    return async () => { await project.stop(); await db.stop(); };
  });
  const problems = async () => (await check(folder)).filter((f) => f.state === "problem").map((f) => `${f.about}: ${f.words}`);

  it("is set up once, finds nothing wrong, and a second run changes no key", async () => {
    await setUp(quiet, folder);
    const first = ["api.env", "worker.env", "web.env", "phone.env"].map((name) => readFileSync(join(folder, name), "utf8"));
    expect(await check(folder)).toEqual(expect.arrayContaining([expect.objectContaining({ state: "ok", about: "Signing in" }), expect.objectContaining({ state: "ok", about: "Encrypted copies" })]));
    expect(await problems()).toEqual([]);
    // The check leaves nothing behind.
    expect([project.users.size, project.files.size]).toEqual([0, 0]);
    expect((await db.admin.query("select count(*)::int as n from hp.principals")).rows[0].n).toBe(0);

    const said: string[] = [];
    await setUp((line) => said.push(line), folder);
    expect(said.join()).toContain("already up to date");
    expect(["api.env", "worker.env", "web.env", "phone.env"].map((name) => readFileSync(join(folder, name), "utf8"))).toEqual(first);
    // The secret key is in the worker's file only, and the app's file has public values only.
    expect(first.map((text) => text.includes("sb_secret_made_up_for_tests"))).toEqual([false, true, false, false]);
    expect(Object.keys(readValues("phone.env", folder)).sort()).toEqual(["EXPO_PUBLIC_HERPAGES_API", "EXPO_PUBLIC_SIGN_IN_KEY", "EXPO_PUBLIC_SIGN_IN_URL"]);
    expect(project.state.bucket).toMatchObject({ id: BUCKET, public: false, file_size_limit: 10_485_760 });
  });

  it("names each thing that is wrong", async () => {
    await setUp(quiet, folder);
    Object.assign(project.state, { sharedSecret: true, tablesOpen: true, publicFiles: true });
    await db.admin.query("alter table hp.principals disable row level security; grant usage on schema hp to public; create role anon; grant hp_worker to hp_api_login");
    const found = (await problems()).join("\n");
    for (const words of [/Signing in: .*shared secret/, /Tables from outside: Anybody/, /Encrypted copies: .*read by anybody/, /Row security: Off for principals/, /Public roles: anon/, /API login: It can act as hp_worker/]) expect(found).toMatch(words);
    project.state.sharedSecret = false;
    project.state.emailSignIn = false;
    expect((await problems()).join()).toMatch(/Signing in by email is off/);
    expect(project.files.size).toBe(0);
  });

  it("makes public storage private again", async () => {
    await setUp(quiet, folder);
    project.state.bucket!.public = true;
    expect((await problems()).join()).toMatch(/storage is public/);
    await setUp(quiet, folder);
    expect(await problems()).toEqual([]);
  });

  it("stops at a changed step, and undoes a step that fails", async () => {
    await db.admin.query("grant create on schema public to project_owner");
    const owner = new pg.Client({ connectionString: db.ownerUrl });
    await owner.connect();
    try {
      const files = [{ version: "1", name: "one", sql: "create table public.one (id int)" }, { version: "2", name: "two", sql: "create table public.two (id int); select 1/0" }];
      await expect(migrate(owner, files)).rejects.toThrow(/step two failed and was undone/);
      expect((await owner.query("select to_regclass('public.one') is not null as one, to_regclass('public.two') is not null as two")).rows).toEqual([{ one: true, two: false }]);
      await expect(migrate(owner, [{ ...files[0]!, sql: "create table public.other (id int)" }])).rejects.toThrow(/changed after/);
      files[1]!.sql = "create table public.two (id int)";
      expect(await migrate(owner, files)).toEqual(["two"]);
      await expect(migrate(owner, [...files, { version: "0", name: "forgotten", sql: "select 1" }])).rejects.toThrow(/missing although later/);
    } finally {
      await owner.end();
    }
  });

  it("will not touch HerPages tables it did not make", async () => {
    await db.admin.query("create schema hp");
    await expect(setUp(quiet, folder)).rejects.toThrow(/already has HerPages tables/);
  });

  it("makes staff, who have to be adults, once", async () => {
    await setUp(quiet, folder);
    await expect(person(["editor@example.com", "--role", "editor"], quiet, folder)).rejects.toThrow(/Staff are adults/);
    await expect(person(["editor@example.com", "--adult", "--role", "queen"], quiet, folder)).rejects.toThrow(/no role queen/);
    const said: string[] = [];
    for (const _ of [1, 2]) await person(["editor@example.com", "--adult", "--role", "editor"], (line) => said.push(line), folder);
    expect(said.at(-1)).toContain(project.users.get("editor@example.com")!.code);
    const { rows } = await db.admin.query("select r.role, s.assurance_status from hp.staff_roles r join hp.policy_subjects s using (principal_id)");
    expect(rows).toEqual([{ role: "editor", assurance_status: "adult" }]);
  });

  it("switches the waiting parts on only for a project of made-up people, and remembers it", async () => {
    await setUp(quiet, folder);
    await expect(tryOut(quiet, folder)).rejects.toThrow(/expert reviews/);
    fillIn({ DATABASE_ADDRESS: db.ownerUrl, DATABASE_PASSWORD: "x", SUPABASE_URL: project.origin, STORAGE_REGION: "ap-south-1", MADE_UP_PEOPLE_ONLY: "yes" });
    const running = await tryOut(quiet, folder, undefined, { api: 4391, web: 4390 });
    try {
      const { items } = await (await fetch("http://127.0.0.1:4391/v1/notices")).json() as { items: { purpose: string }[] };
      expect(items.map((n) => n.purpose)).toContain("encrypted_backup");
    } finally {
      await running.stop();
    }
    fillIn({ DATABASE_ADDRESS: db.ownerUrl, DATABASE_PASSWORD: "x", SUPABASE_URL: project.origin, STORAGE_REGION: "ap-south-1" });
    expect((await problems()).join()).toMatch(/Use a new project for real ones/);
  });
});

it("finds the Android tools where Android Studio puts them", () => {
  const place = join("/made-up/home", "Android/Sdk", "platform-tools", "adb");
  expect(findAdb({ ANDROID_HOME: "", HOME: "/made-up/home" }, (path) => path === place, "linux")).toBe(place);
  expect(findAdb({}, () => false, "linux")).toBe("adb");
  // On Windows the file has another name and Android Studio another place.
  const onWindows = join("/made-up/AppData/Local", "Android/Sdk", "platform-tools", "adb.exe");
  expect(findAdb({ LOCALAPPDATA: "/made-up/AppData/Local" }, (path) => path === onWindows, "win32")).toBe(onWindows);
  expect(findAdb({}, () => false, "win32")).toBe("adb.exe");
});

it("applies the same steps the repository has", () => {
  expect(migrations().map((m) => m.name)).toContain("foundation");
});
