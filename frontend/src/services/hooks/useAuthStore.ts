'use client';

import { create } from 'zustand';
import { z } from 'zod';
import { ApiEndpoints } from '@/http/ApiEndpoints';
import { ApiHttpClient } from '@/http/ApiHttpClient';

const STORAGE_KEY = 'railsathi_auth_session';

export interface AuthUser {
  userId: string;
  email: string;
  phone: string;
  fullName: string;
  initials: string;
  emergencyContact?: string | null;
}

interface AuthSession {
  accessToken: string;
  idToken: string;
  user: AuthUser;
}

interface RequestOtpResult {
  sent: boolean;
  email: string;
  channel: string;
  session?: string | null;
  devOtp?: string | null;
}

interface AuthState {
  hydrated: boolean;
  user: AuthUser | null;
  accessToken: string | null;
  hydrateAuth: () => void;
  requestOtp: (params: {
    email: string;
    fullName?: string;
    phone?: string;
    emergencyContact?: string;
  }) => Promise<RequestOtpResult>;
  verifyOtp: (params: {
    email: string;
    otp: string;
    session?: string | null;
    fullName?: string;
    phone?: string;
    emergencyContact?: string;
  }) => Promise<AuthUser>;
  logout: () => void;
}

const RequestOtpSchema = z.object({
  sent: z.boolean(),
  email: z.string(),
  channel: z.string(),
  session: z.string().nullable().optional(),
  devOtp: z.string().nullable().optional(),
});

const VerifyOtpSchema = z.object({
  accessToken: z.string().min(1),
  idToken: z.string().min(1),
  user: z.object({
    userId: z.string().min(1),
    email: z.string().min(1),
    phone: z.string(),
    fullName: z.string().min(1),
    initials: z.string().min(1),
    emergencyContact: z.string().nullable().optional(),
  }),
});

export const useAuthStore = create<AuthState>((set, get) => ({
  hydrated: false,
  user: null,
  accessToken: null,

  hydrateAuth: () => {
    if (get().hydrated) return;
    ApiHttpClient.setAuthTokenProvider(async () => get().accessToken);
    if (typeof window !== 'undefined') {
      const raw = window.sessionStorage.getItem(STORAGE_KEY);
      if (raw) {
        try {
          const parsed = JSON.parse(raw) as AuthSession;
          const token = parsed.idToken || parsed.accessToken;
          if (token && parsed.user) {
            set({ hydrated: true, user: parsed.user, accessToken: token });
            return;
          }
        } catch {
          // ignore invalid stored session
        }
      }
    }
    set({ hydrated: true });
  },

  requestOtp: async (params) => {
    return ApiHttpClient.request(ApiEndpoints.AUTH_OTP_REQUEST(), RequestOtpSchema, {
      method: 'POST',
      body: params,
    });
  },

  verifyOtp: async (params) => {
    const res = await ApiHttpClient.request(ApiEndpoints.AUTH_OTP_VERIFY(), VerifyOtpSchema, {
      method: 'POST',
      body: params,
    });
    const session: AuthSession = {
      accessToken: res.accessToken,
      idToken: res.idToken,
      user: res.user,
    };
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    }
    const token = res.idToken || res.accessToken;
    set({ user: res.user, accessToken: token, hydrated: true });
    return res.user;
  },

  logout: () => {
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem(STORAGE_KEY);
    }
    set({ user: null, accessToken: null });
  },
}));
