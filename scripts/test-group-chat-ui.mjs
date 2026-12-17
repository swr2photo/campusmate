import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const babel = require('@babel/core');
const presetRequire = createRequire(require.resolve('babel-preset-expo'));

function loadComponent(filePath, extraMocks = {}) {
  const source = readFileSync(filePath, 'utf8');
  const code = babel.transformSync(source, {
    configFile: false,
    babelrc: false,
    plugins: [
      presetRequire('@babel/plugin-transform-react-jsx'),
      presetRequire('@babel/plugin-transform-modules-commonjs'),
    ],
  }).code;

  const React = {
    Fragment: 'Fragment',
    createElement: (type, props, ...children) => {
      const flattened = children.flat();
      const resolvedChildren = flattened.length === 0 ? undefined : flattened.length === 1 ? flattened[0] : flattened;
      return {
        type,
        props: { ...(props || {}), children: resolvedChildren },
      };
    },
    useState: (init) => [typeof init === 'function' ? init() : init, () => {}],
    useEffect: () => {},
    useRef: (init) => ({ current: init }),
    useMemo: (fn) => fn(),
    useCallback: (fn) => fn,
  };

  const mocks = {
    react: React,
    'react-native': {
      StyleSheet: { create: (s) => s, hairlineWidth: 1, absoluteFillObject: {} },
      View: 'View',
      Text: 'Text',
      TextInput: 'TextInput',
      Pressable: 'Pressable',
      ScrollView: 'ScrollView',
      Platform: { OS: 'ios' },
      ActivityIndicator: 'ActivityIndicator',
      Keyboard: { dismiss: () => {} },
    },
    'expo-haptics': {
      selectionAsync: async () => {},
      impactAsync: async () => {},
      ImpactFeedbackStyle: { Light: 'light' },
    },
    './ChatPlusMenuButton': 'ChatPlusMenuButton',
    './AudioWaveformBar': 'AudioWaveformBar',
    './LiquidGlassSurface': {
      GlassBackground: 'GlassBackground',
      useLiquidGlass: () => true,
      withAlpha: (c, a) => `rgba(${c},${a})`,
    },
    '../services/chatMediaService': {
      formatAudioDuration: (s = 0) => `0:${s < 10 ? '0' : ''}${s}`,
    },
    'expo-image': { Image: 'ExpoImage' },
    '../theme': {
      useTheme: () => ({
        colors: {
          primary: '#3B5AFE',
          primarySoft: 'rgba(59,90,254,0.1)',
          card: '#FFFFFF',
          line: '#E5E7EB',
          ink: '#111827',
          inkSoft: '#6B7280',
          danger: '#EF4444',
          surfaceRaised: '#F3F4F6',
        },
      }),
      spacing: { xs: 4, sm: 8, md: 16 },
      type: { caption2: {}, caption: {}, body: {} },
    },
    './AppText': 'Text',
    './NativePressable': { Pressable: 'Pressable' },
    './iosLike': { IosLikeAvatar: 'IosLikeAvatar' },
    './FeatureIcon': 'FeatureIcon',
    './VoiceMessageBubble': 'VoiceMessageBubble',
    './ChatProtectedImageBubble': 'ChatProtectedImageBubble',
    './TrackShareCard': 'TrackShareCard',
    './TrackPreviewButton': 'TrackPreviewButton',
    './DecryptedChatImage': 'DecryptedChatImage',
    './ReactionBadge': 'ReactionBadge',
    './ReplyPreview': 'ReplyPreview',
    '../utils/messageReactions': {
      getMessageReactionSummary: (reactions) => {
        const emojis = Object.values(reactions || {}).filter(Boolean);
        return { count: emojis.length, uniqueEmojis: Array.from(new Set(emojis)) };
      },
    },
    '../utils/chatVideoPolicy': { isProtectedViewMode: () => false },
    '../utils/imagePolicy': { isEncryptedMediaUrl: () => false },
    ...extraMocks,
  };

  const module = { exports: {} };
  vm.runInNewContext(code, {
    module,
    exports: module.exports,
    require: (name) => {
      if (mocks[name]) return mocks[name];
      return {};
    },
  });

  return module.exports.default;
}

