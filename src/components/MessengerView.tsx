import React, { useEffect, useRef, useState } from 'react';
import {
  addDoc,
  arrayUnion,
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { formatDistanceToNow } from 'date-fns';
import {
  Check,
  CheckCheck,
  FileText,
  ImagePlus,
  MessageSquarePlus,
  Mic,
  MicOff,
  Send,
  Smile,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react';
import { db, formatReadableError } from '../lib/firebase';
import { QUICK_EMOJIS, STICKERS } from '../lib/constants';
import { compressImageFile, isSafeUrl } from '../lib/media';
import { getOrCreateDirectConversation, sendNotification, setTypingStatus } from '../lib/socialApi';
import { Avatar } from './ui/Avatar';
import type { ChatMessage, Conversation, UserProfile } from '../types/social';

interface MessengerViewProps {
  currentUser: UserProfile;
  initialConversationId?: string | null;
  allUsers: UserProfile[];
  onToast: (msg: string) => void;
}

export function MessengerView({
  currentUser,
  initialConversationId,
  allUsers,
  onToast,
}: MessengerViewProps) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(initialConversationId || null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [showEmoji, setShowEmoji] = useState(false);
  const [showStickers, setShowStickers] = useState(false);
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [groupMode, setGroupMode] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [recording, setRecording] = useState(false);
  const [videoPromptOpen, setVideoPromptOpen] = useState(false);
  const [videoUrlInput, setVideoUrlInput] = useState('');

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordStartRef = useRef<number>(0);
  const typingTimerRef = useRef<number | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const activeConvo = conversations.find((c) => c.id === activeId) || null;

  useEffect(() => {
    if (initialConversationId) setActiveId(initialConversationId);
  }, [initialConversationId]);

  useEffect(() => {
    const q = query(
      collection(db, 'conversations'),
      where('participantIds', 'array-contains', currentUser.uid),
      orderBy('updatedAt', 'desc'),
      limit(30),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Conversation);
        setConversations(list);
        if (!activeId && list.length > 0) setActiveId(list[0].id);
      },
      (err) => console.warn('Conversations error:', err.message),
    );
    return unsub;
  }, [currentUser.uid]);

  useEffect(() => {
    if (!activeId) {
      setMessages([]);
      return;
    }
    const q = query(
      collection(db, 'conversations', activeId, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(80),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as ChatMessage);
        setMessages(rows);
        // Mark unread incoming messages as read
        rows.slice(-10).forEach((m) => {
          if (m.senderId !== currentUser.uid && !m.readByIds?.includes(currentUser.uid)) {
            updateDoc(doc(db, 'conversations', activeId, 'messages', m.id), {
              readByIds: arrayUnion(currentUser.uid),
            }).catch(() => {});
          }
        });
        setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
      },
      (err) => console.warn('Messages error:', err.message),
    );
    return unsub;
  }, [activeId, currentUser.uid]);

  const sendMessage = async (payload: {
    type: ChatMessage['type'];
    content: string;
    mediaUrl?: string;
    fileName?: string;
    durationSec?: number;
  }) => {
    if (!activeId || !activeConvo) return;
    try {
      await addDoc(collection(db, 'conversations', activeId, 'messages'), {
        senderId: currentUser.uid,
        senderName: currentUser.displayName.slice(0, 80),
        senderAvatar: currentUser.avatarUrl || '',
        type: payload.type,
        content: payload.content.slice(0, 3000),
        mediaUrl: payload.mediaUrl || '',
        fileName: payload.fileName || '',
        durationSec: payload.durationSec || 0,
        reactionEmoji: '',
        readByIds: [currentUser.uid],
        deleted: false,
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'conversations', activeId), {
        lastMessage:
          payload.type === 'text'
            ? payload.content.slice(0, 140)
            : `[${payload.type}] ${payload.content || payload.fileName || ''}`.slice(0, 140),
        lastSenderId: currentUser.uid,
        updatedAt: serverTimestamp(),
      });
      setTypingStatus(activeId, currentUser.uid, false);
      // Notify other participants
      activeConvo.participantIds
        .filter((uid) => uid !== currentUser.uid)
        .slice(0, 5)
        .forEach((uid) => {
          sendNotification({
            recipientId: uid,
            sender: currentUser,
            type: 'message',
            message: `${currentUser.displayName} sent a message.`,
            targetId: activeId,
            targetType: 'conversation',
          });
        });
    } catch (err) {
      onToast(formatReadableError(err));
    }
  };

  const handleDraftChange = (val: string) => {
    setDraft(val);
    if (!activeId) return;
    setTypingStatus(activeId, currentUser.uid, val.trim().length > 0);
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    typingTimerRef.current = window.setTimeout(() => {
      setTypingStatus(activeId, currentUser.uid, false);
    }, 2500);
  };

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    const text = draft.trim();
    setDraft('');
    setShowEmoji(false);
    await sendMessage({ type: 'text', content: text });
  };

  const handleImageAttach = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 800, 600, 0.7, 200000);
      await sendMessage({ type: 'image', content: 'Sent a photo', mediaUrl: dataUrl, fileName: file.name });
    } catch (err) {
      onToast(formatReadableError(err));
    }
  };

  const handleDocumentAttach = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await sendMessage({
      type: 'document',
      content: `Shared file: ${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)`,
      fileName: file.name.slice(0, 120),
    });
    onToast('Document details shared in chat.');
  };

  const toggleVoiceRecord = async () => {
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recordStartRef.current = Date.now();
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const durationSec = Math.max(1, Math.round((Date.now() - recordStartRef.current) / 1000));
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = () => {
          const result = String(reader.result || '');
          const safeAudio = result.length < 210000 ? result : '';
          sendMessage({
            type: 'voice',
            content: `Voice message (${durationSec}s)`,
            mediaUrl: safeAudio,
            durationSec,
          });
        };
        reader.readAsDataURL(blob);
      };
      recorder.start();
      mediaRecorderRef.current = recorder;
      setRecording(true);
    } catch {
      onToast('Microphone access denied or unavailable.');
    }
  };

  const handleReactMessage = async (msgId: string, emoji: string) => {
    if (!activeId) return;
    try {
      await updateDoc(doc(db, 'conversations', activeId, 'messages', msgId), {
        reactionEmoji: emoji,
      });
    } catch (err) {
      onToast(formatReadableError(err));
    }
  };

  const handleDeleteMessage = async (msgId: string) => {
    if (!activeId) return;
    try {
      await updateDoc(doc(db, 'conversations', activeId, 'messages', msgId), {
        deleted: true,
        content: 'This message was deleted',
      });
    } catch (err) {
      onToast(formatReadableError(err));
    }
  };

  const handleCreateConversation = async () => {
    if (selectedUids.length === 0) return;
    try {
      if (!groupMode && selectedUids.length === 1) {
        const target = allUsers.find((u) => u.uid === selectedUids[0]);
        if (!target) return;
        const id = await getOrCreateDirectConversation(currentUser, target);
        setActiveId(id);
      } else {
        const participants = Array.from(new Set([currentUser.uid, ...selectedUids])).slice(0, 25);
        const labels: Record<string, string> = { [currentUser.uid]: currentUser.displayName };
        participants.forEach((uid) => {
          const found = allUsers.find((u) => u.uid === uid);
          if (found) labels[uid] = found.displayName;
        });
        const ref = await addDoc(collection(db, 'conversations'), {
          type: 'group',
          name: groupName.trim().slice(0, 80) || 'Group chat',
          participantIds: participants,
          participantLabels: labels,
          lastMessage: 'Created group chat',
          lastSenderId: currentUser.uid,
          typingUserIds: [],
          createdBy: currentUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setActiveId(ref.id);
      }
      setNewChatOpen(false);
      setGroupMode(false);
      setGroupName('');
      setSelectedUids([]);
    } catch (err) {
      onToast(formatReadableError(err));
    }
  };

  const getConvoTitle = (c: Conversation) => {
    if (c.type === 'group') return c.name || 'Group chat';
    const otherUid = c.participantIds.find((id) => id !== currentUser.uid) || '';
    return c.participantLabels?.[otherUid] || allUsers.find((u) => u.uid === otherUid)?.displayName || 'Direct message';
  };

  const isOtherOnline = (c: Conversation) => {
    if (c.type === 'group') return false;
    const otherUid = c.participantIds.find((id) => id !== currentUser.uid);
    return Boolean(allUsers.find((u) => u.uid === otherUid)?.isOnline);
  };

  const otherTyping = activeConvo?.typingUserIds?.filter((id) => id !== currentUser.uid) || [];
  const otherUsers = allUsers.filter((u) => u.uid !== currentUser.uid);

  return (
    <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-12 min-h-[620px] max-h-[80vh]">
      {/* Conversations sidebar */}
      <div className="md:col-span-4 border-b md:border-b-0 md:border-r border-slate-200 dark:border-[#3A3B3C] flex flex-col">
        <div className="p-4 border-b border-slate-200 dark:border-[#3A3B3C] flex items-center justify-between">
          <h2 className="font-display text-lg font-bold">Messenger</h2>
          <button
            type="button"
            onClick={() => setNewChatOpen(true)}
            aria-label="New conversation"
            className="p-2 rounded-full bg-[#F0F2F5] dark:bg-[#3A3B3C] hover:bg-slate-200 text-[#050505] dark:text-[#E4E6EB]"
          >
            <MessageSquarePlus className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-[#3A3B3C]/60">
          {conversations.length === 0 ? (
            <div className="p-6 text-center space-y-3">
              <p className="text-xs text-[#65676B]">No chats yet. Start a direct or group conversation.</p>
              <button
                type="button"
                onClick={() => setNewChatOpen(true)}
                className="px-4 py-2 rounded-lg bg-[#1877F2] text-white text-xs font-semibold"
              >
                New chat
              </button>
            </div>
          ) : (
            conversations.map((c) => {
              const title = getConvoTitle(c);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setActiveId(c.id)}
                  className={`w-full flex items-center gap-3 p-3.5 text-left transition-colors ${
                    activeId === c.id
                      ? 'bg-[#1877F2]/10'
                      : 'hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C]/60'
                  }`}
                >
                  <Avatar name={title} size="md" online={isOtherOnline(c)} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold truncate">{title}</p>
                      {c.updatedAt && (
                        <span className="text-[10px] text-[#65676B] shrink-0">
                          {formatDistanceToNow(c.updatedAt.toDate(), { addSuffix: false })}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#65676B] dark:text-[#B0B3B8] truncate mt-0.5">
                      {c.lastMessage || 'Say hello!'}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Active chat pane */}
      <div className="md:col-span-8 flex flex-col min-h-[420px]">
        {!activeConvo ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <Users className="w-10 h-10 text-[#65676B] mb-3" />
            <p className="text-sm font-semibold">Select a conversation</p>
            <p className="text-xs text-[#65676B] mt-1">
              Chat 1-on-1 or in groups with live typing indicators and read receipts.
            </p>
          </div>
        ) : (
          <>
            {/* Chat header */}
            <div className="px-4 py-3 border-b border-slate-200 dark:border-[#3A3B3C] flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Avatar name={getConvoTitle(activeConvo)} size="sm" online={isOtherOnline(activeConvo)} />
                <div>
                  <p className="text-sm font-bold">{getConvoTitle(activeConvo)}</p>
                  <p className="text-[11px] text-[#65676B] dark:text-[#B0B3B8]">
                    {otherTyping.length > 0
                      ? 'Typing...'
                      : activeConvo.type === 'group'
                      ? `${activeConvo.participantIds.length} members`
                      : isOtherOnline(activeConvo)
                      ? 'Active now'
                      : 'Offline'}
                  </p>
                </div>
              </div>
            </div>

            {/* Message stream */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F8F9FB] dark:bg-[#18191A]">
              {messages.map((m) => {
                const mine = m.senderId === currentUser.uid;
                const seenByOthers = m.readByIds?.some((id) => id !== currentUser.uid);
                return (
                  <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                    <div className={`group flex items-end gap-2 max-w-[82%] ${mine ? 'flex-row-reverse' : ''}`}>
                      {!mine && <Avatar name={m.senderName} src={m.senderAvatar} size="xs" />}
                      <div className="relative">
                        <div
                          className={`rounded-2xl px-3.5 py-2 text-sm ${
                            m.deleted
                              ? 'bg-slate-200 dark:bg-[#3A3B3C] text-[#65676B] italic'
                              : m.type === 'sticker'
                              ? 'bg-transparent text-4xl px-1'
                              : mine
                              ? 'bg-[#1877F2] text-white'
                              : 'bg-white dark:bg-[#242526] text-[#050505] dark:text-[#E4E6EB] border border-slate-200 dark:border-[#3A3B3C]'
                          }`}
                        >
                          {m.type === 'image' && isSafeUrl(m.mediaUrl) && !m.deleted && (
                            <img src={m.mediaUrl} alt="Chat attachment" className="rounded-xl max-h-56 mb-1.5" />
                          )}
                          {m.type === 'video' && isSafeUrl(m.mediaUrl) && !m.deleted && (
                            <video src={m.mediaUrl} controls className="rounded-xl max-h-56 mb-1.5 bg-black" />
                          )}
                          {m.type === 'voice' && !m.deleted && (
                            <div className="space-y-1">
                              {isSafeUrl(m.mediaUrl) ? (
                                <audio controls src={m.mediaUrl} className="max-w-[220px] h-8" />
                              ) : (
                                <div className="flex items-center gap-2 text-xs">
                                  <Mic className="w-3.5 h-3.5" /> {m.content}
                                </div>
                              )}
                            </div>
                          )}
                          {m.type === 'document' && !m.deleted && (
                            <div className="flex items-center gap-2">
                              <FileText className="w-4 h-4 shrink-0" />
                              <span className="text-xs font-medium">{m.content}</span>
                            </div>
                          )}
                          {(m.type === 'text' || m.type === 'sticker' || m.deleted) && (
                            <span className="break-words">{m.content}</span>
                          )}
                        </div>

                        {m.reactionEmoji && (
                          <span className="absolute -bottom-2.5 right-2 text-xs bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-full px-1">
                            {m.reactionEmoji}
                          </span>
                        )}
                      </div>

                      {/* Quick actions on hover */}
                      {!m.deleted && (
                        <div className="hidden group-hover:flex items-center gap-1 text-[#65676B]">
                          <button
                            type="button"
                            onClick={() => handleReactMessage(m.id, '❤️')}
                            className="p-1 rounded hover:bg-slate-200 dark:hover:bg-[#3A3B3C] text-xs"
                            aria-label="React heart"
                          >
                            ❤️
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReactMessage(m.id, '👍')}
                            className="p-1 rounded hover:bg-slate-200 dark:hover:bg-[#3A3B3C] text-xs"
                            aria-label="React thumbs up"
                          >
                            👍
                          </button>
                          {mine && (
                            <button
                              type="button"
                              onClick={() => handleDeleteMessage(m.id)}
                              className="p-1 rounded hover:bg-slate-200 dark:hover:bg-[#3A3B3C] text-[#E11D48]"
                              aria-label="Delete message"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {mine && (
                      <div className="flex items-center gap-1 mt-1 text-[10px] text-[#65676B] px-1">
                        {seenByOthers ? (
                          <CheckCheck className="w-3 h-3 text-[#1877F2]" />
                        ) : (
                          <Check className="w-3 h-3" />
                        )}
                        <span>{seenByOthers ? 'Seen' : 'Sent'}</span>
                      </div>
                    )}
                  </div>
                );
              })}
              <div ref={endRef} />
            </div>

            {/* Emoji / Sticker drawers */}
            {showEmoji && (
              <div className="px-4 py-2 border-t border-slate-200 dark:border-[#3A3B3C] flex flex-wrap gap-2 bg-white dark:bg-[#242526]">
                {QUICK_EMOJIS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => setDraft((prev) => prev + em)}
                    className="text-lg hover:scale-125 transition-transform"
                  >
                    {em}
                  </button>
                ))}
              </div>
            )}

            {showStickers && (
              <div className="px-4 py-2.5 border-t border-slate-200 dark:border-[#3A3B3C] flex gap-2 overflow-x-auto bg-white dark:bg-[#242526]">
                {STICKERS.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      setShowStickers(false);
                      sendMessage({ type: 'sticker', content: st.emoji });
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] hover:bg-slate-200 flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap"
                  >
                    <span className="text-xl">{st.emoji}</span>
                    {st.label}
                  </button>
                ))}
              </div>
            )}

            {/* Composer */}
            <form onSubmit={handleSendText} className="p-3 border-t border-slate-200 dark:border-[#3A3B3C] bg-white dark:bg-[#242526] flex items-center gap-1.5">
              <label className="p-2 rounded-full hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C] text-[#1877F2] cursor-pointer" title="Send photo">
                <ImagePlus className="w-4 h-4" />
                <input type="file" accept="image/*" onChange={handleImageAttach} className="hidden" />
              </label>
              <button type="button" onClick={() => setVideoPromptOpen(true)} className="p-2 rounded-full hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C] text-[#1877F2]" title="Send video URL" aria-label="Send video URL">
                <Video className="w-4 h-4" />
              </button>
              <label className="p-2 rounded-full hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C] text-[#1877F2] cursor-pointer" title="Send document">
                <FileText className="w-4 h-4" />
                <input type="file" onChange={handleDocumentAttach} className="hidden" />
              </label>
              <button
                type="button"
                onClick={toggleVoiceRecord}
                className={`p-2 rounded-full ${recording ? 'bg-red-100 text-[#E11D48]' : 'hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C] text-[#1877F2]'}`}
                title={recording ? 'Stop recording' : 'Record voice message'}
                aria-label="Voice message"
              >
                {recording ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
              <button type="button" onClick={() => { setShowEmoji((p) => !p); setShowStickers(false); }} className="p-2 rounded-full hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C] text-[#1877F2]" aria-label="Emojis">
                <Smile className="w-4 h-4" />
              </button>
              <button type="button" onClick={() => { setShowStickers((p) => !p); setShowEmoji(false); }} className="px-2 py-1 rounded-lg hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C] text-[11px] font-semibold text-[#1877F2] whitespace-nowrap">
                Stickers
              </button>

              <input
                type="text"
                maxLength={3000}
                value={draft}
                onChange={(e) => handleDraftChange(e.target.value)}
                placeholder="Type a message..."
                className="flex-1 min-w-0 rounded-full bg-[#F0F2F5] dark:bg-[#3A3B3C] px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#1877F2]"
              />
              <button
                type="submit"
                disabled={!draft.trim()}
                aria-label="Send message"
                className="p-2.5 rounded-full bg-[#1877F2] text-white disabled:opacity-40"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </>
        )}
      </div>

      {/* Video URL Modal */}
      {videoPromptOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm bg-white dark:bg-[#242526] rounded-xl p-5 border border-slate-200 dark:border-[#3A3B3C] space-y-3">
            <h3 className="text-sm font-bold">Share video link</h3>
            <input
              type="url"
              value={videoUrlInput}
              onChange={(e) => setVideoUrlInput(e.target.value)}
              placeholder="https://example.com/video.mp4"
              className="w-full px-3 py-2 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] text-sm"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setVideoPromptOpen(false)} className="px-3 py-1.5 text-xs font-semibold text-[#65676B]">Cancel</button>
              <button
                type="button"
                onClick={async () => {
                  if (!isSafeUrl(videoUrlInput)) return onToast('Enter a valid video URL.');
                  await sendMessage({ type: 'video', content: 'Shared a video', mediaUrl: videoUrlInput.trim() });
                  setVideoUrlInput('');
                  setVideoPromptOpen(false);
                }}
                className="px-4 py-1.5 rounded-lg bg-[#1877F2] text-white text-xs font-semibold"
              >
                Send video
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New Chat Modal */}
      {newChatOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md bg-white dark:bg-[#242526] rounded-xl border border-slate-200 dark:border-[#3A3B3C] overflow-hidden animate-pop-in">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-[#3A3B3C]">
              <h3 className="text-base font-bold">Start a conversation</h3>
              <button type="button" onClick={() => setNewChatOpen(false)} aria-label="Close"><X className="w-5 h-5 text-[#65676B]" /></button>
            </div>
            <div className="p-5 space-y-4">
              <div className="flex p-1 rounded-lg bg-[#F0F2F5] dark:bg-[#18191A]">
                <button type="button" onClick={() => { setGroupMode(false); setSelectedUids([]); }} className={`flex-1 py-1.5 rounded text-xs font-semibold ${!groupMode ? 'bg-white dark:bg-[#242526] text-[#1877F2]' : 'text-[#65676B]'}`}>Direct message</button>
                <button type="button" onClick={() => { setGroupMode(true); setSelectedUids([]); }} className={`flex-1 py-1.5 rounded text-xs font-semibold ${groupMode ? 'bg-white dark:bg-[#242526] text-[#1877F2]' : 'text-[#65676B]'}`}>Group chat</button>
              </div>
              {groupMode && (
                <input
                  type="text"
                  maxLength={80}
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="Group chat name"
                  className="w-full px-3 py-2 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] text-sm"
                />
              )}
              <div className="max-h-56 overflow-y-auto space-y-1">
                {otherUsers.length === 0 ? (
                  <p className="text-xs text-[#65676B] py-4 text-center">No other members have joined yet.</p>
                ) : (
                  otherUsers.map((u) => {
                    const checked = selectedUids.includes(u.uid);
                    return (
                      <button
                        key={u.uid}
                        type="button"
                        onClick={() => {
                          if (groupMode) {
                            setSelectedUids((prev) => (checked ? prev.filter((id) => id !== u.uid) : [...prev, u.uid]));
                          } else {
                            setSelectedUids([u.uid]);
                          }
                        }}
                        className={`w-full flex items-center justify-between p-2.5 rounded-lg text-left ${checked ? 'bg-[#1877F2]/10' : 'hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C]'}`}
                      >
                        <div className="flex items-center gap-2.5">
                          <Avatar name={u.displayName} src={u.avatarUrl} size="sm" online={u.isOnline} />
                          <span className="text-sm font-semibold">{u.displayName}</span>
                        </div>
                        {checked && <Check className="w-4 h-4 text-[#1877F2]" />}
                      </button>
                    );
                  })
                )}
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setNewChatOpen(false)} className="px-4 py-2 text-xs font-semibold text-[#65676B]">Cancel</button>
                <button type="button" disabled={selectedUids.length === 0} onClick={handleCreateConversation} className="px-5 py-2 rounded-lg bg-[#1877F2] text-white text-xs font-semibold disabled:opacity-50">
                  Start chat
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
