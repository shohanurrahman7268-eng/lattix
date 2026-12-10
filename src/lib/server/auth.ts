import { Secret, TOTP } from "otpauth";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { utf8, timingSafeEqual } from "@/lib/bytes";
import { parseRecoveryKey, recoveryVerifier, type VaultRecord } from "@/lib/crypto/vault";
import { getDb, type Query } from "@/lib/server/db";
import { HttpError, newSessionMaterial, readCookie } from "@/lib/server/http";
import { hashPassword, verifyPassword } from "@/lib/server/password";
import { rateLimit } from "@/lib/server/rate-limit";
import { decryptTotpSecret, encryptTotpSecret } from "@/lib/server/totp-secret";
import type { z } from "zod";
import type {
  passwordSchema,
  recoverFinishSchema,
  recoverStartSchema,
  recoveryRotateSchema,
  signupSchema,
} from "@/lib/server/validators";

const SESSION_MS = 1000 * 60 * 60 * 24 * 14;
const CHALLENGE_MS = 1000 * 60 * 5;
const RECOVERY_MS = 1000 * 60 * 10;

export interface PublicUser {
  id: string;
  email: string;
  totpEnabled: boolean;
}

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  totp_secret_enc: string | null;
  totp_enabled: boolean | string | number;
  last_totp_step: number | null;
}

interface VaultRow {
  user_id: string;
  kdf_salt: string;
  kdf_memory: number;
  kdf_iterations: number;
  kdf_parallelism: number;
  encrypted_private_keys: string;
  kem_public_key: string;
  kem_ciphertext: string;
  x25519_public_key: string;
  eph_public_key: string;
  wrapped_dek: string;
  recovery_envelope: string;
  recovery_verifier: string;
  dsa_public_key: string;
  crypto_version: number;
}

export interface SessionContext {
  user: PublicUser;
  csrfSecret: string;
  vault: VaultRecord;
}

function tokenHash(token: string): string {
  return bytesToHex(sha256(utf8(token)));
}

function asBool(value: unknown): boolean {
  return value === true || value === "t" || value === "true" || value === 1;
}

function publicUser(row: UserRow): PublicUser {
  return { id: row.id, email: row.email, totpEnabled: asBool(row.totp_enabled) };
}

export function vaultFromRow(row: VaultRow): VaultRecord {
  return {
    kdfSalt: row.kdf_salt,
    kdfMemory: Number(row.kdf_memory),
    kdfIterations: Number(row.kdf_iterations),
    kdfParallelism: Number(row.kdf_parallelism),
    encryptedPrivateKeys: row.encrypted_private_keys,
    kemPublicKey: row.kem_public_key,
    kemCiphertext: row.kem_ciphertext,
    x25519PublicKey: row.x25519_public_key,
    ephPublicKey: row.eph_public_key,
    wrappedDek: row.wrapped_dek,
    recoveryEnvelope: row.recovery_envelope,
    recoveryVerifier: row.recovery_verifier,
    dsaPublicKey: row.dsa_public_key,
    cryptoVersion: Number(row.crypto_version),
  };
}

async function findUser(email: string): Promise<UserRow | null> {
  const db = await getDb();
  const rows = await db.query<UserRow>("SELECT * FROM users WHERE email = $1", [email.trim().toLowerCase()]);
  return rows[0] ?? null;
}

async function userById(id: string): Promise<UserRow | null> {
  const db = await getDb();
  const rows = await db.query<UserRow>("SELECT * FROM users WHERE id = $1", [id]);
  return rows[0] ?? null;
}

async function loadVault(query: Query, userId: string): Promise<VaultRecord> {
  const rows = await query<VaultRow>("SELECT * FROM vaults WHERE user_id = $1", [userId]);
  const row = rows[0];
  if (!row) throw new HttpError(500, "Vault is missing.");
  return vaultFromRow(row);
}

