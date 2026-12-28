// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { createHash, verify } from "crypto";
import { closeSync, createReadStream, openSync, readSync } from "fs";

export interface SignedInstaller {
  version: string | undefined;
  signature: unknown;
  file: string;
  publicKey: string;
}

export const updateSignatureMessage = (version: string, sha512: string): string =>
  `shanflow-update-v1:${version}:${sha512}`;

export async function sha512Base64(file: string): Promise<string> {
  const hash = createHash("sha512");
  for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
  return hash.digest("base64");
}

function sha512Base64Sync(file: string): string {
  const hash = createHash("sha512");
  const chunk = Buffer.allocUnsafe(4 * 1024 * 1024);
  const fd = openSync(file, "r");
  try {
    for (let read = readSync(fd, chunk); read > 0; read = readSync(fd, chunk)) hash.update(chunk.subarray(0, read));
  } finally {
    closeSync(fd);
  }
  return hash.digest("base64");
}

export const NO_SIGNATURE = "the update carries no signature";

const keySigned = (message: string, signature: string, publicKey: string): boolean =>
  verify(null, Buffer.from(message), publicKey, Buffer.from(signature, "base64"));

export function releaseKeySigned(message: string, signature: unknown, publicKey: string): boolean {
  if (typeof signature !== "string" || !signature) return false;
  try {
    return keySigned(message, signature, publicKey);
  } catch {
    return false;
  }
}

const unreadable = (err: unknown): string => `the update's signature could not be checked: ${String(err)}`;

function refusal({ version, signature, publicKey }: SignedInstaller, sha512: string): string | null {
  if (!version) return "the update has no version";
  if (typeof signature !== "string" || !signature) return NO_SIGNATURE;
  try {
    return keySigned(updateSignatureMessage(version, sha512), signature, publicKey)
      ? null
      : "the update's signature does not match";
  } catch (err) {
    return unreadable(err);
  }
}

export const verifyUpdateSignature = (update: SignedInstaller): Promise<string | null> =>
  sha512Base64(update.file).then((sha512) => refusal(update, sha512), unreadable);

export function verifyUpdateSignatureSync(update: SignedInstaller): string | null {
  try {
    return refusal(update, sha512Base64Sync(update.file));
  } catch (err) {
    return unreadable(err);
  }
}