test('GroupAvatar renders group photo directly when avatarUri is present', () => {
  const GroupAvatar = loadComponent('src/components/GroupAvatar.js');
  const tree = GroupAvatar({
    avatarUri: 'https://cdn.example.com/group.jpg',
    hostAvatar: 'https://cdn.example.com/host.jpg',
    memberAvatars: ['https://cdn.example.com/m1.jpg'],
    partyId: 'party-1',
    size: 44,
  });

  assert.equal(tree.type, 'IosLikeAvatar');
  assert.equal(tree.props.uri, 'https://cdn.example.com/group.jpg');
  assert.equal(tree.props.size, 44);
});

test('GroupAvatar pulls creator and member profile pictures when group image is not yet uploaded', () => {
  const GroupAvatar = loadComponent('src/components/GroupAvatar.js');
  const tree = GroupAvatar({
    avatarUri: null,
    hostAvatar: 'https://cdn.example.com/host.jpg',
    memberAvatars: ['https://cdn.example.com/member1.jpg', 'https://cdn.example.com/member2.jpg'],
    partyId: 'party-2',
    size: 44,
  });

  // Renders container with composite stacked avatars
  assert.equal(tree.type, 'View');
  const children = tree.props.children;
  // Background member avatar
  assert.equal(children[0].props.children.props.uri, 'https://cdn.example.com/member1.jpg');
  // Foreground creator/host avatar
  assert.equal(children[1].props.children.props.uri, 'https://cdn.example.com/host.jpg');
  // Badge for extra members (+2)
  assert.equal(children[2].type, 'View');
});

test('GroupAvatar displays single host avatar if only creator photo is available', () => {
  const GroupAvatar = loadComponent('src/components/GroupAvatar.js');
  const tree = GroupAvatar({
    avatarUri: null,
    hostAvatar: 'https://cdn.example.com/host.jpg',
    memberAvatars: [],
    partyId: 'party-3',
    size: 44,
  });

  assert.equal(tree.type, 'IosLikeAvatar');
  assert.equal(tree.props.uri, 'https://cdn.example.com/host.jpg');
});

test('ChatMessageBubble renders matching direct chat bubble geometry', () => {
  const ChatMessageBubble = loadComponent('src/components/ChatMessageBubble.js');
  const item = {
    id: 'msg-1',
    text: 'สวัสดีชาวตี้',
    senderId: 'user-2',
    createdAt: new Date('2026-11-04T10:00:00Z'),
  };

  const tree = ChatMessageBubble({
    item,
    mine: false,
    isGroup: true,
    senderName: 'กัปตันตี้',
    senderAvatar: 'https://cdn.example.com/captain.jpg',
  });

  assert.equal(tree.type, 'View');
  // Avatar on left
  const avatarBtn = tree.props.children[0];
  assert.equal(avatarBtn.type, 'Pressable');
  assert.equal(avatarBtn.props.children.props.uri, 'https://cdn.example.com/captain.jpg');

  // Stack containing sender name, bubble container, and time
  const stack = tree.props.children[1];
  assert.equal(stack.props.children[0].props.children, 'กัปตันตี้');
  const bubbleContainer = stack.props.children[1];
  const bubble = Array.isArray(bubbleContainer.props.children) ? bubbleContainer.props.children[0] : bubbleContainer.props.children;
  assert.equal(bubble.type, 'Pressable');
  assert.equal(bubble.props.style[1].borderBottomLeftRadius, 4);
});

