import React, { useEffect, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { formatDistanceToNow } from 'date-fns';
import { Globe, ImagePlus, Plus, Send, Trash2, Type, Users, Video, X } from 'lucide-react';
import { db, formatReadableError, handleFirestoreError, OperationType } from '../lib/firebase';
import { STORY_BG_COLORS } from '../lib/constants';
import { compressImageFile, isSafeUrl } from '../lib/media';
import { sendNotification } from '../lib/socialApi';
import { Avatar } from './ui/Avatar';
import type { Story, StoryReply, UserProfile } from '../types/social';

interface StoriesBarProps {
  currentUser: UserProfile;
  onToast: (msg: string) => void;
  onOpenProfile: (uid: string) => void;
}

const STORY_REACTIONS = ['❤️', '😂', '😮', '👏', '🔥', '👍'];

export function StoriesBar({ currentUser, onToast, onOpenProfile }: StoriesBarProps) {
  const [stories, setStories] = useState<Story[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [activeStory, setActiveStory] = useState<Story | null>(null);
  const [replies, setReplies] = useState<StoryReply[]>([]);
  const [replyText, setReplyText] = useState('');

  // Create form state
  const [mediaType, setMediaType] = useState<'image' | 'video' | 'text'>('image');
  const [mediaUrl, setMediaUrl] = useState('');
  const [caption, setCaption] = useState('');
  const [bgColor, setBgColor] = useState(STORY_BG_COLORS[0]);
  const [visibility, setVisibility] = useState<'public' | 'friends'>('public');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const q = query(
      collection(db, 'stories'),
      where('visibility', '==', 'public'),
      orderBy('createdAt', 'desc'),
      limit(25),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const now = Date.now();
        const rows = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as Story)
          .filter((s) => !s.expiresAt || s.expiresAt.toMillis() > now);
        setStories(rows);
      },
      (err) => {
        console.warn('Stories listener:', err.message);
      },
    );
    return unsub;
  }, []);

  useEffect(() => {
    if (!activeStory) {
      setReplies([]);
      return;
    }
    const q = query(
      collection(db, 'stories', activeStory.id, 'replies'),
      orderBy('createdAt', 'asc'),
      limit(40),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setReplies(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as StoryReply));
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, `stories/${activeStory.id}/replies`);
      },
    );
    return unsub;
  }, [activeStory]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const dataUrl = await compressImageFile(file, 720, 1280, 0.72, 220000);
      setMediaUrl(dataUrl);
      setMediaType('image');
    } catch (err) {
      setError(formatReadableError(err));
    }
  };

  const handleCreateStory = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (mediaType !== 'text' && !isSafeUrl(mediaUrl)) {
      setError('Upload a photo or paste a valid http/https image or video URL.');
      return;
    }
    if (mediaType === 'text' && !caption.trim()) {
      setError('Enter text for your story.');
      return;
    }
    setSubmitting(true);
    try {
      await addDoc(collection(db, 'stories'), {
        authorId: currentUser.uid,
        authorName: currentUser.displayName.slice(0, 80),
        authorAvatar: currentUser.avatarUrl || '',
        mediaUrl: mediaType === 'text' ? '' : mediaUrl.trim(),
        mediaType,
        caption: caption.trim().slice(0, 300),
        bgColor: mediaType === 'text' ? bgColor : '',
        visibility,
        reactionsCount: 0,
        createdAt: serverTimestamp(),
        expiresAt: Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000),
      });
      setCaption('');
      setMediaUrl('');
      setCreateOpen(false);
      onToast('Story shared! It will stay live for 24 hours.');
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleStoryReaction = async (story: Story, emoji: string) => {
    try {
      await setDoc(doc(db, 'stories', story.id, 'reactions', currentUser.uid), {
        userId: currentUser.uid,
        userName: currentUser.displayName.slice(0, 80),
        emoji,
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'stories', story.id), {
        reactionsCount: increment(1),
      });
      onToast(`Reacted ${emoji} to ${story.authorName}'s story`);
    } catch (err) {
      onToast(formatReadableError(err));
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeStory || !replyText.trim()) return;
    try {
      await addDoc(collection(db, 'stories', activeStory.id, 'replies'), {
        authorId: currentUser.uid,
        authorName: currentUser.displayName.slice(0, 80),
        content: replyText.trim().slice(0, 500),
        createdAt: serverTimestamp(),
      });
      await sendNotification({
        recipientId: activeStory.authorId,
        sender: currentUser,
        type: 'story_reply',
        message: `${currentUser.displayName} replied to your story.`,
        targetId: activeStory.id,
        targetType: 'story',
      });
      setReplyText('');
      onToast('Reply sent.');
    } catch (err) {
      onToast(formatReadableError(err));
    }
  };

  const handleDeleteStory = async (storyId: string) => {
    try {
      await deleteDoc(doc(db, 'stories', storyId));
      setActiveStory(null);
      onToast('Story deleted.');
    } catch (err) {
      onToast(formatReadableError(err));
    }
  };

  return (
    <>
      <div className="flex gap-2.5 overflow-x-auto pb-2">
        {/* Create Story Card */}
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="group relative w-[112px] h-[184px] shrink-0 rounded-xl overflow-hidden bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] flex flex-col text-left transition-transform hover:scale-[1.01]"
        >
          <div className="h-[124px] w-full overflow-hidden bg-gradient-to-br from-[#1877F2]/20 to-[#0866FF]/10 flex items-center justify-center">
            {isSafeUrl(currentUser.avatarUrl) ? (
              <img
                src={currentUser.avatarUrl}
                alt={currentUser.displayName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
              />
            ) : (
              <Avatar name={currentUser.displayName} size="lg" />
            )}
          </div>
          <div className="absolute left-1/2 -translate-x-1/2 top-[106px] w-9 h-9 rounded-full bg-[#1877F2] text-white flex items-center justify-center ring-4 ring-white dark:ring-[#242526]">
            <Plus className="w-5 h-5" />
          </div>
          <div className="flex-1 flex items-end justify-center pb-2.5 px-2">
            <span className="text-xs font-semibold text-[#050505] dark:text-[#E4E6EB] whitespace-nowrap">
              Create story
            </span>
          </div>
        </button>

        {/* Active Stories */}
        {stories.map((story) => (
          <button
            key={story.id}
            type="button"
            onClick={() => setActiveStory(story)}
            className="group relative w-[112px] h-[184px] shrink-0 rounded-xl overflow-hidden border border-slate-200 dark:border-[#3A3B3C] text-left"
            style={
              story.mediaType === 'text'
                ? { background: story.bgColor || STORY_BG_COLORS[0] }
                : undefined
            }
          >
            {story.mediaType === 'image' && isSafeUrl(story.mediaUrl) && (
              <img
                src={story.mediaUrl}
                alt={story.caption || story.authorName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
              />
            )}
            {story.mediaType === 'video' && isSafeUrl(story.mediaUrl) && (
              <video
                src={story.mediaUrl}
                className="w-full h-full object-cover"
                muted
                playsInline
              />
            )}
            {story.mediaType === 'text' && (
              <div className="w-full h-full p-2.5 flex items-center justify-center text-center text-white text-xs font-semibold leading-snug">
                {story.caption}
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/25 pointer-events-none" />
            <div className="absolute top-2.5 left-2.5 ring-2 ring-[#1877F2] rounded-full">
              <Avatar name={story.authorName} src={story.authorAvatar} size="xs" />
            </div>
            <div className="absolute bottom-2.5 left-2.5 right-2.5">
              <p className="text-[11px] font-semibold text-white truncate">
                {story.authorName}
              </p>
            </div>
          </button>
        ))}
      </div>

      {/* Create Story Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md bg-white dark:bg-[#242526] rounded-xl border border-slate-200 dark:border-[#3A3B3C] overflow-hidden animate-pop-in">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-[#3A3B3C]">
              <h3 className="text-base font-bold text-[#050505] dark:text-[#E4E6EB]">Create a story</h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="Close"
                className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-[#3A3B3C] text-[#65676B]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateStory} className="p-5 space-y-4">
              <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#F0F2F5] dark:bg-[#18191A]">
                {([
                  { id: 'image', label: 'Photo', icon: ImagePlus },
                  { id: 'video', label: 'Video', icon: Video },
                  { id: 'text', label: 'Text', icon: Type },
                ] as const).map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setMediaType(id);
                      setError('');
                    }}
                    className={`flex items-center justify-center gap-1.5 py-2 rounded-md text-xs font-semibold transition-colors ${
                      mediaType === id
                        ? 'bg-white dark:bg-[#242526] text-[#1877F2] shadow-sm'
                        : 'text-[#65676B] dark:text-[#B0B3B8]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {label}
                  </button>
                ))}
              </div>

              {mediaType === 'image' && (
                <div className="space-y-2.5">
                  <label className="block w-full text-center py-3 px-4 rounded-lg border border-dashed border-slate-300 dark:border-[#3A3B3C] hover:border-[#1877F2] cursor-pointer text-xs font-semibold text-[#1877F2]">
                    Upload photo from device
                    <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
                  </label>
                  <input
                    type="url"
                    value={mediaUrl.startsWith('data:') ? '' : mediaUrl}
                    onChange={(e) => setMediaUrl(e.target.value)}
                    placeholder="Or paste image URL (https://...)"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#3A3B3C] bg-[#F0F2F5] dark:bg-[#18191A] text-sm"
                  />
                  {isSafeUrl(mediaUrl) && (
                    <img
                      src={mediaUrl}
                      alt="Story preview"
                      className="w-full h-44 object-cover rounded-lg"
                    />
                  )}
                </div>
              )}

              {mediaType === 'video' && (
                <input
                  type="url"
                  required
                  value={mediaUrl}
                  onChange={(e) => setMediaUrl(e.target.value)}
                  placeholder="Paste direct MP4/WebM video URL (https://...)"
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-200 dark:border-[#3A3B3C] bg-[#F0F2F5] dark:bg-[#18191A] text-sm"
                />
              )}

              {mediaType === 'text' && (
                <div className="space-y-2.5">
                  <div
                    className="h-36 rounded-xl p-4 flex items-center justify-center text-center text-white font-semibold text-base"
                    style={{ background: bgColor }}
                  >
                    {caption || 'Your story text appears here'}
                  </div>
                  <div className="flex gap-2">
                    {STORY_BG_COLORS.map((grad) => (
                      <button
                        key={grad}
                        type="button"
                        aria-label="Pick story background"
                        onClick={() => setBgColor(grad)}
                        className={`w-7 h-7 rounded-full border-2 ${
                          bgColor === grad ? 'border-[#1877F2] scale-110' : 'border-transparent'
                        }`}
                        style={{ background: grad }}
                      />
                    ))}
                  </div>
                </div>
              )}

              <textarea
                rows={2}
                maxLength={300}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder={mediaType === 'text' ? 'Write something for your story...' : 'Add a caption (optional)'}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#3A3B3C] bg-[#F0F2F5] dark:bg-[#18191A] text-sm resize-none"
              />

              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#65676B] dark:text-[#B0B3B8]">
                  Story privacy
                </span>
                <div className="flex gap-1 p-1 rounded-lg bg-[#F0F2F5] dark:bg-[#18191A]">
                  <button
                    type="button"
                    onClick={() => setVisibility('public')}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold ${
                      visibility === 'public' ? 'bg-white dark:bg-[#242526] text-[#1877F2]' : 'text-[#65676B]'
                    }`}
                  >
                    <Globe className="w-3 h-3" /> Public
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibility('friends')}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold ${
                      visibility === 'friends' ? 'bg-white dark:bg-[#242526] text-[#1877F2]' : 'text-[#65676B]'
                    }`}
                  >
                    <Users className="w-3 h-3" /> Friends
                  </button>
                </div>
              </div>

              {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 rounded-lg text-sm font-semibold text-[#65676B] hover:bg-slate-100 dark:hover:bg-[#3A3B3C]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-lg bg-[#1877F2] hover:bg-[#0866FF] text-white text-sm font-semibold disabled:opacity-60"
                >
                  {submitting ? 'Sharing...' : 'Share story'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Story Viewer Modal */}
      {activeStory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4" role="dialog" aria-modal="true">
          <div className="relative w-full max-w-sm h-[84vh] max-h-[700px] rounded-2xl overflow-hidden bg-slate-900 flex flex-col">
            {/* Top header */}
            <div className="relative z-10 flex items-center justify-between px-4 py-3 bg-gradient-to-b from-black/70 to-transparent">
              <button
                type="button"
                onClick={() => {
                  setActiveStory(null);
                  onOpenProfile(activeStory.authorId);
                }}
                className="flex items-center gap-2.5 text-left"
              >
                <Avatar name={activeStory.authorName} src={activeStory.authorAvatar} size="sm" />
                <div>
                  <p className="text-sm font-semibold text-white">{activeStory.authorName}</p>
                  <p className="text-[11px] text-white/75">
                    {activeStory.createdAt
                      ? formatDistanceToNow(activeStory.createdAt.toDate(), { addSuffix: true })
                      : 'Just now'}{' '}
                    · {activeStory.visibility}
                  </p>
                </div>
              </button>
              <div className="flex items-center gap-1">
                {activeStory.authorId === currentUser.uid && (
                  <button
                    type="button"
                    aria-label="Delete story"
                    onClick={() => handleDeleteStory(activeStory.id)}
                    className="p-2 rounded-full text-white/80 hover:text-red-400 hover:bg-white/10"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Close story viewer"
                  onClick={() => setActiveStory(null)}
                  className="p-2 rounded-full text-white/85 hover:bg-white/15"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Story visual */}
            <div
              className="flex-1 relative flex items-center justify-center overflow-hidden"
              style={
                activeStory.mediaType === 'text'
                  ? { background: activeStory.bgColor || STORY_BG_COLORS[0] }
                  : undefined
              }
            >
              {activeStory.mediaType === 'image' && isSafeUrl(activeStory.mediaUrl) && (
                <img
                  src={activeStory.mediaUrl}
                  alt={activeStory.caption || activeStory.authorName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              )}
              {activeStory.mediaType === 'video' && isSafeUrl(activeStory.mediaUrl) && (
                <video
                  src={activeStory.mediaUrl}
                  controls
                  autoPlay
                  playsInline
                  className="w-full h-full object-cover"
                />
              )}
              {activeStory.mediaType === 'text' && (
                <p className="px-6 text-center text-white font-display font-bold text-2xl leading-snug">
                  {activeStory.caption}
                </p>
              )}
              {activeStory.mediaType !== 'text' && activeStory.caption && (
                <div className="absolute bottom-3 left-3 right-3 px-3 py-2 rounded-lg bg-black/55 text-white text-sm text-center">
                  {activeStory.caption}
                </div>
              )}
            </div>

            {/* Recent replies preview */}
            {replies.length > 0 && (
              <div className="max-h-24 overflow-y-auto px-4 py-2 bg-black/70 space-y-1">
                {replies.slice(-3).map((r) => (
                  <p key={r.id} className="text-xs text-white/90">
                    <span className="font-semibold">{r.authorName}:</span> {r.content}
                  </p>
                ))}
              </div>
            )}

            {/* Quick reactions + reply input */}
            <div className="bg-black/85 px-3 py-3 space-y-2.5">
              <div className="flex items-center justify-between px-1">
                {STORY_REACTIONS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => handleStoryReaction(activeStory, emoji)}
                    className="text-xl hover:scale-125 transition-transform"
                    aria-label={`React ${emoji}`}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
              <form onSubmit={handleSendReply} className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={500}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={`Reply to ${activeStory.authorName}...`}
                  className="flex-1 px-3.5 py-2 rounded-full bg-white/15 text-white placeholder-white/60 text-sm focus:outline-none focus:ring-2 focus:ring-[#1877F2]"
                />
                <button
                  type="submit"
                  disabled={!replyText.trim()}
                  aria-label="Send reply"
                  className="p-2 rounded-full bg-[#1877F2] text-white disabled:opacity-40"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
