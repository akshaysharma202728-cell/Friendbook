import React, { useState } from 'react';
import { Globe, ImagePlus, Lock, Megaphone, Users, Video, X } from 'lucide-react';
import { createPostRecord } from '../lib/socialApi';
import { compressImageFile, isSafeUrl } from '../lib/media';
import { formatReadableError } from '../lib/firebase';
import { Avatar } from './ui/Avatar';
import type { UserProfile, VisibilityType } from '../types/social';

interface PostComposerProps {
  currentUser: UserProfile;
  groupId?: string;
  groupName?: string;
  pageId?: string;
  pageName?: string;
  canAnnounce?: boolean;
  placeholder?: string;
  onPostCreated?: (postId: string) => void;
  onToast: (msg: string) => void;
}

export function PostComposer({
  currentUser,
  groupId,
  groupName,
  pageId,
  pageName,
  canAnnounce,
  placeholder,
  onPostCreated,
  onToast,
}: PostComposerProps) {
  const [content, setContent] = useState('');
  const [mediaMode, setMediaMode] = useState<'none' | 'image' | 'video'>('none');
  const [mediaUrl, setMediaUrl] = useState('');
  const [visibility, setVisibility] = useState<VisibilityType>('public');
  const [isAnnouncement, setIsAnnouncement] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const dataUrl = await compressImageFile(file, 960, 720, 0.72, 220000);
      setMediaUrl(dataUrl);
      setMediaMode('image');
    } catch (err) {
      setError(formatReadableError(err));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!content.trim() && !mediaUrl.trim()) {
      setError('Write something or attach a photo/video first.');
      return;
    }
    if (mediaMode !== 'none' && mediaUrl.trim() && !isSafeUrl(mediaUrl)) {
      setError('Please enter a valid http/https URL or upload an image file.');
      return;
    }
    setSubmitting(true);
    try {
      const id = await createPostRecord({
        author: currentUser,
        content: content.trim(),
        mediaUrl: mediaMode !== 'none' ? mediaUrl.trim() : '',
        mediaType: mediaMode !== 'none' && mediaUrl.trim() ? mediaMode : 'none',
        visibility,
        groupId,
        groupName,
        pageId,
        pageName,
        isAnnouncement: canAnnounce && isAnnouncement,
      });
      setContent('');
      setMediaUrl('');
      setMediaMode('none');
      setIsAnnouncement(false);
      onPostCreated?.(id);
      onToast('Post published.');
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-4 space-y-3"
    >
      <div className="flex items-start gap-3">
        <Avatar name={currentUser.displayName} src={currentUser.avatarUrl} size="md" />
        <textarea
          rows={2}
          maxLength={5000}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder={placeholder || `What's on your mind, ${currentUser.displayName.split(' ')[0]}? Use #hashtags to tag topics.`}
          className="flex-1 rounded-xl bg-[#F0F2F5] dark:bg-[#3A3B3C] px-4 py-2.5 text-[15px] text-[#050505] dark:text-[#E4E6EB] placeholder-[#65676B] dark:placeholder-[#B0B3B8] focus:outline-none focus:ring-2 focus:ring-[#1877F2] resize-none"
        />
      </div>

      {mediaMode !== 'none' && (
        <div className="rounded-lg bg-[#F0F2F5] dark:bg-[#18191A] p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#050505] dark:text-[#E4E6EB]">
              Attach {mediaMode === 'image' ? 'photo' : 'video'}
            </span>
            <button
              type="button"
              onClick={() => {
                setMediaMode('none');
                setMediaUrl('');
              }}
              className="text-[#65676B] hover:text-[#050505] dark:hover:text-white"
              aria-label="Remove attachment"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {mediaMode === 'image' && (
            <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] text-xs font-semibold text-[#1877F2] cursor-pointer hover:bg-slate-50">
              <ImagePlus className="w-3.5 h-3.5" />
              Choose image file
              <input type="file" accept="image/*" onChange={handleImageFile} className="hidden" />
            </label>
          )}
          <input
            type="url"
            value={mediaUrl.startsWith('data:') ? '' : mediaUrl}
            onChange={(e) => setMediaUrl(e.target.value)}
            placeholder={
              mediaMode === 'image'
                ? 'Or paste an image URL (https://...)'
                : 'Paste direct video URL (.mp4 / .webm)'
            }
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#3A3B3C] bg-white dark:bg-[#242526] text-sm"
          />
          {mediaMode === 'image' && isSafeUrl(mediaUrl) && (
            <img src={mediaUrl} alt="Preview" className="max-h-60 w-full object-cover rounded-lg" />
          )}
          {mediaMode === 'video' && isSafeUrl(mediaUrl) && (
            <video src={mediaUrl} controls className="max-h-60 w-full rounded-lg bg-black" />
          )}
        </div>
      )}

      {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}

      <div className="pt-2 border-t border-slate-100 dark:border-[#3A3B3C] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setMediaMode('image')}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C] text-xs font-semibold text-[#050505] dark:text-[#E4E6EB] whitespace-nowrap"
          >
            <ImagePlus className="w-4 h-4 text-[#16A34A]" />
            Photo
          </button>
          <button
            type="button"
            onClick={() => setMediaMode('video')}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C] text-xs font-semibold text-[#050505] dark:text-[#E4E6EB] whitespace-nowrap"
          >
            <Video className="w-4 h-4 text-[#E11D48]" />
            Video
          </button>
          {canAnnounce && (
            <button
              type="button"
              onClick={() => setIsAnnouncement((prev) => !prev)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap ${
                isAnnouncement
                  ? 'bg-amber-100 dark:bg-amber-900/30 text-amber-800 dark:text-amber-300'
                  : 'hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C] text-[#65676B] dark:text-[#B0B3B8]'
              }`}
            >
              <Megaphone className="w-4 h-4" />
              Announce
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex items-center">
            {visibility === 'public' && <Globe className="w-3.5 h-3.5 text-[#65676B] absolute left-2.5 pointer-events-none" />}
            {visibility === 'friends' && <Users className="w-3.5 h-3.5 text-[#65676B] absolute left-2.5 pointer-events-none" />}
            {visibility === 'private' && <Lock className="w-3.5 h-3.5 text-[#65676B] absolute left-2.5 pointer-events-none" />}
            <select
              aria-label="Post visibility"
              value={visibility}
              onChange={(e) => setVisibility(e.target.value as VisibilityType)}
              className="pl-7 pr-2.5 py-2 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] text-xs font-semibold text-[#050505] dark:text-[#E4E6EB] focus:outline-none"
            >
              <option value="public">Public</option>
              <option value="friends">Friends</option>
              <option value="private">Only me</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={submitting || (!content.trim() && !mediaUrl.trim())}
            className="px-5 py-2 rounded-lg bg-[#1877F2] hover:bg-[#0866FF] text-white text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            {submitting ? 'Posting...' : 'Post'}
          </button>
        </div>
      </div>
    </form>
  );
}
