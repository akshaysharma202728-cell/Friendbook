import React, { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { formatDistanceToNow } from 'date-fns';
import {
  Bookmark,
  Flag,
  Globe,
  Lock,
  Megaphone,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Send,
  Share2,
  ThumbsUp,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { db, formatReadableError } from '../lib/firebase';
import { REACTION_META, REACTION_ORDER } from '../lib/constants';
import { extractHashtags, isSafeUrl } from '../lib/media';
import {
  addPostComment,
  sharePost,
  togglePostReaction,
  toggleSavedPost,
} from '../lib/socialApi';
import { Avatar } from './ui/Avatar';
import { ReportModal } from './ui/ReportModal';
import type { CommentItem, Post, ReactionType, UserProfile, VisibilityType } from '../types/social';

interface PostCardProps {
  post: Post;
  currentUser: UserProfile;
  isAdmin?: boolean;
  isSavedInitial?: boolean;
  onOpenProfile: (uid: string) => void;
  onSearchTag?: (tag: string) => void;
  onToast: (msg: string) => void;
}

export function PostCard({
  post,
  currentUser,
  isAdmin,
  isSavedInitial = false,
  onOpenProfile,
  onSearchTag,
  onToast,
}: PostCardProps) {
  const [myReaction, setMyReaction] = useState<ReactionType | null>(null);
  const [likesCount, setLikesCount] = useState(post.likesCount || 0);
  const [commentsCount, setCommentsCount] = useState(post.commentsCount || 0);
  const [sharesCount, setSharesCount] = useState(post.sharesCount || 0);
  const [isSaved, setIsSaved] = useState(isSavedInitial);
  const [showReactions, setShowReactions] = useState(false);
  const [showComments, setShowComments] = useState(false);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [commentText, setCommentText] = useState('');
  const [replyingTo, setReplyingTo] = useState<CommentItem | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(post.content);
  const [editVisibility, setEditVisibility] = useState<VisibilityType>(post.visibility);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareCaption, setShareCaption] = useState('');
  const [reportOpen, setReportOpen] = useState(false);

  const canModify = post.authorId === currentUser.uid || Boolean(isAdmin);

  useEffect(() => {
    setLikesCount(post.likesCount || 0);
    setCommentsCount(post.commentsCount || 0);
    setSharesCount(post.sharesCount || 0);
  }, [post.likesCount, post.commentsCount, post.sharesCount]);

  useEffect(() => {
    setIsSaved(isSavedInitial);
  }, [isSavedInitial]);

  // One-time read for current user's reaction on this post (cost-efficient)
  useEffect(() => {
    let active = true;
    getDoc(doc(db, 'posts', post.id, 'reactions', currentUser.uid))
      .then((snap) => {
        if (active && snap.exists()) {
          setMyReaction((snap.data().type as ReactionType) || null);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [post.id, currentUser.uid]);

  // Subscribe to comments only when comments drawer is opened
  useEffect(() => {
    if (!showComments) return;
    const q = query(
      collection(db, 'posts', post.id, 'comments'),
      orderBy('createdAt', 'asc'),
      limit(60),
    );
    const unsub = onSnapshot(q, (snap) => {
      setComments(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as CommentItem));
    });
    return unsub;
  }, [showComments, post.id]);

  const handleReact = async (type: ReactionType) => {
    setShowReactions(false);
    const prev = myReaction;
    const delta = prev === type ? -1 : prev ? 0 : 1;
    setMyReaction(prev === type ? null : type);
    setLikesCount((c) => Math.max(0, c + delta));
    try {
      await togglePostReaction({
        postId: post.id,
        postAuthorId: post.authorId,
        user: currentUser,
        nextType: type,
        currentType: prev,
      });
    } catch (err) {
      setMyReaction(prev);
      setLikesCount((c) => Math.max(0, c - delta));
      onToast(formatReadableError(err));
    }
  };

  const handleSave = async () => {
    const next = !isSaved;
    setIsSaved(next);
    try {
      await toggleSavedPost(currentUser.uid, post.id, !next);
      onToast(next ? 'Post saved.' : 'Removed from saved posts.');
    } catch (err) {
      setIsSaved(!next);
      onToast(formatReadableError(err));
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    const text = commentText.trim();
    setCommentText('');
    const parent = replyingTo;
    setReplyingTo(null);
    try {
      await addPostComment({
        postId: post.id,
        postAuthorId: post.authorId,
        author: currentUser,
        content: text,
        parentCommentId: parent?.id,
        parentAuthorId: parent?.authorId,
      });
      setCommentsCount((c) => c + 1);
    } catch (err) {
      onToast(formatReadableError(err));
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    try {
      await deleteDoc(doc(db, 'posts', post.id, 'comments', commentId));
      await updateDoc(doc(db, 'posts', post.id), {
        commentsCount: Math.max(0, commentsCount - 1),
        updatedAt: serverTimestamp(),
      });
      setCommentsCount((c) => Math.max(0, c - 1));
      onToast('Comment deleted.');
    } catch (err) {
      onToast(formatReadableError(err));
    }
  };

  const handleSaveEdit = async () => {
    if (!editText.trim() && !post.mediaUrl) return;
    try {
      await updateDoc(doc(db, 'posts', post.id), {
        content: editText.trim().slice(0, 5000),
        visibility: editVisibility,
        hashtags: extractHashtags(editText),
        updatedAt: serverTimestamp(),
      });
      setEditing(false);
      onToast('Post updated.');
    } catch (err) {
      onToast(formatReadableError(err));
    }
  };

  const handleDeletePost = async () => {
    try {
      await deleteDoc(doc(db, 'posts', post.id));
      onToast('Post deleted.');
    } catch (err) {
      onToast(formatReadableError(err));
    }
  };

  const handleShare = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await sharePost({
        originalPostId: post.id,
        originalAuthorId: post.authorId,
        originalAuthorName: post.authorName,
        originalContent: post.content,
        caption: shareCaption,
        user: currentUser,
      });
      setSharesCount((c) => c + 1);
      setShareCaption('');
      setShareOpen(false);
      onToast('Post shared to your feed.');
    } catch (err) {
      onToast(formatReadableError(err));
    }
  };

  const renderContentWithTags = (text: string) => {
    const parts = text.split(/(#[a-zA-Z0-9_]{2,30})/g);
    return parts.map((part, idx) =>
      part.startsWith('#') ? (
        <button
          key={idx}
          type="button"
          onClick={() => onSearchTag?.(part)}
          className="text-[#1877F2] hover:underline font-medium"
        >
          {part}
        </button>
      ) : (
        <span key={idx}>{part}</span>
      ),
    );
  };

  const topComments = comments.filter((c) => !c.parentCommentId);
  const repliesFor = (parentId: string) => comments.filter((c) => c.parentCommentId === parentId);
  const reactionMeta = myReaction ? REACTION_META[myReaction] : null;

  return (
    <article className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl overflow-visible">
      {/* Header */}
      <div className="flex items-start justify-between px-4 pt-4 pb-2.5 gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => onOpenProfile(post.authorId)}
            className="shrink-0"
          >
            <Avatar name={post.authorName} src={post.authorAvatar} size="md" />
          </button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 text-sm">
              <button
                type="button"
                onClick={() => onOpenProfile(post.authorId)}
                className="font-semibold text-[#050505] dark:text-[#E4E6EB] hover:underline truncate"
              >
                {post.authorName}
              </button>
              {post.groupName && (
                <span className="text-[#65676B] dark:text-[#B0B3B8] text-xs">
                  in <span className="font-semibold text-[#050505] dark:text-[#E4E6EB]">{post.groupName}</span>
                </span>
              )}
              {post.pageName && (
                <span className="text-[#65676B] dark:text-[#B0B3B8] text-xs">
                  on <span className="font-semibold text-[#050505] dark:text-[#E4E6EB]">{post.pageName}</span>
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-xs text-[#65676B] dark:text-[#B0B3B8] mt-0.5">
              <span>
                {post.createdAt
                  ? formatDistanceToNow(post.createdAt.toDate(), { addSuffix: true })
                  : 'Just now'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 capitalize">
                {post.visibility === 'public' && <Globe className="w-3 h-3" />}
                {post.visibility === 'friends' && <Users className="w-3 h-3" />}
                {post.visibility === 'private' && <Lock className="w-3 h-3" />}
                {post.visibility}
              </span>
              {post.isAnnouncement && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400">
                    <Megaphone className="w-3 h-3" /> Announcement
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Actions menu */}
        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label="Post options"
            className="p-2 rounded-full hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C] text-[#65676B] dark:text-[#B0B3B8]"
          >
            <MoreHorizontal className="w-5 h-5" />
          </button>
          {menuOpen && (
            <div className="absolute right-0 mt-1 w-44 bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl shadow-lg py-1 z-30">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  handleSave();
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold text-[#050505] dark:text-[#E4E6EB] hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C]"
              >
                <Bookmark className="w-3.5 h-3.5" />
                {isSaved ? 'Unsave post' : 'Save post'}
              </button>
              {canModify && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setEditText(post.content);
                      setEditVisibility(post.visibility);
                      setEditing(true);
                    }}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold text-[#050505] dark:text-[#E4E6EB] hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C]"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Edit post
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      handleDeletePost();
                    }}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold text-[#E11D48] hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete post
                  </button>
                </>
              )}
              {post.authorId !== currentUser.uid && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setReportOpen(true);
                  }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold text-[#E11D48] hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C]"
                >
                  <Flag className="w-3.5 h-3.5" />
                  Report post
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Content or inline edit */}
      {editing ? (
        <div className="px-4 pb-3 space-y-2.5">
          <textarea
            rows={3}
            maxLength={5000}
            value={editText}
            onChange={(e) => setEditText(e.target.value)}
            className="w-full rounded-lg border border-slate-200 dark:border-[#3A3B3C] bg-[#F0F2F5] dark:bg-[#3A3B3C] px-3 py-2 text-sm resize-none"
          />
          <div className="flex items-center justify-between">
            <select
              value={editVisibility}
              onChange={(e) => setEditVisibility(e.target.value as VisibilityType)}
              className="px-2.5 py-1.5 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] text-xs font-semibold"
            >
              <option value="public">Public</option>
              <option value="friends">Friends</option>
              <option value="private">Only me</option>
            </select>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-[#65676B] hover:bg-[#F0F2F5]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveEdit}
                className="px-3 py-1.5 rounded-lg bg-[#1877F2] text-white text-xs font-semibold"
              >
                Save changes
              </button>
            </div>
          </div>
        </div>
      ) : (
        post.content && (
          <p className="px-4 pb-3 text-[15px] leading-relaxed text-[#050505] dark:text-[#E4E6EB] whitespace-pre-wrap break-words">
            {renderContentWithTags(post.content)}
          </p>
        )
      )}

      {/* Shared post preview */}
      {post.sharedFromPostId && (
        <div className="mx-4 mb-3 p-3.5 rounded-lg border border-slate-200 dark:border-[#3A3B3C] bg-[#F0F2F5]/60 dark:bg-[#18191A]/60">
          <p className="text-xs font-semibold text-[#050505] dark:text-[#E4E6EB]">
            {post.sharedFromAuthorName}
          </p>
          <p className="text-sm text-[#65676B] dark:text-[#B0B3B8] mt-1">
            {post.sharedFromContent}
          </p>
        </div>
      )}

      {/* Media */}
      {post.mediaType === 'image' && isSafeUrl(post.mediaUrl) && (
        <div className="w-full bg-slate-100 dark:bg-[#18191A] max-h-[520px] overflow-hidden">
          <img
            src={post.mediaUrl}
            alt="Post attachment"
            referrerPolicy="no-referrer"
            className="w-full max-h-[520px] object-cover"
          />
        </div>
      )}
      {post.mediaType === 'video' && isSafeUrl(post.mediaUrl) && (
        <div className="w-full bg-black">
          <video src={post.mediaUrl} controls playsInline className="w-full max-h-[520px]" />
        </div>
      )}

      {/* Engagement summary */}
      <div className="px-4 py-2.5 flex items-center justify-between text-xs text-[#65676B] dark:text-[#B0B3B8] tabular-nums">
        <div className="flex items-center gap-1.5">
          {reactionMeta && <span className="text-sm">{reactionMeta.emoji}</span>}
          <span>{likesCount} {likesCount === 1 ? 'reaction' : 'reactions'}</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowComments((prev) => !prev)}
            className="hover:underline"
          >
            {commentsCount} {commentsCount === 1 ? 'comment' : 'comments'}
          </button>
          <span aria-hidden="true">·</span>
          <span>{sharesCount} {sharesCount === 1 ? 'share' : 'shares'}</span>
        </div>
      </div>

      {/* Action bar */}
      <div className="mx-4 border-t border-slate-100 dark:border-[#3A3B3C] py-1 grid grid-cols-4 gap-1 relative">
        <div
          className="relative"
          onMouseEnter={() => setShowReactions(true)}
          onMouseLeave={() => setShowReactions(false)}
        >
          {showReactions && (
            <div className="absolute bottom-full left-0 mb-1 flex items-center gap-1 px-2 py-1.5 rounded-full bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] shadow-lg z-20 animate-pop-in">
              {REACTION_ORDER.map((rType) => (
                <button
                  key={rType}
                  type="button"
                  title={REACTION_META[rType].label}
                  onClick={() => handleReact(rType)}
                  className="text-xl hover:scale-125 transition-transform px-1"
                >
                  {REACTION_META[rType].emoji}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={() => handleReact(myReaction || 'like')}
            className={`w-full flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C] transition-colors whitespace-nowrap ${
              reactionMeta ? reactionMeta.colorClass : 'text-[#65676B] dark:text-[#B0B3B8]'
            }`}
          >
            {reactionMeta ? (
              <span className="text-sm leading-none">{reactionMeta.emoji}</span>
            ) : (
              <ThumbsUp className="w-4 h-4" />
            )}
            <span>{reactionMeta ? reactionMeta.label : 'Like'}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowComments((prev) => !prev)}
          className="flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold text-[#65676B] dark:text-[#B0B3B8] hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C] whitespace-nowrap"
        >
          <MessageCircle className="w-4 h-4" />
          Comment
        </button>

        <button
          type="button"
          onClick={() => setShareOpen(true)}
          className="flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold text-[#65676B] dark:text-[#B0B3B8] hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C] whitespace-nowrap"
        >
          <Share2 className="w-4 h-4" />
          Share
        </button>

        <button
          type="button"
          onClick={handleSave}
          className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C] whitespace-nowrap ${
            isSaved ? 'text-[#1877F2]' : 'text-[#65676B] dark:text-[#B0B3B8]'
          }`}
        >
          <Bookmark className="w-4 h-4" fill={isSaved ? 'currentColor' : 'none'} />
          {isSaved ? 'Saved' : 'Save'}
        </button>
      </div>

      {/* Comments section */}
      {showComments && (
        <div className="px-4 py-3 border-t border-slate-100 dark:border-[#3A3B3C] space-y-3">
          <form onSubmit={handleAddComment} className="space-y-1.5">
            {replyingTo && (
              <div className="flex items-center justify-between text-[11px] text-[#1877F2] px-1">
                <span>Replying to {replyingTo.authorName}</span>
                <button type="button" onClick={() => setReplyingTo(null)} className="hover:underline">
                  Cancel
                </button>
              </div>
            )}
            <div className="flex items-center gap-2">
              <Avatar name={currentUser.displayName} src={currentUser.avatarUrl} size="xs" />
              <input
                type="text"
                maxLength={2000}
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder={replyingTo ? 'Write a reply...' : 'Write a comment...'}
                className="flex-1 rounded-full bg-[#F0F2F5] dark:bg-[#3A3B3C] px-3.5 py-2 text-xs text-[#050505] dark:text-[#E4E6EB] focus:outline-none focus:ring-2 focus:ring-[#1877F2]"
              />
              <button
                type="submit"
                disabled={!commentText.trim()}
                aria-label="Send comment"
                className="p-2 rounded-full text-[#1877F2] hover:bg-[#1877F2]/10 disabled:opacity-40"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </form>

          <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
            {topComments.length === 0 && (
              <p className="text-xs text-[#65676B] dark:text-[#B0B3B8] py-1">
                Be the first to comment.
              </p>
            )}
            {topComments.map((c) => (
              <div key={c.id} className="space-y-1.5">
                <div className="flex items-start gap-2">
                  <Avatar name={c.authorName} src={c.authorAvatar} size="xs" />
                  <div className="flex-1 min-w-0">
                    <div className="inline-block max-w-full rounded-2xl bg-[#F0F2F5] dark:bg-[#3A3B3C] px-3 py-2">
                      <button
                        type="button"
                        onClick={() => onOpenProfile(c.authorId)}
                        className="text-xs font-semibold text-[#050505] dark:text-[#E4E6EB] hover:underline"
                      >
                        {c.authorName}
                      </button>
                      <p className="text-xs text-[#050505] dark:text-[#E4E6EB] mt-0.5 break-words">
                        {c.content}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 mt-1 px-2 text-[11px] text-[#65676B] dark:text-[#B0B3B8]">
                      <span>
                        {c.createdAt
                          ? formatDistanceToNow(c.createdAt.toDate(), { addSuffix: true })
                          : 'Just now'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setReplyingTo(c)}
                        className="font-semibold hover:underline"
                      >
                        Reply
                      </button>
                      {(c.authorId === currentUser.uid || isAdmin) && (
                        <button
                          type="button"
                          onClick={() => handleDeleteComment(c.id)}
                          className="font-semibold text-[#E11D48] hover:underline"
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Threaded replies */}
                {repliesFor(c.id).map((reply) => (
                  <div key={reply.id} className="flex items-start gap-2 ml-9">
                    <Avatar name={reply.authorName} src={reply.authorAvatar} size="xs" />
                    <div className="flex-1 min-w-0">
                      <div className="inline-block max-w-full rounded-2xl bg-[#F0F2F5] dark:bg-[#3A3B3C] px-3 py-1.5">
                        <span className="text-xs font-semibold text-[#050505] dark:text-[#E4E6EB]">
                          {reply.authorName}
                        </span>
                        <p className="text-xs text-[#050505] dark:text-[#E4E6EB] break-words">
                          {reply.content}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Share modal */}
      {shareOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md bg-white dark:bg-[#242526] rounded-xl border border-slate-200 dark:border-[#3A3B3C] overflow-hidden animate-pop-in">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-[#3A3B3C]">
              <h3 className="text-base font-bold text-[#050505] dark:text-[#E4E6EB]">Share post</h3>
              <button type="button" onClick={() => setShareOpen(false)} aria-label="Close" className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-[#3A3B3C]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleShare} className="p-5 space-y-4">
              <textarea
                rows={3}
                maxLength={500}
                value={shareCaption}
                onChange={(e) => setShareCaption(e.target.value)}
                placeholder="Say something about this post..."
                className="w-full px-3 py-2 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] text-sm resize-none"
              />
              <div className="p-3 rounded-lg border border-slate-200 dark:border-[#3A3B3C] text-xs text-[#65676B] dark:text-[#B0B3B8]">
                <p className="font-semibold text-[#050505] dark:text-[#E4E6EB]">{post.authorName}</p>
                <p className="mt-1 line-clamp-3">{post.content}</p>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShareOpen(false)} className="px-4 py-2 rounded-lg text-sm font-semibold text-[#65676B]">
                  Cancel
                </button>
                <button type="submit" className="px-5 py-2 rounded-lg bg-[#1877F2] hover:bg-[#0866FF] text-white text-sm font-semibold">
                  Share now
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ReportModal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        reporter={currentUser}
        targetType="post"
        targetId={post.id}
        targetLabel={`Post by ${post.authorName}`}
        onSuccess={onToast}
      />
    </article>
  );
}
