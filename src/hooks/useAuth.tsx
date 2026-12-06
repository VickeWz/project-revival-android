import type React from 'react';
import { useState, useEffect, createContext, useContext, ReactNode } from 'react';
import { User, Session } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { clearNotifications } from '@/services/localNotifications';

interface Profile {
  id: string;
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  role: 'parent' | 'child';
  onboarding_complete: boolean;
}

interface AuthContextType {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  signUp: (email: string, password: string, displayName: string, role: 'parent' | 'child', birthYear?: number | null) => Promise<{ error: Error | null; needsConfirmation?: boolean }>;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

// Keep one context instance across hot reloads so provider and consumers always match.
const g = globalThis as { __gamerunAuthCtx?: React.Context<AuthContextType | undefined> };
const AuthContext = (g.__gamerunAuthCtx ??= createContext<AuthContextType | undefined>(undefined));

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchProfile = async (userId: string) => {
    try {
      const { data } = await supabase
        .from('profiles')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();

      setProfile(data as Profile | null);
    } catch (error) {
      setProfile(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // Set up auth state listener FIRST
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        setSession(session);
        setUser(session?.user ?? null);

        if (session?.user) {
          const id = session.user.id;
          // Defer: querying inside this callback can deadlock the auth client.
          setTimeout(() => fetchProfile(id), 0);
        } else {
          setProfile(null);
          setLoading(false);
        }
      }
    );

    // THEN check for existing session
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setUser(session?.user ?? null);
      
      if (session?.user) {
        fetchProfile(session.user.id);
      } else {
        setLoading(false);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const signUp = async (email: string, password: string, displayName: string, role: 'parent' | 'child', birthYear: number | null = null) => {
    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: window.location.origin,
          // Profile (and a child's screen-time balance and birth year) is created by a database trigger.
          data: { display_name: displayName, role, ...(role === 'child' && birthYear !== null ? { birth_year: birthYear } : {}) },
        },
      });

      if (error) throw error;

      return { error: null, needsConfirmation: !data.session };
    } catch (error) {
      return { error: error as Error };
    }
  };

  const refreshProfile = async () => {
    const { data } = await supabase.auth.getUser();
    if (data.user) await fetchProfile(data.user.id);
  };

  const signIn = async (email: string, password: string) => {
  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) throw error;

    if (data.user) {
      await fetchProfile(data.user.id); // ✅ fetch profile immediately after login
    }

    return { error: null };
  } catch (error) {
    return { error: error as Error };
  }
};


  const signOut = async () => {
    // The phone keeps scheduled notifications after sign-out unless GameRun removes them.
    await clearNotifications();
    await supabase.auth.signOut();
    setUser(null);
    setSession(null);
    setProfile(null);
  };

  return (
    <AuthContext.Provider value={{ user, session, profile, loading, signUp, signIn, signOut, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

const fallbackAuth: AuthContextType = {
  user: null, session: null, profile: null, loading: true,
  signUp: async () => ({ error: new Error('Auth not ready') }),
  signIn: async () => ({ error: new Error('Auth not ready') }),
  signOut: async () => {},
  refreshProfile: async () => {},
};

export function useAuth() {
  const context = useContext(AuthContext);
  // Outside a provider (e.g. mid hot-reload) behave as "still loading" instead of crashing.
  return context ?? fallbackAuth;
}
