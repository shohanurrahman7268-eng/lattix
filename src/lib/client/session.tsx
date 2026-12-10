"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/client/api";
import { base64ToBytes, bytesToBase64 } from "@/lib/bytes";
import { unlockWithPassword, type UnlockedSecrets, type VaultRecord } from "@/lib/crypto/vault";

export interface Account {
  id: string;
  email: string;
  totpEnabled: boolean;
}

type Status = "loading" | "anonymous" | "locked" | "unlocked";

interface SessionValue {
  status: Status;
  user: Account | null;
  vault: VaultRecord | null;
  dek: Uint8Array | null;
  dsaSecretKey: Uint8Array | null;
  dsaPublicKey: Uint8Array | null;
  unlock: (password: string) => Promise<void>;
  adopt: (user: Account, vault: VaultRecord, secrets: UnlockedSecrets) => void;
  lock: () => void;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);
const DEK_KEY = "lattix.dek";
const DSA_KEY = "lattix.dsa";
const PUB_KEY = "lattix.dsaPub";

function readStored(): Pick<SessionValue, "dek" | "dsaSecretKey" | "dsaPublicKey"> | null {
  const dek = sessionStorage.getItem(DEK_KEY);
  const dsa = sessionStorage.getItem(DSA_KEY);
  const pub = sessionStorage.getItem(PUB_KEY);
  if (!dek || !dsa || !pub) return null;
  try {
    const dekBytes = base64ToBytes(dek);
    if (dekBytes.length !== 32) return null;
    return {
      dek: dekBytes,
      dsaSecretKey: base64ToBytes(dsa),
      dsaPublicKey: base64ToBytes(pub),
    };
  } catch {
    return null;
  }
}

function persist(secrets: UnlockedSecrets) {
  sessionStorage.setItem(DEK_KEY, bytesToBase64(secrets.dek));
  sessionStorage.setItem(DSA_KEY, bytesToBase64(secrets.dsaSecretKey));
  sessionStorage.setItem(PUB_KEY, bytesToBase64(secrets.dsaPublicKey));
}

function clearStored() {
  sessionStorage.removeItem(DEK_KEY);
  sessionStorage.removeItem(DSA_KEY);
  sessionStorage.removeItem(PUB_KEY);
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<Status>("loading");
  const [user, setUser] = useState<Account | null>(null);
  const [vault, setVault] = useState<VaultRecord | null>(null);
  const [keys, setKeys] = useState<Pick<SessionValue, "dek" | "dsaSecretKey" | "dsaPublicKey"> | null>(null);

  const refresh = useCallback(async () => {
    try {
      const data = await api<{ user: Account; vault: VaultRecord }>("/api/auth/me");
      setUser(data.user);
      setVault(data.vault);
      const stored = readStored();
      setKeys(stored);
      setStatus(stored ? "unlocked" : "locked");
    } catch {
      clearStored();
      setUser(null);
      setVault(null);
      setKeys(null);
      setStatus("anonymous");
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const adopt = useCallback((nextUser: Account, nextVault: VaultRecord, secrets: UnlockedSecrets) => {
    persist(secrets);
    setUser(nextUser);
    setVault(nextVault);
    setKeys({ dek: secrets.dek, dsaSecretKey: secrets.dsaSecretKey, dsaPublicKey: secrets.dsaPublicKey });
    setStatus("unlocked");
  }, []);

  const unlock = useCallback(
    async (password: string) => {
      if (!vault) throw new Error("Sign in first.");
      const secrets = await unlockWithPassword(vault, password);
      adopt(user ?? { id: "", email: "", totpEnabled: false }, vault, secrets);
    },
    [adopt, user, vault],
  );

  const lock = useCallback(() => {
    clearStored();
    setKeys(null);
    setStatus(user ? "locked" : "anonymous");
  }, [user]);

  const logout = useCallback(async () => {
    try {
      await api("/api/auth/logout", { method: "POST", body: {} });
    } catch {
      // The local key is cleared either way.
    }
    clearStored();
    setUser(null);
    setVault(null);
    setKeys(null);
    setStatus("anonymous");
  }, []);

  const value = useMemo<SessionValue>(
    () => ({
      status,
      user,
      vault,
      dek: keys?.dek ?? null,
      dsaSecretKey: keys?.dsaSecretKey ?? null,
      dsaPublicKey: keys?.dsaPublicKey ?? null,
      unlock,
      adopt,
      lock,
      logout,
      refresh,
    }),
    [status, user, vault, keys, unlock, adopt, lock, logout, refresh],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession outside provider");
  return value;
}