test('ChatMessageBubble renders sent image borderless without colored bubble frame', () => {
  const ChatMessageBubble = loadComponent('src/components/ChatMessageBubble.js');
  const item = {
    id: 'msg-img-1',
    mediaType: 'image',
    mediaUrl: 'https://cdn.example.com/photo.jpg',
    senderId: 'my-user-id',
    createdAt: new Date('2026-11-04T10:05:00Z'),
  };

  const tree = ChatMessageBubble({
    item,
    mine: true,
    isGroup: true,
    currentUserId: 'my-user-id',
  });

  const stack = tree.props.children.find((c) => c && c.type === 'View');
  const bubbleContainer = stack.props.children.find((c) => c && c.type === 'View' && c.props.children);
  const bubble = Array.isArray(bubbleContainer.props.children) ? bubbleContainer.props.children[0] : bubbleContainer.props.children;
  assert.equal(bubble.type, 'Pressable');
  const bubbleStyle = Array.isArray(bubble.props.style) ? bubble.props.style : [bubble.props.style];

  // Verify specialWrapper / transparent background and 0 borderWidth (borderless photo)
  const inlineBg = bubbleStyle.find((s) => s && s.backgroundColor !== undefined);
  assert.equal(inlineBg.backgroundColor, 'transparent');
  assert.equal(inlineBg.borderColor, 'transparent');
  assert.equal(inlineBg.borderWidth, 0);
});

test('ChatMessageBubble supports long-press to react and shows ReactionBadge when reactions exist', () => {
  const ChatMessageBubble = loadComponent('src/components/ChatMessageBubble.js');
  let longPressedItem = null;
  let reactionDetailsItem = null;

  const item = {
    id: 'msg-react-1',
    text: 'เจอกันที่ลานกิจกรรมตอนเที่ยง',
    senderId: 'user-3',
    createdAt: new Date('2026-11-04T11:00:00Z'),
    reactions: {
      'user-1': '❤️',
      'user-2': '👍',
      'user-4': '❤️',
    },
  };

  const tree = ChatMessageBubble({
    item,
    mine: false,
    isGroup: true,
    currentUserId: 'user-1',
    onLongPress: (target) => { longPressedItem = target; },
    onShowReactionDetails: (target) => { reactionDetailsItem = target; },
  });

  const stack = tree.props.children.find((c) => c && c.type === 'View');
  const bubbleContainer = stack.props.children.find((c) => c && c.type === 'View' && c.props.children);
  const [bubble, reactionLayer] = bubbleContainer.props.children;

  // Verify long-press trigger
  assert.equal(bubble.type, 'Pressable');
  bubble.props.onLongPress();
  assert.equal(longPressedItem.id, 'msg-react-1');

  // Verify reaction layer and badge
  assert.equal(reactionLayer.type, 'View');
  const reactionPressable = reactionLayer.props.children;
  assert.equal(reactionPressable.type, 'Pressable');
  reactionPressable.props.onPress();
  assert.equal(reactionDetailsItem.id, 'msg-react-1');

  const badge = reactionPressable.props.children;
  assert.equal(badge.type, 'ReactionBadge');
  assert.equal(badge.props.count, 3);
  assert.deepEqual(badge.props.emojis, ['❤️', '👍']);
});

test('ChatMessageBubble renders quoted replyTo preview inside bubble', () => {
  const ChatMessageBubble = loadComponent('src/components/ChatMessageBubble.js');
  let scrolledToMessageId = null;

  const item = {
    id: 'msg-reply-1',
    text: 'รับทราบ เดี๋ยวตามไป',
    senderId: 'my-user-id',
    createdAt: new Date('2026-11-04T11:05:00Z'),
    replyTo: {
      id: 'msg-react-1',
      senderId: 'user-3',
      text: 'เจอกันที่ลานกิจกรรมตอนเที่ยง',
    },
  };

  const tree = ChatMessageBubble({
    item,
    mine: true,
    isGroup: true,
    currentUserId: 'my-user-id',
    onScrollToMessage: (id) => { scrolledToMessageId = id; },
  });

  const stack = tree.props.children.find((c) => c && c.type === 'View');
  const bubbleContainer = stack.props.children.find((c) => c && c.type === 'View' && c.props.children);
  const bubble = Array.isArray(bubbleContainer.props.children) ? bubbleContainer.props.children[0] : bubbleContainer.props.children;
  const replyBubble = bubble.props.children.find((c) => c && c.props && c.props.accessibilityLabel === 'ข้อความที่ตอบกลับ');

  assert.equal(replyBubble.type, 'Pressable');
  replyBubble.props.onPress();
  assert.equal(scrolledToMessageId, 'msg-react-1');
});

