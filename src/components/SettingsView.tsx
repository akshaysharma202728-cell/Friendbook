import React, { useState } from 'react';
import { sendEmailVerification, sendPasswordResetEmail } from 'firebase/auth';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { KeyRound, Lock, Moon, ShieldCheck, Sun } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { auth, db, formatReadableError } from '../lib/firebase';
import type { VisibilityType } from '../types/social';

interface SettingsViewProps {
  onToast: (msg: string) => void;
}

export function SettingsView({ onToast }: SettingsViewProps) {
  const { firebaseUser, profile, privateInfo, darkMode, toggleDarkMode } = useAuth();
  const [phone, setPhone] = useState(privateInfo?.phone || '');
  const [defaultVis, setDefaultVis] = useState<VisibilityType>(privateInfo?.privacyFeedDefault || 'public');
  const [storyPrivacy, setStoryPrivacy] = useState<'public' | 'friends'>(privateInfo?.storyPrivacy || 'public');
  const [saving, setSaving] = useState(false);

  if (!profile || !firebaseUser) return null;

  const handleSavePrivacy = async () => {
    setSaving(true);
    try {
      await updateDoc(doc(db, 'users', profile.uid, 'private', 'info'), {
        phone: phone.trim().slice(0, 40),
        privacyFeedDefault: defaultVis,
        storyPrivacy,
        updatedAt: serverTimestamp(),
      });
      onToast('Privacy preferences saved.');
    } catch (err) {
      onToast(formatReadableError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-5 space-y-5">
        <div>
          <h2 className="font-display text-lg font-bold">Privacy & Security Settings</h2>
          <p className="text-xs text-[#65676B] mt-0.5">
            Control who sees your profile, stories, and personal account security.
          </p>
        </div>

        {/* Account verification status */}
        <div className="p-4 rounded-xl bg-[#F0F2F5] dark:bg-[#18191A] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <ShieldCheck className={`w-5 h-5 ${firebaseUser.emailVerified ? 'text-[#16A34A]' : 'text-amber-600'}`} />
            <div>
              <p className="text-sm font-semibold">
                {firebaseUser.emailVerified ? 'Email verified' : 'Email verification pending'}
              </p>
              <p className="text-xs text-[#65676B]">
                {firebaseUser.email || 'Signed in via phone'}
              </p>
            </div>
          </div>
          {!firebaseUser.emailVerified && firebaseUser.email && (
            <button
              type="button"
              onClick={async () => {
                try {
                  await sendEmailVerification(firebaseUser);
                  onToast('Verification email sent.');
                } catch (err) {
                  onToast(formatReadableError(err));
                }
              }}
              className="px-3.5 py-2 rounded-lg bg-[#1877F2] text-white text-xs font-semibold"
            >
              Resend email
            </button>
          )}
        </div>

        {/* Privacy toggles */}
        <div className="space-y-4">
          <label className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <Lock className="w-4 h-4 text-[#65676B]" />
              <div>
                <p className="text-sm font-semibold">Private profile</p>
                <p className="text-xs text-[#65676B]">Only friends can see your private timeline details.</p>
              </div>
            </div>
            <input
              type="checkbox"
              checked={profile.isPrivate}
              onChange={async (e) => {
                await updateDoc(doc(db, 'users', profile.uid), {
                  isPrivate: e.target.checked,
                  updatedAt: serverTimestamp(),
                });
                onToast(e.target.checked ? 'Profile set to private.' : 'Profile set to public.');
              }}
              className="w-4 h-4 accent-[#1877F2]"
            />
          </label>

          <label className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#65676B]" />
              <div>
                <p className="text-sm font-semibold">Two-factor authentication preference</p>
                <p className="text-xs text-[#65676B]">Mark your account for two-step verification checks.</p>
              </div>
            </div>
            <input
              type="checkbox"
              checked={Boolean(profile.twoFactorEnabled)}
              onChange={async (e) => {
                await updateDoc(doc(db, 'users', profile.uid), {
                  twoFactorEnabled: e.target.checked,
                  updatedAt: serverTimestamp(),
                });
                onToast(e.target.checked ? '2FA preference enabled.' : '2FA preference disabled.');
              }}
              className="w-4 h-4 accent-[#1877F2]"
            />
          </label>

          <label className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              {darkMode ? <Moon className="w-4 h-4 text-[#65676B]" /> : <Sun className="w-4 h-4 text-[#65676B]" />}
              <div>
                <p className="text-sm font-semibold">Appearance</p>
                <p className="text-xs text-[#65676B]">Currently using {darkMode ? 'Dark mode' : 'Light mode'}.</p>
              </div>
            </div>
            <button
              type="button"
              onClick={toggleDarkMode}
              className="px-3.5 py-2 rounded-lg bg-[#E4E6EB] dark:bg-[#3A3B3C] text-xs font-semibold"
            >
              Switch to {darkMode ? 'light' : 'dark'}
            </button>
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-100 dark:border-[#3A3B3C]">
            <div>
              <label className="block text-xs font-semibold text-[#65676B] mb-1">Default post visibility</label>
              <select
                value={defaultVis}
                onChange={(e) => setDefaultVis(e.target.value as VisibilityType)}
                className="w-full px-3 py-2 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] text-sm"
              >
                <option value="public">Public</option>
                <option value="friends">Friends only</option>
                <option value="private">Only me</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#65676B] mb-1">Default story privacy</label>
              <select
                value={storyPrivacy}
                onChange={(e) => setStoryPrivacy(e.target.value as 'public' | 'friends')}
                className="w-full px-3 py-2 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] text-sm"
              >
                <option value="public">Public</option>
                <option value="friends">Friends only</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#65676B] mb-1">Private phone number</label>
              <input
                type="tel"
                maxLength={40}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+1 555 010 9999"
                className="w-full px-3 py-2 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] text-sm"
              />
              <p className="text-[11px] text-[#65676B] mt-1">Stored privately — never visible to other users.</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            {firebaseUser.email && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    await sendPasswordResetEmail(auth, firebaseUser.email!);
                    onToast('Password reset link sent to your email.');
                  } catch (err) {
                    onToast(formatReadableError(err));
                  }
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1877F2] hover:underline"
              >
                <KeyRound className="w-3.5 h-3.5" /> Send password reset email
              </button>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={handleSavePrivacy}
              className="px-5 py-2 rounded-lg bg-[#1877F2] hover:bg-[#0866FF] text-white text-xs font-semibold disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save privacy settings'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
