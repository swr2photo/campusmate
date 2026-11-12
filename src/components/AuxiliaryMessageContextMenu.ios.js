import React, { useEffect, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Host } from '@expo/ui';
import { RNHostView } from '@expo/ui/swift-ui';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { BlurView } from 'expo-blur';
import { ContextMenuView } from 'react-native-ios-context-menu';
import { auxiliaryActionAllowed, auxiliaryMessageMenu } from '../utils/auxiliaryMessageMenu.mjs';
import { recordReactionUsage } from '../utils/messageReactions';
import { showInAppNotification } from './InAppNotificationBanner';

const EXTRA_REACTIONS = ['❤️', '👍', '😂', '😮', '😢', '🙏', '👎', '🔥', '🎉', '🥰', '👏', '😆', '💯', '🤔'];

// UIKit auxiliary content is a separate interactive view, not a SwiftUI preview snapshot.
export default function AuxiliaryMessageContextMenu({
  children, preview, item, policy, palette, currentUserId, quickReactions = [], forwardTargets = [], imageReady,
  title, onReply, onReact, onMoreReactions, onCopy, onCopyImage, onSaveImage,
  onEdit, onForward, onDelete, onUnsend, onReport,
}) {
  const menuRef = useRef(null);
  const queuedAction = useRef(null);
  const mounted = useRef(true);
  const selecting = useRef(false);
  const latest = useRef(null);
  const { width, fontScale } = useWindowDimensions();
  const pillWidth = Math.min(width - 32, 360);
  const cellSize = Math.max(44, Math.ceil(32 * fontScale + 12));
  const pillHeight = cellSize + 12;
  const options = { imageReady, canEdit: Boolean(onEdit), canReport: Boolean(onReport), forwardTargets, title };
  latest.current = { policy, options };
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; queuedAction.current = null; }; }, []);
  const finishDismissal = () => {
    const callback = queuedAction.current;
    queuedAction.current = null;
    if (mounted.current) callback?.();
  };
  const dismissThen = async callback => {
    if (selecting.current || latest.current.policy.pending || !latest.current.policy.available) return;
    selecting.current = true;
    queuedAction.current = callback;
    try { await menuRef.current.dismissMenu(); }
    catch {
      queuedAction.current = null;
      selecting.current = false;
      showInAppNotification({ title: 'กรุณาลองอีกครั้ง', message: 'ปิดเมนูแล้วลองเลือกอีกครั้ง', tone: 'warning' });
    }
    // Execute only from onMenuDidHide, after UIKit finishes its dismissal.
  };
  const selectMenuAction = key => {
    const current = latest.current;
    if (!auxiliaryActionAllowed(key, current.policy, current.options)) return;
    const actions = {
      reply: () => onReply?.(item), copy: () => onCopy?.(item), 'copy-image': onCopyImage,
      'save-image': () => onSaveImage?.(item), edit: () => onEdit?.(item),
      forward: () => onForward?.(item), delete: () => onDelete?.(item),
      unsend: () => onUnsend?.(item), report: () => onReport?.(item),
    };
    if (key.startsWith('forward:')) onForward?.(item, current.options.forwardTargets[Number(key.slice(8))].id);
    else actions[key]?.();
  };
  const emojis = [...new Set([...quickReactions, ...EXTRA_REACTIONS])];
  const ReactionSurface = isLiquidGlassAvailable() ? GlassView : BlurView;
  const renderReactions = () => (
    <ReactionSurface
      {...(ReactionSurface === GlassView ? { glassEffectStyle: 'regular', isInteractive: true } : { tint: palette.isDark ? 'dark' : 'light', intensity: 80 })}
      style={[styles.pill, { width: pillWidth, height: pillHeight, borderColor: palette.isDark ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.12)' }]}
    >
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always"
        contentContainerStyle={styles.reactions} style={styles.scroll} accessibilityLabel="เลือกอิโมจิ ปัดเพื่อดูเพิ่มเติม">
        {emojis.map(emoji => <Pressable key={emoji} accessibilityRole="button" accessibilityLabel={`แสดงความรู้สึก ${emoji}`}
          accessibilityState={{ selected: item.reactions?.[currentUserId] === emoji, disabled: policy.pending }}
          disabled={policy.pending} style={({ pressed }) => [styles.emoji, { width: cellSize, height: cellSize,
            backgroundColor: pressed || item.reactions?.[currentUserId] === emoji ? 'rgba(127,127,127,0.22)' : 'transparent' }]}
          onPress={() => { void dismissThen(() => { if (!latest.current.policy.available || latest.current.policy.pending) return; void recordReactionUsage(emoji); onReact?.(item, emoji); }); }}>
          <Text style={styles.emojiText}>{emoji}</Text>
        </Pressable>)}
      </ScrollView>
      <Pressable accessibilityRole="button" accessibilityLabel="อิโมจิเพิ่มเติม" disabled={policy.pending}
        style={[styles.emoji, styles.more, { width: cellSize, height: cellSize }]}
        onPress={() => { void dismissThen(() => onMoreReactions?.(item)); }}>
        <Text style={[styles.moreText, { color: palette.text }]}>＋</Text>
      </Pressable>
    </ReactionSurface>
  );
  return (
    <RNHostView matchContents>
      <ContextMenuView ref={menuRef} style={styles.trigger}
        menuConfig={auxiliaryMessageMenu(policy, options)}
        previewConfig={{ previewType: 'CUSTOM', previewSize: 'INHERIT', backgroundColor: 'clear', borderRadius: 18 }}
        auxiliaryPreviewConfig={{ anchorPosition: 'top', alignmentHorizontal: policy.mine ? 'previewTrailing' : 'previewLeading',
          width: pillWidth, height: pillHeight, marginPreview: 12, marginAuxiliaryPreview: 16 }}
        lazyPreview isAuxiliaryPreviewEnabled shouldWaitForMenuToHideBeforeFiringOnPressMenuItem
        shouldPreventLongPressGestureFromPropagating
        renderPreview={() => <View style={{ alignItems: policy.mine ? 'flex-end' : 'flex-start' }}><Host matchContents>{preview}</Host></View>}
        renderAuxiliaryPreview={renderReactions}
        onMenuWillShow={() => { selecting.current = false; queuedAction.current = null; }}
        onMenuDidHide={finishDismissal}
        onPressMenuItem={event => selectMenuAction(event.nativeEvent.actionKey)}>
        <Host matchContents>{children}</Host>
      </ContextMenuView>
    </RNHostView>
  );
}

const styles = StyleSheet.create({
  trigger: { alignSelf: 'flex-start' },
  pill: { flexDirection: 'row', alignItems: 'center', borderRadius: 999, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden', padding: 6 },
  scroll: { flex: 1 },
  reactions: { alignItems: 'center', paddingHorizontal: 2 },
  emoji: { alignItems: 'center', justifyContent: 'center', borderRadius: 999 },
  emojiText: { fontSize: 28 },
  more: { marginLeft: 2 },
  moreText: { fontSize: 26, fontWeight: '500' },
});