test('GroupAvatar displays creator and members in list page (หน้าหลัง) with memberCount badge', () => {
  const GroupAvatar = loadComponent('src/components/GroupAvatar.js');
  const tree = GroupAvatar({
    avatarUri: null,
    hostAvatar: 'https://cdn.example.com/host.jpg',
    memberAvatars: ['https://cdn.example.com/m1.jpg'],
    partyId: 'party-list-1',
    memberCount: 5,
    size: 56,
  });

  assert.equal(tree.type, 'View');
  assert.equal(tree.props.style[1].width, 56);
  assert.equal(tree.props.style[1].height, 56);
  const children = tree.props.children;
  // Background member
  assert.equal(children[0].props.children.props.uri, 'https://cdn.example.com/m1.jpg');
  // Foreground host
  assert.equal(children[1].props.children.props.uri, 'https://cdn.example.com/host.jpg');
  // Badge +4 for 5 total members
  assert.equal(children[2].type, 'View');
  assert.equal(children[2].props.children.props.children[1], 4);
});

test('ChatPlusMenuButton renders + button with anchored popover attachment menu', () => {
  const ChatPlusMenuButton = loadComponent('src/components/ChatPlusMenuButton.js', {
    'expo-haptics': { selectionAsync: async () => {} },
    'react-native': {
      StyleSheet: { create: (s) => s, hairlineWidth: 1, absoluteFill: {} },
      View: 'View',
      Modal: 'Modal',
      useWindowDimensions: () => ({ width: 390, height: 844 }),
    },
  });

  const tree = ChatPlusMenuButton({
    onCamera: () => {},
    onPhotos: () => {},
    onVoice: () => {},
    onGif: () => {},
    onMusic: () => {},
  });

  // The outer fragment contains the Pressable plus button and the Modal popover
  assert.equal(tree.type, 'Fragment');
  const [plusButton, modal] = tree.props.children;
  assert.equal(plusButton.type, 'Pressable');
  assert.equal(plusButton.props.accessibilityLabel, 'เปิดเมนูไฟล์แนบ');
  assert.equal(plusButton.props.children.props.name, 'plus');

  assert.equal(modal.type, 'Modal');
  assert.equal(modal.props.transparent, true);
});

test('ChatMessageBubble supports tapping image to open full-screen preview and long-press to react on image', () => {
  const ChatMessageBubble = loadComponent('src/components/ChatMessageBubble.js');
  let previewedUri = null;
  let longPressedItem = null;

  const item = {
    id: 'msg-img-reaction-1',
    mediaType: 'image',
    mediaUrl: 'https://cdn.example.com/festival.jpg',
    senderId: 'user-festival',
    createdAt: new Date('2026-11-04T12:00:00Z'),
    reactions: {
      'user-1': '❤️',
      'user-2': '🎉',
    },
  };

  const tree = ChatMessageBubble({
    item,
    mine: false,
    isGroup: true,
    currentUserId: 'user-1',
    onPreviewImage: (uri) => { previewedUri = uri; },
    onLongPress: (target) => { longPressedItem = target; },
  });

  const stack = tree.props.children.find((c) => c && c.type === 'View');
  const bubbleContainer = stack.props.children.find((c) => c && c.type === 'View' && c.props.children);
  const [bubble, reactionLayer] = bubbleContainer.props.children;

  // The bubble contains the image container with DecryptedChatImage
  assert.equal(bubble.type, 'Pressable');
  const imageContainer = bubble.props.children.find((c) => c && c.type === 'View');
  const decryptedImage = imageContainer.props.children;
  assert.equal(decryptedImage.type, 'DecryptedChatImage');

  // Verify tapping image triggers full screen image preview
  decryptedImage.props.onPress('https://cdn.example.com/festival.jpg');
  assert.equal(previewedUri, 'https://cdn.example.com/festival.jpg');

  // Verify long-pressing image triggers reactions overlay with image details
  decryptedImage.props.onLongPress(null, { imageSize: { width: 300, height: 200 } });
  assert.equal(longPressedItem.id, 'msg-img-reaction-1');
  assert.equal(longPressedItem.imageSize.width, 300);

  // Verify reaction badge shows on the image bubble
  assert.equal(reactionLayer.type, 'View');
  const badge = reactionLayer.props.children.props.children;
  assert.equal(badge.type, 'ReactionBadge');
  assert.equal(badge.props.count, 2);
  assert.deepEqual(badge.props.emojis, ['❤️', '🎉']);
});

