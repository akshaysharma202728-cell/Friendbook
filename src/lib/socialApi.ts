import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  increment,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { ASSETS } from './constants';
import { extractHashtags, isSafeUrl } from './media';
import type {
  ReactionType,
  UserProfile,
  VisibilityType,
} from '../types/social';

// Notification creator (best effort, avoids self-notification)
export async function sendNotification(params: {
  recipientId: string;
  sender: Pick<UserProfile, 'uid' | 'displayName' | 'avatarUrl'>;
  type:
    | 'friend_request'
    | 'friend_accept'
    | 'reaction'
    | 'comment'
    | 'reply'
    | 'message'
    | 'mention'
    | 'group'
    | 'page'
    | 'share'
    | 'story_reply';
  message: string;
  targetId?: string;
  targetType?: string;
}): Promise<void> {
  if (!params.recipientId || params.recipientId === params.sender.uid) return;
  try {
    await addDoc(collection(db, 'notifications'), {
      recipientId: params.recipientId,
      senderId: params.sender.uid,
      senderName: params.sender.displayName.slice(0, 80),
      senderAvatar: params.sender.avatarUrl || '',
      type: params.type,
      message: params.message.slice(0, 280),
      targetId: params.targetId || '',
      targetType: params.targetType || '',
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    // Do not break primary user action if notification fails
    console.warn('Notification skipped:', err);
  }
}

export async function createPostRecord(params: {
  author: UserProfile;
  content: string;
  mediaUrl?: string;
  mediaType?: 'none' | 'image' | 'video';
  visibility?: VisibilityType;
  groupId?: string;
  groupName?: string;
  pageId?: string;
  pageName?: string;
  isAnnouncement?: boolean;
  sharedFromPostId?: string;
  sharedFromAuthorName?: string;
  sharedFromContent?: string;
}): Promise<string> {
  const path = 'posts';
  try {
    const cleanMedia = params.mediaUrl && isSafeUrl(params.mediaUrl) ? params.mediaUrl.trim() : '';
    const ref = await addDoc(collection(db, path), {
      authorId: params.author.uid,
      authorName: params.author.displayName.slice(0, 80),
      authorAvatar: params.author.avatarUrl || '',
      content: params.content.slice(0, 5000),
      mediaUrl: cleanMedia,
      mediaType: cleanMedia ? params.mediaType || 'image' : 'none',
      visibility: params.visibility || 'public',
      groupId: params.groupId || '',
      groupName: params.groupName || '',
      pageId: params.pageId || '',
      pageName: params.pageName || '',
      isAnnouncement: Boolean(params.isAnnouncement),
      hashtags: extractHashtags(params.content),
      likesCount: 0,
      commentsCount: 0,
      sharesCount: 0,
      sharedFromPostId: params.sharedFromPostId || '',
      sharedFromAuthorName: params.sharedFromAuthorName || '',
      sharedFromContent: (params.sharedFromContent || '').slice(0, 1000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function togglePostReaction(params: {
  postId: string;
  postAuthorId: string;
  user: UserProfile;
  nextType: ReactionType;
  currentType: ReactionType | null;
}): Promise<ReactionType | null> {
  const reactionRef = doc(db, 'posts', params.postId, 'reactions', params.user.uid);
  const postRef = doc(db, 'posts', params.postId);
  try {
    if (params.currentType === params.nextType) {
      await deleteDoc(reactionRef);
      await updateDoc(postRef, {
        likesCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
      return null;
    }
    if (params.currentType) {
      await updateDoc(reactionRef, { type: params.nextType });
      return params.nextType;
    }
    await setDoc(reactionRef, {
      userId: params.user.uid,
      userName: params.user.displayName.slice(0, 80),
      type: params.nextType,
      createdAt: serverTimestamp(),
    });
    await updateDoc(postRef, {
      likesCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await sendNotification({
      recipientId: params.postAuthorId,
      sender: params.user,
      type: 'reaction',
      message: `${params.user.displayName} reacted (${params.nextType}) to your post.`,
      targetId: params.postId,
      targetType: 'post',
    });
    return params.nextType;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `posts/${params.postId}/reactions`);
  }
}

export async function addPostComment(params: {
  postId: string;
  postAuthorId: string;
  author: UserProfile;
  content: string;
  parentCommentId?: string;
  parentAuthorId?: string;
}): Promise<string> {
  const path = `posts/${params.postId}/comments`;
  try {
    const ref = await addDoc(collection(db, path), {
      authorId: params.author.uid,
      authorName: params.author.displayName.slice(0, 80),
      authorAvatar: params.author.avatarUrl || '',
      content: params.content.trim().slice(0, 2000),
      parentCommentId: params.parentCommentId || '',
      likesCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'posts', params.postId), {
      commentsCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await sendNotification({
      recipientId: params.parentAuthorId || params.postAuthorId,
      sender: params.author,
      type: params.parentCommentId ? 'reply' : 'comment',
      message: params.parentCommentId
        ? `${params.author.displayName} replied to your comment.`
        : `${params.author.displayName} commented on your post.`,
      targetId: params.postId,
      targetType: 'post',
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleSavedPost(userId: string, postId: string, currentlySaved: boolean): Promise<boolean> {
  const ref = doc(db, 'users', userId, 'savedPosts', postId);
  try {
    if (currentlySaved) {
      await deleteDoc(ref);
      return false;
    }
    await setDoc(ref, { postId, savedAt: serverTimestamp() });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${userId}/savedPosts/${postId}`);
  }
}

export async function sharePost(params: {
  originalPostId: string;
  originalAuthorId: string;
  originalAuthorName: string;
  originalContent: string;
  caption: string;
  user: UserProfile;
}): Promise<string> {
  try {
    const newId = await createPostRecord({
      author: params.user,
      content: params.caption.trim() || `Shared a post from ${params.originalAuthorName}`,
      visibility: 'public',
      sharedFromPostId: params.originalPostId,
      sharedFromAuthorName: params.originalAuthorName,
      sharedFromContent: params.originalContent,
    });
    await updateDoc(doc(db, 'posts', params.originalPostId), {
      sharesCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await sendNotification({
      recipientId: params.originalAuthorId,
      sender: params.user,
      type: 'share',
      message: `${params.user.displayName} shared your post.`,
      targetId: newId,
      targetType: 'post',
    });
    return newId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `posts/${params.originalPostId}`);
  }
}

export async function sendFriendRequest(sender: UserProfile, target: UserProfile): Promise<void> {
  const requestId = `${sender.uid}_${target.uid}`;
  const ref = doc(db, 'friendRequests', requestId);
  try {
    await setDoc(ref, {
      fromUid: sender.uid,
      toUid: target.uid,
      fromName: sender.displayName.slice(0, 80),
      fromAvatar: sender.avatarUrl || '',
      toName: target.displayName.slice(0, 80),
      toAvatar: target.avatarUrl || '',
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await sendNotification({
      recipientId: target.uid,
      sender,
      type: 'friend_request',
      message: `${sender.displayName} sent you a friend request.`,
      targetId: sender.uid,
      targetType: 'profile',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `friendRequests/${requestId}`);
  }
}

export async function respondFriendRequest(params: {
  requestId: string;
  fromUid: string;
  fromName: string;
  fromAvatar?: string;
  currentUser: UserProfile;
  accept: boolean;
}): Promise<void> {
  const reqRef = doc(db, 'friendRequests', params.requestId);
  try {
    const batch = writeBatch(db);
    batch.update(reqRef, {
      status: params.accept ? 'accepted' : 'rejected',
      updatedAt: serverTimestamp(),
    });
    if (params.accept) {
      batch.set(doc(db, 'users', params.currentUser.uid, 'friends', params.fromUid), {
        friendUid: params.fromUid,
        displayName: params.fromName.slice(0, 80),
        avatarUrl: params.fromAvatar || '',
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'users', params.fromUid, 'friends', params.currentUser.uid), {
        friendUid: params.currentUser.uid,
        displayName: params.currentUser.displayName.slice(0, 80),
        avatarUrl: params.currentUser.avatarUrl || '',
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', params.currentUser.uid), {
        friendsCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', params.fromUid), {
        friendsCount: increment(1),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    if (params.accept) {
      await sendNotification({
        recipientId: params.fromUid,
        sender: params.currentUser,
        type: 'friend_accept',
        message: `${params.currentUser.displayName} accepted your friend request.`,
        targetId: params.currentUser.uid,
        targetType: 'profile',
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `friendRequests/${params.requestId}`);
  }
}

export async function removeFriend(currentUid: string, friendUid: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', currentUid, 'friends', friendUid));
    batch.delete(doc(db, 'users', friendUid, 'friends', currentUid));
    batch.update(doc(db, 'users', currentUid), {
      friendsCount: increment(-1),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', friendUid), {
      friendsCount: increment(-1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${currentUid}/friends/${friendUid}`);
  }
}

export async function getOrCreateDirectConversation(currentUser: UserProfile, target: UserProfile): Promise<string> {
  const pair = [currentUser.uid, target.uid].sort();
  const convoId = `dm_${pair[0]}_${pair[1]}`;
  const ref = doc(db, 'conversations', convoId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        type: 'direct',
        name: '',
        participantIds: pair,
        participantLabels: {
          [currentUser.uid]: currentUser.displayName.slice(0, 80),
          [target.uid]: target.displayName.slice(0, 80),
        },
        lastMessage: '',
        lastSenderId: '',
        typingUserIds: [],
        createdBy: currentUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return convoId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `conversations/${convoId}`);
  }
}

export async function setTypingStatus(conversationId: string, uid: string, isTyping: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'conversations', conversationId), {
      typingUserIds: isTyping ? arrayUnion(uid) : arrayRemove(uid),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-critical ephemeral signal
  }
}

export async function submitReport(params: {
  reporter: UserProfile;
  targetType: 'user' | 'post' | 'comment' | 'group' | 'page' | 'reel';
  targetId: string;
  reason: string;
  details: string;
}): Promise<void> {
  try {
    await addDoc(collection(db, 'reports'), {
      reporterId: params.reporter.uid,
      reporterName: params.reporter.displayName.slice(0, 80),
      targetType: params.targetType,
      targetId: params.targetId,
      reason: params.reason.slice(0, 100),
      details: params.details.slice(0, 1000),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'reports');
  }
}

/**
 * One-time user-triggered community sample loader.
 * Guarded by /appMeta/communitySeed sentinel document (<= 10 documents).
 */
export async function seedStarterCommunity(user: UserProfile): Promise<boolean> {
  const sentinelRef = doc(db, 'appMeta', 'communitySeed');
  try {
    const existing = await getDoc(sentinelRef);
    if (existing.exists()) {
      return false;
    }

    const batch = writeBatch(db);
    const expiresAt = Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000);

    // 1. Sentinel
    batch.set(sentinelRef, {
      seeded: true,
      seededBy: user.uid,
      seededAt: serverTimestamp(),
    });

    // 2. Three curated feed posts
    const post1 = doc(collection(db, 'posts'));
    batch.set(post1, {
      authorId: user.uid,
      authorName: user.displayName.slice(0, 80),
      authorAvatar: user.avatarUrl || '',
      content:
        'Slow morning pour-over and sketching product ideas before the studio fills up. What is everyone building this week? #design #morningcoffee #makers',
      mediaUrl: ASSETS.postCoffeeStudio,
      mediaType: 'image',
      visibility: 'public',
      groupId: '',
      groupName: '',
      pageId: '',
      pageName: '',
      isAnnouncement: false,
      hashtags: ['#design', '#morningcoffee', '#makers'],
      likesCount: 0,
      commentsCount: 0,
      sharesCount: 0,
      sharedFromPostId: '',
      sharedFromAuthorName: '',
      sharedFromContent: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const post2 = doc(collection(db, 'posts'));
    batch.set(post2, {
      authorId: user.uid,
      authorName: user.displayName.slice(0, 80),
      authorAvatar: user.avatarUrl || '',
      content:
        'Reached the ridge right as the valley fog started to clear. Worth every early alarm. #hiking #outdoors #photography',
      mediaUrl: ASSETS.postMountainTrail,
      mediaType: 'image',
      visibility: 'public',
      groupId: '',
      groupName: '',
      pageId: '',
      pageName: '',
      isAnnouncement: false,
      hashtags: ['#hiking', '#outdoors', '#photography'],
      likesCount: 0,
      commentsCount: 0,
      sharesCount: 0,
      sharedFromPostId: '',
      sharedFromAuthorName: '',
      sharedFromContent: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 3. Two 24-hour stories
    const story1 = doc(collection(db, 'stories'));
    batch.set(story1, {
      authorId: user.uid,
      authorName: user.displayName.slice(0, 80),
      authorAvatar: user.avatarUrl || '',
      mediaUrl: ASSETS.storyTokyoStreet,
      mediaType: 'image',
      caption: 'Evening lights after the rain.',
      bgColor: '',
      visibility: 'public',
      reactionsCount: 0,
      createdAt: serverTimestamp(),
      expiresAt,
    });

    const story2 = doc(collection(db, 'stories'));
    batch.set(story2, {
      authorId: user.uid,
      authorName: user.displayName.slice(0, 80),
      authorAvatar: user.avatarUrl || '',
      mediaUrl: ASSETS.storyCoastalMorning,
      mediaType: 'image',
      caption: 'Sunrise walk along the coast.',
      bgColor: '',
      visibility: 'public',
      reactionsCount: 0,
      createdAt: serverTimestamp(),
      expiresAt,
    });

    // 4. One starter Group + admin member record
    const groupRef = doc(collection(db, 'groups'));
    batch.set(groupRef, {
      name: 'Design & Creative Makers',
      description: 'Share work-in-progress interfaces, photography, studio setups, and weekly critiques.',
      category: 'Design & Art',
      coverUrl: ASSETS.pageDesignStudio,
      privacy: 'public',
      creatorId: user.uid,
      membersCount: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'groups', groupRef.id, 'members', user.uid), {
      userId: user.uid,
      userName: user.displayName.slice(0, 80),
      userAvatar: user.avatarUrl || '',
      role: 'admin',
      status: 'approved',
      joinedAt: serverTimestamp(),
    });

    // 5. One starter Page
    const pageRef = doc(collection(db, 'pages'));
    batch.set(pageRef, {
      name: 'Northshore Studio',
      category: 'Design Studio',
      description: 'Product architecture, spatial environments, and editorial systems built for calm everyday software.',
      avatarUrl: ASSETS.postCoffeeStudio,
      coverUrl: ASSETS.coverHeroSunset,
      ownerId: user.uid,
      status: 'active',
      followersCount: 0,
      viewsCount: 124,
      engagementCount: 18,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 6. One starter Reel
    const reelRef = doc(collection(db, 'reels'));
    batch.set(reelRef, {
      authorId: user.uid,
      authorName: user.displayName.slice(0, 80),
      authorAvatar: user.avatarUrl || '',
      videoUrl: '',
      thumbnailUrl: ASSETS.storyCoastalMorning,
      caption: 'Early morning tide and calm horizon before the day begins. #travel #coastal #reels',
      hashtags: ['#travel', '#coastal', '#reels'],
      visibility: 'public',
      likesCount: 0,
      commentsCount: 0,
      sharesCount: 0,
      savesCount: 0,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'appMeta/communitySeed');
  }
}