function insertVault(query: Query, userId: string, vault: VaultRecord): Promise<unknown[]> {
  return query(
    `INSERT INTO vaults (
      user_id, kdf_salt, kdf_memory, kdf_iterations, kdf_parallelism, encrypted_private_keys,
      kem_public_key, kem_ciphertext, x25519_public_key, eph_public_key, wrapped_dek,
      recovery_envelope, recovery_verifier, dsa_public_key, crypto_version
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
    [
      userId,
      vault.kdfSalt,
      vault.kdfMemory,
      vault.kdfIterations,
      vault.kdfParallelism,
      vault.encryptedPrivateKeys,
      vault.kemPublicKey,
      vault.kemCiphertext,
      vault.x25519PublicKey,
      vault.ephPublicKey,
      vault.wrappedDek,
      vault.recoveryEnvelope,
      vault.recoveryVerifier,
      vault.dsaPublicKey,
      vault.cryptoVersion,
    ],
  );
}

async function issueSession(userId: string): Promise<{ token: string; csrf: string }> {
  const db = await getDb();
  const material = newSessionMaterial();
  await db.query(
    `INSERT INTO sessions (token_hash, user_id, csrf_secret, expires_at) VALUES ($1, $2, $3, $4)`,
    [tokenHash(material.token), userId, material.csrf, new Date(Date.now() + SESSION_MS).toISOString()],
  );
  return material;
}

export async function signup(input: z.infer<typeof signupSchema>, ip: string): Promise<{
  user: PublicUser;
  token: string;
  csrf: string;
  vault: VaultRecord;
}> {
  await rateLimit(`signup:${ip}`, 8, 60 * 60 * 1000);
  const email = input.email.trim().toLowerCase();
  const existing = await findUser(email);
  if (existing) throw new HttpError(409, "An account with that email already exists.");
  const passwordHash = await hashPassword(input.password);
  const id = crypto.randomUUID();
  const db = await getDb();
  await db.transaction(async (query) => {
    await query(
      `INSERT INTO users (id, email, password_hash) VALUES ($1, $2, $3)`,
      [id, email, passwordHash],
    );
    await insertVault(query, id, input.vault);
  });
  const session = await issueSession(id);
  return {
    user: { id, email, totpEnabled: false },
    token: session.token,
    csrf: session.csrf,
    vault: input.vault,
  };
}

export async function login(email: string, password: string, ip: string): Promise<
  | { totpRequired: true; challengeToken: string }
  | { totpRequired: false; user: PublicUser; token: string; csrf: string; vault: VaultRecord }
> {
  const normalized = email.trim().toLowerCase();
  await rateLimit(`login:${ip}:${normalized}`, 8, 15 * 60 * 1000);
  const user = await findUser(normalized);
  const ok = await verifyPassword(password, user?.password_hash ?? null);
  if (!user || !ok) throw new HttpError(401, "Email or password is wrong.");
  if (asBool(user.totp_enabled)) {
    const challenge = crypto.randomUUID() + crypto.randomUUID().replace(/-/g, "");
    const db = await getDb();
    await db.query("DELETE FROM login_challenges WHERE user_id = $1 OR expires_at < NOW()", [user.id]);
    await db.query(
      `INSERT INTO login_challenges (token_hash, user_id, expires_at) VALUES ($1, $2, $3)`,
      [tokenHash(challenge), user.id, new Date(Date.now() + CHALLENGE_MS).toISOString()],
    );
    return { totpRequired: true, challengeToken: challenge };
  }
  const db = await getDb();
  const vault = await loadVault(db.query, user.id);
  const session = await issueSession(user.id);
  return { totpRequired: false, user: publicUser(user), token: session.token, csrf: session.csrf, vault };
}

export async function completeTotp(challengeToken: string, code: string, ip: string): Promise<{
  user: PublicUser;
  token: string;
  csrf: string;
  vault: VaultRecord;
}> {
  await rateLimit(`totp:${ip}`, 8, 15 * 60 * 1000);
  const db = await getDb();
  const rows = await db.query<{ user_id: string }>(
    "SELECT user_id FROM login_challenges WHERE token_hash = $1 AND expires_at > NOW()",
    [tokenHash(challengeToken)],
  );
  const challenge = rows[0];
  if (!challenge) throw new HttpError(401, "That sign-in step expired. Log in again.");
  const user = await userById(challenge.user_id);
  if (!user || !user.totp_secret_enc) throw new HttpError(401, "Two-factor authentication is not available.");
  const secret = decryptTotpSecret(user.totp_secret_enc, user.id);
  const step = verifyTotp(secret, code, user.last_totp_step);
  await db.query("UPDATE users SET last_totp_step = $1, updated_at = NOW() WHERE id = $2", [step, user.id]);
  await db.query("DELETE FROM login_challenges WHERE token_hash = $1", [tokenHash(challengeToken)]);
  const vault = await loadVault(db.query, user.id);
  const session = await issueSession(user.id);
  return { user: publicUser({ ...user, totp_enabled: true }), token: session.token, csrf: session.csrf, vault };
}

export async function readSession(req: Request): Promise<SessionContext | null> {
  const token = readCookie(req, "lattix_session");
  if (!token) return null;
  const db = await getDb();
  const rows = await db.query<{ user_id: string; csrf_secret: string }>(
    "SELECT user_id, csrf_secret FROM sessions WHERE token_hash = $1 AND expires_at > NOW()",
    [tokenHash(token)],
  );
  const session = rows[0];
  if (!session) return null;
  const user = await userById(session.user_id);
  if (!user) return null;
  const vault = await loadVault(db.query, user.id);
  return { user: publicUser(user), csrfSecret: session.csrf_secret, vault };
}

export async function requireSession(req: Request): Promise<SessionContext> {
  const session = await readSession(req);
  if (!session) throw new HttpError(401, "Log in again.");
  return session;
}

export async function destroySession(req: Request): Promise<void> {
  const token = readCookie(req, "lattix_session");
  if (!token) return;
  const db = await getDb();
  await db.query("DELETE FROM sessions WHERE token_hash = $1", [tokenHash(token)]);
}

export function beginTotpSetup(email: string): { base32: string; uri: string } {
  const secret = new Secret({ size: 20 });
  const totp = new TOTP({
    issuer: "Lattix",
    label: email,
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret,
  });
  return { base32: secret.base32, uri: totp.toString() };
}

export async function storePendingTotp(userId: string, base32: string): Promise<void> {
  const db = await getDb();
  const user = await userById(userId);
  if (!user) throw new HttpError(401, "Log in again.");
  if (asBool(user.totp_enabled)) throw new HttpError(409, "Two-factor authentication is already on.");
  await db.query("UPDATE users SET totp_secret_enc = $1, updated_at = NOW() WHERE id = $2", [
    encryptTotpSecret(base32, userId),
    userId,
  ]);
}

export async function enableTotp(userId: string, code: string): Promise<void> {
  const user = await userById(userId);
  if (!user?.totp_secret_enc) throw new HttpError(400, "Start two-factor setup first.");
  const secret = decryptTotpSecret(user.totp_secret_enc, user.id);
  const step = verifyTotp(secret, code, user.last_totp_step);
  const db = await getDb();
  await db.query(
    "UPDATE users SET totp_enabled = TRUE, last_totp_step = $1, updated_at = NOW() WHERE id = $2",
    [step, userId],
  );
}

export async function disableTotp(userId: string, password: string, code: string): Promise<void> {
  const user = await userById(userId);
  if (!user) throw new HttpError(401, "Log in again.");
  const ok = await verifyPassword(password, user.password_hash);
  if (!ok) throw new HttpError(401, "Password is wrong.");
  if (!asBool(user.totp_enabled) || !user.totp_secret_enc) throw new HttpError(400, "Two-factor authentication is off.");
  const secret = decryptTotpSecret(user.totp_secret_enc, user.id);
  verifyTotp(secret, code, user.last_totp_step);
  const db = await getDb();
  await db.query(
    "UPDATE users SET totp_enabled = FALSE, totp_secret_enc = NULL, last_totp_step = NULL, updated_at = NOW() WHERE id = $1",
    [userId],
  );
}

export async function changePassword(userId: string, input: z.infer<typeof passwordSchema>, ip: string): Promise<void> {
  await rateLimit(`password:${ip}:${userId}`, 5, 60 * 60 * 1000);
  const user = await userById(userId);
  if (!user) throw new HttpError(401, "Log in again.");
  const ok = await verifyPassword(input.currentPassword, user.password_hash);
  if (!ok) throw new HttpError(401, "Current password is wrong.");
  const passwordHash = await hashPassword(input.newPassword);
  const db = await getDb();
  await db.transaction(async (query) => {
    await query("UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2", [passwordHash, userId]);
    await query(
      `UPDATE vaults SET kdf_salt = $1, kdf_memory = $2, kdf_iterations = $3, kdf_parallelism = $4,
        encrypted_private_keys = $5, updated_at = NOW() WHERE user_id = $6`,
      [input.kdfSalt, input.kdfMemory, input.kdfIterations, input.kdfParallelism, input.encryptedPrivateKeys, userId],
    );
  });
}

export async function rotateRecoveryKey(userId: string, input: z.infer<typeof recoveryRotateSchema>): Promise<void> {
  const user = await userById(userId);
  if (!user) throw new HttpError(401, "Log in again.");
  const ok = await verifyPassword(input.currentPassword, user.password_hash);
  if (!ok) throw new HttpError(401, "Password is wrong.");
  const db = await getDb();
  await db.query(
    "UPDATE vaults SET recovery_envelope = $1, recovery_verifier = $2, updated_at = NOW() WHERE user_id = $3",
    [input.recoveryEnvelope, input.recoveryVerifier, userId],
  );
}

export async function startRecovery(input: z.infer<typeof recoverStartSchema>, ip: string): Promise<{
  recoveryToken: string;
  vault: VaultRecord;
}> {
  const email = input.email.trim().toLowerCase();
  await rateLimit(`recover:${ip}:${email}`, 5, 60 * 60 * 1000);
  const user = await findUser(email);
  let presented = "";
  try {
    presented = recoveryVerifier(parseRecoveryKey(input.recoveryKey));
  } catch {
    presented = "";
  }
  const db = await getDb();
  const vaultRow = user
    ? (await db.query<VaultRow>("SELECT * FROM vaults WHERE user_id = $1", [user.id]))[0]
    : undefined;
  const stored = vaultRow?.recovery_verifier ?? "0".repeat(64);
  const match = presented.length === 64 && timingSafeEqual(utf8(presented), utf8(stored));
  if (!user || !vaultRow || !match) throw new HttpError(401, "Email or recovery key is wrong.");
  const token = crypto.randomUUID() + crypto.randomUUID().replace(/-/g, "");
  await db.query("DELETE FROM recovery_challenges WHERE user_id = $1 OR expires_at < NOW()", [user.id]);
  await db.query(
    "INSERT INTO recovery_challenges (token_hash, user_id, expires_at) VALUES ($1, $2, $3)",
    [tokenHash(token), user.id, new Date(Date.now() + RECOVERY_MS).toISOString()],
  );
  return { recoveryToken: token, vault: vaultFromRow(vaultRow) };
}

export async function finishRecovery(input: z.infer<typeof recoverFinishSchema>): Promise<{
  user: PublicUser;
  token: string;
  csrf: string;
  vault: VaultRecord;
}> {
  const db = await getDb();
  const rows = await db.query<{ user_id: string }>(
    "SELECT user_id FROM recovery_challenges WHERE token_hash = $1 AND expires_at > NOW()",
    [tokenHash(input.recoveryToken)],
  );
  const challenge = rows[0];
  if (!challenge) throw new HttpError(401, "Recovery expired. Start again.");
  const user = await userById(challenge.user_id);
  if (!user) throw new HttpError(401, "Recovery expired. Start again.");
  const passwordHash = await hashPassword(input.newPassword);
  await db.transaction(async (query) => {
    await query("UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2", [passwordHash, user.id]);
    await query(
      `UPDATE vaults SET kdf_salt = $1, kdf_memory = $2, kdf_iterations = $3, kdf_parallelism = $4,
        encrypted_private_keys = $5, updated_at = NOW() WHERE user_id = $6`,
      [input.kdfSalt, input.kdfMemory, input.kdfIterations, input.kdfParallelism, input.encryptedPrivateKeys, user.id],
    );
    await query("DELETE FROM recovery_challenges WHERE user_id = $1", [user.id]);
    await query("DELETE FROM sessions WHERE user_id = $1", [user.id]);
  });
  const vault = await loadVault(db.query, user.id);
  const session = await issueSession(user.id);
  return { user: publicUser(user), token: session.token, csrf: session.csrf, vault };
}

export async function deleteAccount(userId: string, password: string): Promise<void> {
  const user = await userById(userId);
  if (!user) throw new HttpError(401, "Log in again.");
  const ok = await verifyPassword(password, user.password_hash);
  if (!ok) throw new HttpError(401, "Password is wrong.");
  const db = await getDb();
  await db.query("DELETE FROM users WHERE id = $1", [userId]);
}

function verifyTotp(base32: string, code: string, lastStep: number | null): number {
  const totp = new TOTP({
    issuer: "Lattix",
    label: "Lattix",
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret: Secret.fromBase32(base32),
  });
  const delta = totp.validate({ token: code.replace(/\s/g, ""), window: 1 });
  if (delta === null) throw new HttpError(401, "That authentication code is wrong.");
  const step = Math.floor(Date.now() / 1000 / 30) + delta;
  if (lastStep != null && step <= Number(lastStep)) {
    throw new HttpError(401, "That authentication code was already used.");
  }
  return step;
}

export function currentTotp(base32: string): string {
  const totp = new TOTP({
    issuer: "Lattix",
    label: "Lattix",
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret: Secret.fromBase32(base32),
  });
  return totp.generate();
}