test('Ios26ChatComposer renders authentic iOS 26 Liquid Glass floating capsule with + menu and idle camera/mic buttons', () => {
  const Ios26ChatComposer = loadComponent('src/components/Ios26ChatComposer.js');

  const getStyleProp = (style, prop) => {
    if (Array.isArray(style)) {
      for (const s of style) {
        if (s && s[prop] !== undefined) return s[prop];
      }
      return undefined;
    }
    return style?.[prop];
  };

  let cameraOpened = false;
  let voiceStarted = false;

  const tree = Ios26ChatComposer({
    draft: '',
    canSend: true,
    onCamera: () => { cameraOpened = true; },
    onVoice: () => { voiceStarted = true; },
  });

  assert.equal(tree.type, 'View');
  const composerRow = tree.props.children.find((c) => c && c.type === 'View' && getStyleProp(c.props.style, 'marginHorizontal') === 16);
  assert.ok(composerRow, 'Composer row must exist');

  // Verify that composerRow background is transparent (no black background)
  assert.equal(getStyleProp(composerRow.props.style, 'backgroundColor'), 'transparent');

  // Floating capsule with borderRadius: 24
  const capsule = composerRow.props.children;
  assert.ok(capsule, 'Floating capsule with borderRadius: 24 must exist');
  assert.equal(getStyleProp(capsule.props.style, 'borderRadius'), 24);

  // Inside the capsule: Isolated plus layer
  const plusLayer = capsule.props.children.find((c) => c && c.type === 'View' && getStyleProp(c.props.style, 'marginRight') === 4);
  assert.ok(plusLayer, 'Isolated plus menu layer must exist inside the capsule');
  const plusBtn = plusLayer.props.children;
  assert.equal(plusBtn.type, 'ChatPlusMenuButton');

  // Verify Liquid Glass background exists inside the capsule
  const glassBg = capsule.props.children.find((c) => c && c.type === 'GlassBackground');
  assert.ok(glassBg, 'Liquid Glass background must be present on iOS 26');

  // Verify Center TextInput
  const textInput = capsule.props.children.find((c) => c && c.type === 'TextInput');
  assert.ok(textInput, 'TextInput must exist in the center');
  assert.equal(textInput.props.placeholder, 'พิมพ์ข้อความ...');

  const trailingSlot = capsule.props.children.find((c) => c && c.type === 'View' && c !== glassBg && c !== plusLayer);
  assert.ok(trailingSlot, 'Trailing accessory slot must exist');
  const actionsRow = trailingSlot.props.children;
  assert.equal(actionsRow.type, 'View');
  const [cameraBtn, micBtn] = actionsRow.props.children;
  assert.equal(cameraBtn.props.accessibilityLabel, 'เปิดกล้อง');
  assert.equal(micBtn.props.accessibilityLabel, 'ส่งข้อความเสียง');

  cameraBtn.props.onPress();
  assert.equal(cameraOpened, true);
  micBtn.props.onPress();
  assert.equal(voiceStarted, true);
});

