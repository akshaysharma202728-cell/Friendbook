import React, { useEffect, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Bookmark,
  Film,
  Heart,
  MessageCircle,
  Plus,
  Send,
  Share2,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import { db, formatReadableError } from '../lib/firebase';
import { ASSETS } from '../lib/constants';
import { compressImageFile, extractHashtags, isSafeUrl } from '../lib/media';
import { Avatar } from './ui/Avatar';
import type { Reel, ReelComment, UserProfile } from '../types/social';

interface ReelsViewProps {
  currentUser: UserProfile;
  isAdmin?: boolean;
  onOpenProfile: (uid: string) => void;
  onToast: (msg: string) => void;
}

export function ReelsView({ currentUser, isAdmin, onOpenProfile, onToast }: ReelsViewProps) {
  const [reels, setReels] = useState<Reel[]>([]);
  const [sortMode, setSortMode] = useState<'recent' | 'trending'>('recent');
  const [createOpen, setCreateOpen] = useState(false);
  const [caption, setCaption] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [activeCommentReel, setActiveCommentReel] = useState<Reel | null>(null);
  const [comments, setComments] = useState<ReelComment[]>([]);
  const [commentText, setCommentText] = useState('');

  useEffect(() => {
    const q = query(
      collection(db, 'reels'),
      where('visibility', '==', 'public'),
      orderBy(sortMode === 'trending' ? 'likesCount' : 'createdAt', 'desc'),
      limit(25),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Reel);
        setReels(list);
        // Fetch current user's like/save status for visible reels
        list.forEach((r) => {
          getDoc(doc(db, 'reels', r.id, 'likes', currentUser.uid))
            .then((s) => {
              if (s.exists()) setLikedIds((prev) => new Set(prev).add(r.id));
            })
            .catch(() => {});
          getDoc(doc(db, 'reels', r.id, 'saves', currentUser.uid))
            .then((s) => {
              if (s.exists()) setSavedIds((prev) => new Set(prev).add(r.id));
            })
            .catch(() => {});
        });
      },
      (err) => console.warn('Reels listener:', err.message),
    );
    return unsub;
  }, [sortMode, currentUser.uid]);

  useEffect(() => {
    if (!activeCommentReel) {
      setComments([]);
      return;
    }
    const q = query(
      collection(db, 'reels', activeCommentReel.id, 'comments'),
      orderBy('createdAt', 'asc'),
      limit(50),
    );
    const unsub = onSnapshot(q, (snap) => {
      setComments(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as ReelComment));
    });
    return unsub;
  }, [activeCommentReel]);

  const handleThumbUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 720, 1280, 0.72, 220000);
      setThumbnailUrl(dataUrl);
    } catch (err) {
      setError(formatReadableError(err));
    }
  };

  const handleCreateReel = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!caption.trim()) {
      setError('Add a caption for your reel.');
      return;
    }
    if (videoUrl.trim() && !isSafeUrl(videoUrl)) {
      setError('Enter a valid http/https video URL.');
      return;
    }
    setSubmitting(true);
    try {
      await addDoc(collection(db, 'reels'), {
        authorId: currentUser.uid,
        authorName: currentUser.displayName.slice(0, 80),
        authorAvatar: currentUser.avatarUrl || '',
        videoUrl: videoUrl.trim(),
        thumbnailUrl: thumbnailUrl.trim() || ASSETS.storyCoastalMorning,
        caption: caption.trim().slice(0, 500),
        hashtags: extractHashtags(caption),
        visibility: 'public',
        likesCount: 0,
        commentsCount: 0,
        sharesCount: 0,
        savesCount: 0,
        createdAt: serverTimestamp(),
      });
      setCaption('');
      setVideoUrl('');
      setThumbnailUrl('');
      setCreateOpen(false);
      onToast('Reel published.');
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const toggleLike = async (reel: Reel) => {
    const liked = likedIds.has(reel.id);
    setLikedIds((prev) => {
      const next = new Set(prev);
      liked ? next.delete(reel.id) : next.add(reel.id);
      return next;
    });
    try {
      const likeRef = doc(db, 'reels', reel.id, 'likes', currentUser.uid);
      if (liked) {
        await deleteDoc(likeRef);
        await updateDoc(doc(db, 'reels', reel.id), { likesCount: increment(-1) });
      } else {
        await setDoc(likeRef, { userId: currentUser.uid, createdAt: serverTimestamp() });
        await updateDoc(doc(db, 'reels', reel.id), { likesCount: increment(1) });
      }
    } catch (err) {
      onToast(formatReadableError(err));
    }
  };

  const toggleSave = async (reel: Reel) => {
    const saved = savedIds.has(reel.id);
    setSavedIds((prev) => {
      const next = new Set(prev);
      saved ? next.delete(reel.id) : next.add(reel.id);
      return next;
    });
    try {
      const saveRef = doc(db, 'reels', reel.id, 'saves', currentUser.uid);
      if (saved) {
        await deleteDoc(saveRef);
        await updateDoc(doc(db, 'reels', reel.id), { savesCount: increment(-1) });
      } else {
        await setDoc(saveRef, { userId: currentUser.uid, createdAt: serverTimestamp() });
        await updateDoc(doc(db, 'reels', reel.id), { savesCount: increment(1) });
      }
      onToast(saved ? 'Reel removed from saved.' : 'Reel saved.');
    } catch (err) {
      onToast(formatReadableError(err));
    }
  };

  const handleShare = async (reel: Reel) => {
    try {
      await updateDoc(doc(db, 'reels', reel.id), { sharesCount: increment(1) });
      await navigator.clipboard?.writeText(window.location.href).catch(() => {});
      onToast('Reel link copied and share counted.');
    } catch (err) {
      onToast(formatReadableError(err));
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCommentReel || !commentText.trim()) return;
    try {
      await addDoc(collection(db, 'reels', activeCommentReel.id, 'comments'), {
        authorId: currentUser.uid,
        authorName: currentUser.displayName.slice(0, 80),
        authorAvatar: currentUser.avatarUrl || '',
        content: commentText.trim().slice(0, 1000),
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'reels', activeCommentReel.id), {
        commentsCount: increment(1),
      });
      setCommentText('');
    } catch (err) {
      onToast(formatReadableError(err));
    }
  };

  const handleDeleteReel = async (reelId: string) => {
    try {
      await deleteDoc(doc(db, 'reels', reelId));
      onToast('Reel deleted.');
    } catch (err) {
      onToast(formatReadableError(err));
    }
  };

  return (
    <div className="space-y-4">
      {/* Header toolbar */}
      <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-[#050505] dark:text-[#E4E6EB]">
            Reels
          </h2>
          <p className="text-xs text-[#65676B] dark:text-[#B0B3B8]">
            Short vertical videos and trending clips from the community.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex p-1 rounded-lg bg-[#F0F2F5] dark:bg-[#18191A]">
            <button
              type="button"
              onClick={() => setSortMode('recent')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold ${
                sortMode === 'recent' ? 'bg-white dark:bg-[#242526] text-[#1877F2] shadow-sm' : 'text-[#65676B]'
              }`}
            >
              Latest
            </button>
            <button
              type="button"
              onClick={() => setSortMode('trending')}
              className={`flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-semibold ${
                sortMode === 'trending' ? 'bg-white dark:bg-[#242526] text-[#1877F2] shadow-sm' : 'text-[#65676B]'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" /> Trending
            </button>
          </div>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1877F2] hover:bg-[#0866FF] text-white text-xs font-semibold whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Create reel
          </button>
        </div>
      </div>

      {/* Vertical snap reels viewport */}
      {reels.length === 0 ? (
        <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-10 text-center">
          <Film className="w-10 h-10 text-[#65676B] mx-auto mb-3" />
          <h3 className="text-base font-bold text-[#050505] dark:text-[#E4E6EB]">No reels yet</h3>
          <p className="text-sm text-[#65676B] dark:text-[#B0B3B8] mt-1 mb-4">
            Share the first short video or visual clip with the community.
          </p>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="px-4 py-2 rounded-lg bg-[#1877F2] text-white text-xs font-semibold"
          >
            Create first reel
          </button>
        </div>
      ) : (
        <div className="reels-snap max-h-[76vh] overflow-y-auto space-y-5 flex flex-col items-center pb-6">
          {reels.map((reel) => {
            const liked = likedIds.has(reel.id);
            const saved = savedIds.has(reel.id);
            return (
              <div
                key={reel.id}
                className="reels-snap-item relative w-full max-w-[390px] h-[640px] shrink-0 rounded-2xl overflow-hidden bg-slate-900 border border-slate-200 dark:border-[#3A3B3C]"
              >
                {reel.videoUrl && isSafeUrl(reel.videoUrl) ? (
                  <video
                    src={reel.videoUrl}
                    poster={isSafeUrl(reel.thumbnailUrl) ? reel.thumbnailUrl : undefined}
                    controls
                    loop
                    playsInline
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <img
                    src={isSafeUrl(reel.thumbnailUrl) ? reel.thumbnailUrl! : ASSETS.storyCoastalMorning}
                    alt={reel.caption}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                )}

                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-black/30 pointer-events-none" />

                {(reel.authorId === currentUser.uid || isAdmin) && (
                  <button
                    type="button"
                    aria-label="Delete reel"
                    onClick={() => handleDeleteReel(reel.id)}
                    className="absolute top-3 right-3 p-2 rounded-full bg-black/50 text-white hover:text-red-400"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}

                {/* Bottom info */}
                <div className="absolute bottom-5 left-4 right-16 text-white space-y-2">
                  <button
                    type="button"
                    onClick={() => onOpenProfile(reel.authorId)}
                    className="flex items-center gap-2.5 text-left"
                  >
                    <Avatar name={reel.authorName} src={reel.authorAvatar} size="sm" />
                    <span className="text-sm font-semibold">{reel.authorName}</span>
                  </button>
                  <p className="text-sm leading-snug">{reel.caption}</p>
                  {reel.hashtags && reel.hashtags.length > 0 && (
                    <p className="text-xs text-sky-300 font-medium">
                      {reel.hashtags.join(' ')}
                    </p>
                  )}
                </div>

                {/* Right side action rail */}
                <div className="absolute bottom-6 right-3 flex flex-col items-center gap-4 text-white tabular-nums">
                  <button
                    type="button"
                    onClick={() => toggleLike(reel)}
                    className="flex flex-col items-center gap-1"
                  >
                    <span className="w-10 h-10 rounded-full bg-black/45 flex items-center justify-center hover:bg-black/65">
                      <Heart
                        className={`w-5 h-5 ${liked ? 'text-[#E11D48]' : 'text-white'}`}
                        fill={liked ? 'currentColor' : 'none'}
                      />
                    </span>
                    <span className="text-[11px] font-semibold">{reel.likesCount}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveCommentReel(reel)}
                    className="flex flex-col items-center gap-1"
                  >
                    <span className="w-10 h-10 rounded-full bg-black/45 flex items-center justify-center hover:bg-black/65">
                      <MessageCircle className="w-5 h-5" />
                    </span>
                    <span className="text-[11px] font-semibold">{reel.commentsCount}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleShare(reel)}
                    className="flex flex-col items-center gap-1"
                  >
                    <span className="w-10 h-10 rounded-full bg-black/45 flex items-center justify-center hover:bg-black/65">
                      <Share2 className="w-5 h-5" />
                    </span>
                    <span className="text-[11px] font-semibold">{reel.sharesCount}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleSave(reel)}
                    className="flex flex-col items-center gap-1"
                  >
                    <span className="w-10 h-10 rounded-full bg-black/45 flex items-center justify-center hover:bg-black/65">
                      <Bookmark
                        className={`w-5 h-5 ${saved ? 'text-[#1877F2]' : 'text-white'}`}
                        fill={saved ? 'currentColor' : 'none'}
                      />
                    </span>
                    <span className="text-[11px] font-semibold">{reel.savesCount}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Reel Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md bg-white dark:bg-[#242526] rounded-xl border border-slate-200 dark:border-[#3A3B3C] overflow-hidden animate-pop-in">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-[#3A3B3C]">
              <h3 className="text-base font-bold text-[#050505] dark:text-[#E4E6EB]">Create reel</h3>
              <button type="button" onClick={() => setCreateOpen(false)} aria-label="Close">
                <X className="w-5 h-5 text-[#65676B]" />
              </button>
            </div>
            <form onSubmit={handleCreateReel} className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#65676B] mb-1">
                  Video URL (optional MP4/WebM)
                </label>
                <input
                  type="url"
                  value={videoUrl}
                  onChange={(e) => setVideoUrl(e.target.value)}
                  placeholder="https://example.com/clip.mp4"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#3A3B3C] bg-[#F0F2F5] dark:bg-[#18191A] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#65676B] mb-1">
                  Cover image
                </label>
                <label className="block text-center py-2.5 px-3 rounded-lg border border-dashed border-slate-300 dark:border-[#3A3B3C] text-xs font-semibold text-[#1877F2] cursor-pointer">
                  Upload cover photo
                  <input type="file" accept="image/*" onChange={handleThumbUpload} className="hidden" />
                </label>
                {isSafeUrl(thumbnailUrl) && (
                  <img src={thumbnailUrl} alt="Reel cover preview" className="mt-2 h-36 w-full object-cover rounded-lg" />
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#65676B] mb-1">
                  Caption & hashtags
                </label>
                <textarea
                  rows={3}
                  required
                  maxLength={500}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Sunset skate session downtown #city #reels"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#3A3B3C] bg-[#F0F2F5] dark:bg-[#18191A] text-sm resize-none"
                />
              </div>
              {error && <p className="text-xs text-red-600">{error}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 rounded-lg text-sm font-semibold text-[#65676B]">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="px-5 py-2 rounded-lg bg-[#1877F2] hover:bg-[#0866FF] text-white text-sm font-semibold disabled:opacity-60">
                  {submitting ? 'Publishing...' : 'Publish reel'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reel comments modal */}
      {activeCommentReel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md bg-white dark:bg-[#242526] rounded-xl border border-slate-200 dark:border-[#3A3B3C] overflow-hidden animate-pop-in">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-[#3A3B3C]">
              <h3 className="text-sm font-bold text-[#050505] dark:text-[#E4E6EB]">
                Comments ({comments.length})
              </h3>
              <button type="button" onClick={() => setActiveCommentReel(null)} aria-label="Close">
                <X className="w-5 h-5 text-[#65676B]" />
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto p-4 space-y-3">
              {comments.length === 0 ? (
                <p className="text-xs text-[#65676B]">No comments yet. Start the conversation.</p>
              ) : (
                comments.map((c) => (
                  <div key={c.id} className="flex items-start gap-2.5">
                    <Avatar name={c.authorName} src={c.authorAvatar} size="xs" />
                    <div className="bg-[#F0F2F5] dark:bg-[#3A3B3C] rounded-2xl px-3 py-2 flex-1">
                      <p className="text-xs font-semibold text-[#050505] dark:text-[#E4E6EB]">{c.authorName}</p>
                      <p className="text-xs text-[#050505] dark:text-[#E4E6EB] mt-0.5">{c.content}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
            <form onSubmit={handleAddComment} className="p-3 border-t border-slate-200 dark:border-[#3A3B3C] flex gap-2">
              <input
                type="text"
                maxLength={1000}
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Write a comment..."
                className="flex-1 rounded-full bg-[#F0F2F5] dark:bg-[#3A3B3C] px-3.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#1877F2]"
              />
              <button type="submit" disabled={!commentText.trim()} className="p-2 rounded-full bg-[#1877F2] text-white disabled:opacity-40" aria-label="Send comment">
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
