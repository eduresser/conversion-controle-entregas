"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { api } from "./api";
import { CUTOFF_REFERENCE_DATE, getTodayIsoDate } from "./labels";
import type { DemoUserItem, ReferenceMode, UserProfile } from "./types";

const STORAGE_TOKEN_KEY = "conversion_auth_token";
const STORAGE_USER_KEY = "conversion_auth_user";
const STORAGE_REF_DATE_KEY = "conversion_reference_date";
const STORAGE_REF_MODE_KEY = "conversion_reference_mode";

interface AuthContextValue {
  token: string | null;
  user: UserProfile | null;
  isHydrated: boolean;
  demoUsers: DemoUserItem[];
  referenceDate: string;
  referenceMode: ReferenceMode;
  loginWithCredentials: (
    email: string,
    password: string
  ) => Promise<{ ok: boolean; user?: UserProfile; error?: string }>;
  loginAsDemoUser: (
    demoUser: DemoUserItem
  ) => Promise<{ ok: boolean; user?: UserProfile; error?: string }>;
  logout: () => void;
  setReferencePreset: (mode: "cutoff" | "today") => void;
  setCustomReferenceDate: (isoDate: string) => void;
  applyReferenceParam: (refParam: string | null) => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function isValidIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isHydrated, setIsHydrated] = useState(false);
  const [demoUsers, setDemoUsers] = useState<DemoUserItem[]>([]);
  const [referenceDate, setReferenceDate] = useState<string>(
    CUTOFF_REFERENCE_DATE
  );
  const [referenceMode, setReferenceMode] = useState<ReferenceMode>("cutoff");

  const clearSession = useCallback(() => {
    setToken(null);
    setUser(null);
    try {
      window.localStorage.removeItem(STORAGE_TOKEN_KEY);
      window.localStorage.removeItem(STORAGE_USER_KEY);
    } catch (storageError) {
      console.warn("Não foi possível limpar dados locais da sessão", {
        errorName:
          storageError instanceof Error ? storageError.name : "StorageError",
      });
    }
  }, []);

  const persistSession = useCallback(
    (nextToken: string, nextUser: UserProfile) => {
      setToken(nextToken);
      setUser(nextUser);
      try {
        window.localStorage.setItem(STORAGE_TOKEN_KEY, nextToken);
        window.localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(nextUser));
      } catch (storageError) {
        console.warn("Não foi possível persistir sessão no navegador", {
          errorName:
            storageError instanceof Error ? storageError.name : "StorageError",
        });
      }
    },
    []
  );

  useEffect(() => {
    let active = true;

    async function hydrate() {
      try {
        const storedRefDate = window.localStorage.getItem(STORAGE_REF_DATE_KEY);
        const storedRefMode = window.localStorage.getItem(
          STORAGE_REF_MODE_KEY
        ) as ReferenceMode | null;

        if (storedRefMode === "today") {
          setReferenceMode("today");
          setReferenceDate(getTodayIsoDate());
        } else if (
          storedRefMode === "custom" &&
          storedRefDate &&
          isValidIsoDate(storedRefDate)
        ) {
          setReferenceMode("custom");
          setReferenceDate(storedRefDate);
        } else {
          setReferenceMode("cutoff");
          setReferenceDate(CUTOFF_REFERENCE_DATE);
        }

        const storedToken = window.localStorage.getItem(STORAGE_TOKEN_KEY);
        const storedUserJson = window.localStorage.getItem(STORAGE_USER_KEY);

        if (storedToken && storedUserJson) {
          const parsedUser = JSON.parse(storedUserJson) as UserProfile;
          if (active) {
            setToken(storedToken);
            setUser(parsedUser);
          }
          const meResult = await api.getMe(storedToken);
          if (active) {
            if (meResult.ok) {
              persistSession(storedToken, meResult.data);
            } else if (meResult.status === 401 || meResult.status === 403) {
              clearSession();
            }
          }
        }
      } catch (hydrationError) {
        console.warn("Falha ao restaurar estado inicial de sessão", {
          errorName:
            hydrationError instanceof Error
              ? hydrationError.name
              : "HydrationError",
        });
        if (active) {
          clearSession();
        }
      } finally {
        if (active) {
          setIsHydrated(true);
        }
      }
    }

    void hydrate();

    void api.listDemoUsers().then((res) => {
      if (active && res.ok) {
        setDemoUsers(res.data);
      }
    });

    return () => {
      active = false;
    };
  }, [clearSession, persistSession]);

  const loginWithCredentials = useCallback(
    async (
      email: string,
      password: string
    ): Promise<{ ok: boolean; user?: UserProfile; error?: string }> => {
      const cleanedEmail = email.trim().toLowerCase();
      if (!cleanedEmail || !cleanedEmail.includes("@")) {
        return {
          ok: false,
          error: "Informe um endereço de e-mail válido (ex.: analista@conversion.com.br).",
        };
      }
      if (!password || !password.trim()) {
        return {
          ok: false,
          error: "Informe a senha de acesso.",
        };
      }

      const result = await api.login({ email: cleanedEmail, password });
      if (!result.ok) {
        return { ok: false, error: result.error };
      }

      persistSession(result.data.access_token, result.data.user);
      return { ok: true, user: result.data.user };
    },
    [persistSession]
  );

  const loginAsDemoUser = useCallback(
    async (
      demoUser: DemoUserItem
    ): Promise<{ ok: boolean; user?: UserProfile; error?: string }> => {
      return loginWithCredentials(demoUser.email, demoUser.password_hint);
    },
    [loginWithCredentials]
  );

  const setReferencePreset = useCallback((mode: "cutoff" | "today") => {
    const resolvedDate =
      mode === "cutoff" ? CUTOFF_REFERENCE_DATE : getTodayIsoDate();
    setReferenceMode(mode);
    setReferenceDate(resolvedDate);
    try {
      window.localStorage.setItem(STORAGE_REF_MODE_KEY, mode);
      window.localStorage.setItem(STORAGE_REF_DATE_KEY, resolvedDate);
    } catch (storageError) {
      console.warn("Não foi possível salvar a data de referência", {
        errorName:
          storageError instanceof Error ? storageError.name : "StorageError",
      });
    }
  }, []);

  const setCustomReferenceDate = useCallback((isoDate: string) => {
    if (!isValidIsoDate(isoDate)) {
      return;
    }
    const nextMode: ReferenceMode =
      isoDate === CUTOFF_REFERENCE_DATE
        ? "cutoff"
        : isoDate === getTodayIsoDate()
          ? "today"
          : "custom";
    setReferenceMode(nextMode);
    setReferenceDate(isoDate);
    try {
      window.localStorage.setItem(STORAGE_REF_MODE_KEY, nextMode);
      window.localStorage.setItem(STORAGE_REF_DATE_KEY, isoDate);
    } catch (storageError) {
      console.warn("Não foi possível salvar a data personalizada", {
        errorName:
          storageError instanceof Error ? storageError.name : "StorageError",
      });
    }
  }, []);

  const applyReferenceParam = useCallback(
    (refParam: string | null) => {
      if (!refParam) {
        return;
      }
      if (refParam === "today") {
        setReferencePreset("today");
        return;
      }
      if (refParam === "cutoff" || refParam === CUTOFF_REFERENCE_DATE) {
        setReferencePreset("cutoff");
        return;
      }
      if (isValidIsoDate(refParam)) {
        setCustomReferenceDate(refParam);
      }
    },
    [setReferencePreset, setCustomReferenceDate]
  );

  const contextValue = useMemo<AuthContextValue>(
    () => ({
      token,
      user,
      isHydrated,
      demoUsers,
      referenceDate,
      referenceMode,
      loginWithCredentials,
      loginAsDemoUser,
      logout: clearSession,
      setReferencePreset,
      setCustomReferenceDate,
      applyReferenceParam,
    }),
    [
      token,
      user,
      isHydrated,
      demoUsers,
      referenceDate,
      referenceMode,
      loginWithCredentials,
      loginAsDemoUser,
      clearSession,
      setReferencePreset,
      setCustomReferenceDate,
      applyReferenceParam,
    ]
  );

  return (
    <AuthContext.Provider value={contextValue}>{children}</AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth deve ser utilizado dentro de AuthProvider.");
  }
  return ctx;
}