test('Ios26ChatComposer morphs right accessory slot to prominent send button when text is entered', () => {
  const Ios26ChatComposer = loadComponent('src/components/Ios26ChatComposer.js');

  const getStyleProp = (style, prop) => {
    if (Array.isArray(style)) {
      for (const s of style) {
        if (s && s[prop] !== undefined) return s[prop];
      }
      return undefined;
    }
    return style?.[prop];
  };

  let sent = false;
  const tree = Ios26ChatComposer({
    draft: 'เจอกันที่ลานกิจกรรม',
    canSend: true,
    onSendText: () => { sent = true; },
  });

  const composerRow = tree.props.children.find((c) => c && c.type === 'View' && getStyleProp(c.props.style, 'marginHorizontal') === 16);
  const capsule = composerRow.props.children;
  const trailingSlot = capsule.props.children.find((c) => c && c.type === 'View' && getStyleProp(c.props.style, 'marginRight') === undefined);
  const sendBtn = trailingSlot.props.children;

  assert.equal(sendBtn.type, 'Pressable');
  assert.equal(sendBtn.props.accessibilityLabel, 'ส่งข้อความ');
  const resolvedStyle = typeof sendBtn.props.style === 'function' ? sendBtn.props.style({ pressed: false }) : sendBtn.props.style;
  assert.equal(getStyleProp(resolvedStyle, 'backgroundColor'), '#2563EB'); // iOS 26 Apple vibrant blue

  const icon = sendBtn.props.children;
  assert.equal(icon.type, 'FeatureIcon');
  assert.equal(icon.props.name, 'paperplane.fill');

  sendBtn.props.onPress();
  assert.equal(sent, true);
});

test('Ios26ChatComposer renders authentic iOS 26 voice recording capsule when isRecordingAudio is active', () => {
  const Ios26ChatComposer = loadComponent('src/components/Ios26ChatComposer.js');

  const getStyleProp = (style, prop) => {
    if (Array.isArray(style)) {
      for (const s of style) {
        if (s && s[prop] !== undefined) return s[prop];
      }
      return undefined;
    }
    return style?.[prop];
  };

  let cancelledVoice = false;
  let sentVoice = false;

  const tree = Ios26ChatComposer({
    isRecordingAudio: true,
    recordingSeconds: 8,
    recordingLevels: [0.1, 0.4, 0.7, 0.9],
    onCancelRecording: () => { cancelledVoice = true; },
    onSendRecording: () => { sentVoice = true; },
  });

  const voiceContainer = tree.props.children.find((c) => c && getStyleProp(c.props?.style, 'gap') === 8);
  assert.ok(voiceContainer, 'Voice recording bar container must exist');

  const [cancelBtn, waveCapsule, sendVoiceBtn] = voiceContainer.props.children;

  // Cancel circle button with xmark
  assert.equal(cancelBtn.type, 'Pressable');
  assert.equal(cancelBtn.props.accessibilityLabel, 'ยกเลิกการบันทึกเสียง');
  cancelBtn.props.onPress();
  assert.equal(cancelledVoice, true);

  // Waveform capsule
  assert.equal(waveCapsule.type, 'View');
  const [controlBtn, waveformBar, durationBadge] = waveCapsule.props.children;
  assert.equal(controlBtn.type, 'Pressable');
  assert.equal(waveformBar.type, 'AudioWaveformBar');
  assert.equal(waveformBar.props.isRecording, true);
  assert.deepEqual(waveformBar.props.levels, [0.1, 0.4, 0.7, 0.9]);

  const durationText = durationBadge.props.children;
  assert.equal(durationText.props.children, '0:08');

  // Send voice button
  assert.equal(sendVoiceBtn.type, 'Pressable');
  assert.equal(sendVoiceBtn.props.accessibilityLabel, 'ส่งข้อความเสียง');
  sendVoiceBtn.props.onPress();
  assert.equal(sentVoice, true);
});

test('Ios26ChatComposer renders reply preview banner above capsule when replyingTo is set', () => {
  const Ios26ChatComposer = loadComponent('src/components/Ios26ChatComposer.js');

  const getStyleProp = (style, prop) => {
    if (Array.isArray(style)) {
      for (const s of style) {
        if (s && s[prop] !== undefined) return s[prop];
      }
      return undefined;
    }
    return style?.[prop];
  };

  let cancelledReply = false;
  const replyingTo = {
    id: 'msg-reply-1',
    text: 'ข้อความต้นทางที่จะตอบกลับ',
    senderId: 'user-sender-99',
  };

  const tree = Ios26ChatComposer({
    replyingTo,
    conversationId: 'party-test-1',
    currentUserId: 'me',
    onCancelReply: () => { cancelledReply = true; },
  });

  const replyBanner = tree.props.children.find((c) => c && getStyleProp(c.props?.style, 'borderRadius') === 16);
  assert.ok(replyBanner, 'Reply banner must exist above composer');

  const glassBg = replyBanner.props.children.find((c) => c && c.type === 'GlassBackground');
  assert.ok(glassBg, 'Liquid glass background on reply banner');

  const replyPreview = replyBanner.props.children.find((c) => c && c.type === 'View' && c.props.children?.find?.((item) => item?.type === 'ReplyPreview'));
  assert.ok(replyPreview, 'Reply preview wrapper must exist');

  const closeBtn = replyBanner.props.children.find((c) => c && c.type === 'Pressable');
  assert.equal(closeBtn.props.accessibilityLabel, 'ยกเลิกการตอบกลับ');
  closeBtn.props.onPress();
  assert.equal(cancelledReply, true);
});

