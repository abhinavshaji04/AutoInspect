import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { auth, isFirebaseConfigured } from '../config/firebase';
import { checkOwnerBootstrapFromFirestore, fetchUserProfile, logoutUser } from '../services/authService';
import { DEFAULT_COMPANY_SETTINGS, getCompanySettings } from '../services/settingsService';
import type { CompanySettings, UserProfile } from '../types/models';
import { getFriendlyErrorMessage } from '../utils/errorHandling';

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  profile: UserProfile | null;
  settings: CompanySettings;
  loading: boolean;
  authError: string | null;
  refreshProfile: () => Promise<void>;
  refreshSettings: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<CompanySettings>(DEFAULT_COMPANY_SETTINGS);
  const [loading, setLoading] = useState<boolean>(isFirebaseConfigured);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadUserAndSettings = useCallback(async (fbUser: FirebaseUser) => {
    setAuthError(null);
    try {
      let userProfile = await fetchUserProfile(fbUser.uid);
      if (!userProfile) {
        // Retry briefly in case Owner bootstrap batch write is still committing
        await new Promise((r) => setTimeout(r, 700));
        userProfile = await fetchUserProfile(fbUser.uid);
      }
      if (!userProfile) {
        const ownerReady = await checkOwnerBootstrapFromFirestore().catch(() => true);
        setAuthError(
          ownerReady
            ? 'User profile record not found in Firestore. Contact your administrator.'
            : 'Platform Owner setup is not completed in Firestore yet. Open /setup-owner to initialize your Owner profile.'
        );
        setProfile(null);
        return;
      }
      if (!userProfile.active) {
        setAuthError('Your account has been deactivated. Please contact your platform administrator.');
        await logoutUser().catch(() => undefined);
        setProfile(null);
        return;
      }
      setProfile(userProfile);

      const companySettings = await getCompanySettings().catch(() => DEFAULT_COMPANY_SETTINGS);
      setSettings(companySettings);
    } catch (err) {
      setAuthError(getFriendlyErrorMessage(err, 'Failed to load user profile from Firestore.'));
      setProfile(null);
    }
  }, []);

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        setLoading(true);
        await loadUserAndSettings(user);
        setLoading(false);
      } else {
        setProfile(null);
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [loadUserAndSettings]);

  const refreshProfile = useCallback(async () => {
    if (firebaseUser) {
      await loadUserAndSettings(firebaseUser);
    }
  }, [firebaseUser, loadUserAndSettings]);

  const refreshSettings = useCallback(async () => {
    const latest = await getCompanySettings();
    setSettings(latest);
  }, []);

  const logout = useCallback(async () => {
    await logoutUser();
    setProfile(null);
    setFirebaseUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        settings,
        loading,
        authError,
        refreshProfile,
        refreshSettings,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

