import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { api } from "../services/api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const token = localStorage.getItem("it-support-token");
    const reset = () => {
      if (active) {
        setUser(null);
        setLoading(false);
      }
    };
    window.addEventListener("it-support:unauthorized", reset);

    if (!token) {
      setLoading(false);
    } else {
      api
        .get("/auth/me")
        .then(({ data }) => {
          if (active) setUser(data);
        })
        .catch(() => {
          localStorage.removeItem("it-support-token");
          if (active) setUser(null);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }

    return () => {
      active = false;
      window.removeEventListener("it-support:unauthorized", reset);
    };
  }, []);

  const value = useMemo(
    () => ({
      user,
      loading,
      async signIn(email, password) {
        const { data } = await api.post("/auth/login", { email, password });
        localStorage.setItem("it-support-token", data.access_token);
        setUser(data.user);
        return data.user;
      },
      signOut() {
        localStorage.removeItem("it-support-token");
        setUser(null);
      },
    }),
    [user, loading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider.");
  return context;
}