test('ChatPlusMenuButton.ios renders native iOS Menu with SF Symbols', () => {
  const Menu = (props) => ({ type: 'SwiftUIMenu', props });

  const ChatPlusMenuButtonIos = loadComponent('src/components/ChatPlusMenuButton.ios.js', {
    '@expo/ui/swift-ui': {
      Menu,
      Button: 'SwiftUIButton',
      Host: 'Host',
      Image: 'SwiftUIImage',
    },
    '@expo/ui/swift-ui/modifiers': {
      menuStyle: () => ({}),
      buttonStyle: () => ({}),
      menuIndicator: () => ({}),
      frame: (f) => f,
      accessibilityLabel: () => ({}),
    },
    'react-native': {
      StyleSheet: { create: (s) => s, hairlineWidth: 1, flatten: (s) => (Array.isArray(s) ? Object.assign({}, ...s) : s || {}) },
      View: 'View',
      useColorScheme: () => 'light',
    },
  });

  const tree = ChatPlusMenuButtonIos({
    onPhotos: () => {},
    onGif: () => {},
    onMusic: () => {},
  });

  assert.equal(tree.type, 'Host');
  const menu = tree.props.children;
  assert.equal(menu.type, Menu);
  assert.equal(menu.props.label.type, 'SwiftUIImage');
  assert.equal(menu.props.label.props.systemName, 'plus');

  const buttons = menu.props.children.filter(Boolean);
  assert.equal(buttons.length, 3);
  assert.equal(buttons[0].props.systemImage, 'photo.on.rectangle');
  assert.equal(buttons[1].props.systemImage, 'play.rectangle');
  assert.equal(buttons[2].props.systemImage, 'music.note');
  assert.equal(buttons.some((b) => b.props.systemImage === 'camera.fill'), false);
  assert.equal(buttons.some((b) => b.props.systemImage === 'mic.fill'), false);
});

test('ChatAttachmentMenu.ios renders native isolated SwiftUI Menu with SF Symbols', () => {
  const Menu = (props) => ({ type: 'SwiftUIMenu', props });

  const ChatAttachmentMenuIos = loadComponent('src/components/ChatAttachmentMenu.ios.js', {
    '@expo/ui/swift-ui': {
      Menu,
      Button: 'SwiftUIButton',
      Image: 'SwiftUIImage',
    },
    '@expo/ui/swift-ui/modifiers': {
      menuStyle: () => ({}),
      buttonStyle: () => ({}),
      menuIndicator: () => ({}),
      frame: (f) => f,
      accessibilityLabel: () => ({}),
    },
  });

  const tree = ChatAttachmentMenuIos({
    color: '#000000',
    onPhotos: () => {},
    onGif: () => {},
    onMusic: () => {},
    size: 36,
  });

  const menu = tree;
  assert.equal(menu.type, Menu);
  assert.equal(menu.props.label.type, 'SwiftUIImage');
  assert.equal(menu.props.label.props.systemName, 'plus');

  const buttons = menu.props.children.filter(Boolean);
  assert.equal(buttons.length, 3);
  assert.equal(buttons[0].props.systemImage, 'photo.on.rectangle');
  assert.equal(buttons[1].props.systemImage, 'play.rectangle');
  assert.equal(buttons[2].props.systemImage, 'music.note');
  assert.equal(buttons.some((b) => b.props.systemImage === 'camera.fill'), false);
  assert.equal(buttons.some((b) => b.props.systemImage === 'mic.fill'), false);
});
