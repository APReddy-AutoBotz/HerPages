# Encrypted copy: archive format 1

**Status:** implemented and tested with synthetic data. Independent cryptographic review (O-03, G2) has not happened, so real private data must not depend on it yet.

This document lets someone open a HerPages copy without HerPages, as long as they have the 24 recovery words.

## What it is

A text file named `herpages-YYYY-MM-DD.herpages`. Each line is one JSON value in ASCII. The order is fixed:

| Line | Content | Locked with |
|---|---|---|
| 1 | Header: `format`, `version`, `created_at`, `instructions`. Readable by anyone | Nothing |
| 2 | Recovery package: the vault root key | The recovery secret |
| 3 | Archive key, random for every copy | The vault root key |
| 4 onwards | Record batches (up to 200 rows of one table) and photos | The archive key |
| Last | Manifest: schema version, row counts, and the ID, kind and SHA-256 of every object in order | The archive key |

What the file reveals without the words: when the copy was made, roughly how much it holds, the size of each photo, and random IDs. It never contains the words.

## Keys

1. **Recovery secret:** 256 random bits, written as 24 English words with BIP-39. The words are an encoding with a checksum. No key-stretching is applied because nobody chooses the secret.
2. **Vault root key:** 256 random bits, kept inside the encrypted database on the phone. New recovery words create a new root key and raise the key epoch; older copies still open with the older words.
3. **Archive key:** 256 random bits per copy.
4. **Photo keys:** 256 random bits per photo, stored in the media records. A photo object contains the same encrypted file that is kept on the phone.

## Sealed lines

Lines 2 onwards follow [`vault-envelope.schema.json`](../../contracts/vault-envelope.schema.json). The cipher is AES-256-GCM with a random 12-byte nonce; `ciphertext_b64` ends with the 16-byte tag. The authenticated data joins five fields, each preceded by its length as two bytes, big-endian: vault ID (16 bytes), object ID (16 bytes), key epoch (4 bytes, big-endian), format version, purpose. Purposes are `vault_recovery_v1`, `archive_key_v1`, `archive_records_v1`, `archive_photo_v1` and `archive_manifest_v1`.

A record batch decrypts to `{"table": "...", "rows": [{...}]}` in UTF-8. A photo object decrypts to a file with a 12-byte nonce, a 16-byte tag and the ciphertext, using the `data_key` from its media record, the `personal` collection ID as vault ID, epoch 1 and purpose `vault_photo_v1`.

## Cloud backup

An encrypted cloud backup is the same text cut into pieces, with one difference: photos are listed in the manifest as `photo_file`, with the SHA-256 of the encrypted file, and stored next to it. A separate small JSON file holds the recovery package and an index sealed with the vault key (purpose `backup_index_v1`): backup number, time, public recovery key and the pieces in order. A file a person saves themselves never uses `photo_file`, and one that does is refused as incomplete.

## Rules for reading

- Refuse a newer `version` or `schema_version`.
- Check every tag, digest, vault ID and epoch.
- Refuse the whole copy if the last object is not a manifest, or if any object is missing, repeated, moved or not listed.
- Restore into an empty, separate database. Make it the real one only when everything has passed. On any failure delete it.

The tests in `packages/vault-archive` cover each rule, along with wrong words and a clean second device.

## Limits

Someone with both the file and the words can read everything. HerPages cannot open a copy, reset the words or withdraw a copy that was given away. Deleting a Page does not change copies made earlier.
