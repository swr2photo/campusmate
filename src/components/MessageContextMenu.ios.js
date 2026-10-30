import React, { useEffect, useRef } from 'react';
import { UIManager, useWindowDimensions } from 'react-native';
import {
  Button,
  ContextMenu,
  ControlGroup,
  Divider,
  HStack,
  Image,
  ProgressView,
  Section,
  Spacer,
  VStack,
  ZStack,
} from '@expo/ui/swift-ui';
import {
  aspectRatio,
  background,
  buttonStyle,
  clipShape,
  disabled,
  font,
  foregroundStyle,
  frame,
  glassEffect,
  lineLimit,
  offset,
  padding,
  resizable,
  shadow,
} from '@expo/ui/swift-ui/modifiers';
import { Text } from './NativeTypography';
import { useDecryptedMedia } from '../hooks/useDecryptedMedia';
import { messageContextPolicy } from '../utils/messageContextPolicy.mjs';
import { copyImageToClipboard, getCachedAspectRatio } from '../utils/chatImageUtils';
import { isGifMessage } from '../utils/chatMediaLayout';
import { DEFAULT_QUICK_REACTIONS, recordReactionUsage } from '../utils/messageReactions';
import { showInAppNotification } from './InAppNotificationBanner';

// Metro reloads may target an older binary. Do not load the Fabric package until
// its native view exists; those clients retain the working SwiftUI menu.
const AuxiliaryMenu = UIManager?.getViewManagerConfig?.('RNIContextMenuView')
  ? require('./AuxiliaryMessageContextMenu.ios').default : null;

// The native menu keeps reactions, the message and its actions apart only with
// the auxiliary view; without it the chat uses its own three-part overlay.
export const NATIVE_MENU_AVAILABLE = Boolean(AuxiliaryMenu);

function toDate(timestamp) {
  if (!timestamp) return null;
  if (timestamp instanceof Date) return timestamp;
  if (typeof timestamp?.toDate === 'function') {
    try { return timestamp.toDate(); } catch { return null; }
  }
  if (typeof timestamp?.seconds === 'number') return new Date(timestamp.seconds * 1000);
  if (typeof timestamp === 'number') return new Date(timestamp < 1e11 ? timestamp * 1000 : timestamp);
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatTime(item) {
  const date = toDate(item?.createdAt || item?.time);
  if (!date || isNaN(date.getTime())) return '';
  const thaiMillis = date.getTime() + 7 * 60 * 60 * 1000;
  const thaiDate = new Date(thaiMillis);
  const hours = String(thaiDate.getUTCHours()).padStart(2, '0');
  const minutes = String(thaiDate.getUTCMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

function ContextPreview({ item, policy, imageUri: uri, loading, palette }) {
  const { width, height } = useWindowDimensions();
  const limit = Math.min(width - 64, 280);
  const maxHeight = Math.min(height * 0.32, 260);
  const ratio = getCachedAspectRatio(uri || policy.previewMediaUrl) || 1;
  const imageWidth = Math.min(limit, maxHeight * ratio);
  const imageHeight = imageWidth / ratio;
  const color = policy.mine ? palette.white : palette.text;

  if (policy.protectedMedia) {
    return (
      <VStack
        spacing={8}
        modifiers={[
          frame({ maxWidth: limit }),
          padding({ horizontal: 16, vertical: 14 }),
          background(policy.mine ? palette.accent : palette.incoming),
          clipShape('roundedRectangle', 18),
        ]}
      >
        <Image systemName="lock.fill" size={28} color={color} />
        <Text modifiers={[font({ size: 15, weight: 'semibold' }), foregroundStyle(color)]}>
          {item.mediaType === 'video' ? 'วิดีโอที่ส่ง' : 'รูปภาพที่ส่ง'}
        </Text>
        <Text modifiers={[font({ size: 13 }), foregroundStyle(color)]}>
          {(item.viewMode || item.videoMode) === 'once' ? 'ดูครั้งเดียว' : 'ดูซ้ำได้'}
        </Text>
      </VStack>
    );
  }

  if (policy.hasImage) {
    if (uri) {
      return (
        <VStack spacing={6}>
        <ZStack alignment="bottomLeading">
          <Image
            uiImage={uri}
            modifiers={[
              resizable(),
              aspectRatio({ contentMode: 'fit' }),
              frame({ width: imageWidth, height: imageHeight }),
              clipShape('roundedRectangle', 18),
            ]}
          />
          {isGifMessage(item) ? (
            <HStack
              modifiers={[
                padding({ horizontal: 6, vertical: 3 }),
                background('rgba(0, 0, 0, 0.65)'),
                clipShape('roundedRectangle', 6),
                offset({ x: 8, y: -8 }),
              ]}
            >
              <Text modifiers={[font({ size: 10, weight: 'bold' }), foregroundStyle('#FFFFFF')]}>GIF</Text>
            </HStack>
          ) : null}
        </ZStack>
        {policy.hasText ? <Text modifiers={[font({ size: 14 }), foregroundStyle(color), lineLimit(2), padding({ horizontal: 10, vertical: 6 }), background(policy.mine ? palette.accent : palette.incoming), clipShape('roundedRectangle', 12)]}>{item.text}</Text> : null}
        </VStack>
      );
    }
    return (
      <VStack modifiers={[frame({ width: Math.min(limit - 28, 200), height: 140 })]}>
        {loading ? <ProgressView /> : <Image systemName="photo" size={30} color={color} />}
      </VStack>
    );
  }

  if (item.mediaType === 'track') {
    return (
      <VStack
        spacing={6}
        modifiers={[
          frame({ maxWidth: limit }),
          padding({ horizontal: 16, vertical: 12 }),
          background(policy.mine ? palette.accent : palette.incoming),
          clipShape('roundedRectangle', 18),
        ]}
      >
        <Image systemName="music.note" size={28} color={color} />
        <Text modifiers={[font({ size: 15, weight: 'semibold' }), foregroundStyle(color), lineLimit(2)]}>
          {item.trackName || item.text || 'เพลงที่แชร์'}
        </Text>
        <Text modifiers={[font({ size: 13 }), foregroundStyle(color), lineLimit(1)]}>
          {Array.isArray(item.artists) ? item.artists.map(artist => typeof artist === 'string' ? artist : artist?.name || '').filter(Boolean).join(', ') : item.artists || ''}
        </Text>
      </VStack>
    );
  }

  if (item.mediaType === 'audio' || item.audioUrl) {
    return (
      <VStack
        spacing={6}
        modifiers={[
          frame({ maxWidth: limit }),
          padding({ horizontal: 16, vertical: 12 }),
          background(policy.mine ? palette.accent : palette.incoming),
          clipShape('roundedRectangle', 18),
        ]}
      >
        <Image systemName="waveform" size={30} color={color} />
        <Text modifiers={[font({ size: 15 }), foregroundStyle(color)]}>ข้อความเสียง</Text>
      </VStack>
    );
  }

  if (item.mediaType === 'video') {
    return (
      <VStack
        spacing={6}
        modifiers={[
          frame({ maxWidth: limit }),
          padding({ horizontal: 16, vertical: 12 }),
          background(policy.mine ? palette.accent : palette.incoming),
          clipShape('roundedRectangle', 18),
        ]}
      >
        <Image systemName="video.fill" size={30} color={color} />
        <Text modifiers={[font({ size: 15 }), foregroundStyle(color)]}>วิดีโอที่ส่ง</Text>
      </VStack>
    );
  }

  return (
    <VStack
      spacing={8}
      modifiers={[
        frame({ maxWidth: limit }),
        padding({ horizontal: 14, vertical: 10 }),
        background(policy.mine ? palette.accent : palette.incoming),
        clipShape('roundedRectangle', 18),
      ]}
    >
      <Text modifiers={[font({ size: 16 }), foregroundStyle(color), lineLimit(8)]}>
        {item.text || ''}
      </Text>
    </VStack>
  );
}

function NativeMessageContextMenu({
  children,
  item,
  currentUserId,
  conversationId,
  palette,
  quickReactions = DEFAULT_QUICK_REACTIONS,
  forwardTargets = [],
  onReply,
  onReact,
  onMoreReactions,
  onCopy,
  onSaveImage,
  onEdit,
  onForward,
  onDelete,
  onUnsend,
  onReport,
}) {
  const policy = messageContextPolicy(item, currentUserId);
  const presentationTimer = useRef(null);
  useEffect(() => () => clearTimeout(presentationTimer.current), []);
  // No protected media URL is ever passed to the decryption hook.
  const { uri: exportUri, loading } = useDecryptedMedia(policy.previewMediaUrl, { conversationId, currentUserId, mediaType: 'image' });
  const imageUri = exportUri || (policy.previewMediaUrl && !policy.previewMediaUrl.includes('.enc') ? policy.previewMediaUrl : null);
  const afterMenu = callback => {
    // Expo's ContextMenu currently exposes no dismissal-completion event.
    // Defer modal/system presentations until the native action has dismissed.
    clearTimeout(presentationTimer.current);
    presentationTimer.current = setTimeout(() => { presentationTimer.current = null; callback(); }, 250);
  };
  const copyImage = async () => {
    if (!policy.canExportImage || !imageUri) return;
    const copied = await copyImageToClipboard(imageUri);
    showInAppNotification({ title: copied ? 'คัดลอกรูปภาพแล้ว' : 'คัดลอกรูปภาพไม่สำเร็จ', message: copied ? 'คัดลอกรูปภาพลงในคลิปบอร์ดแล้ว' : 'กรุณารอให้รูปโหลดเสร็จแล้วลองอีกครั้ง', tone: copied ? 'success' : 'warning' });
  };
  if (!policy.available) return children;

  const timeString = formatTime(item);

  if (AuxiliaryMenu) return (
    <AuxiliaryMenu item={item} policy={policy} palette={palette} currentUserId={currentUserId} quickReactions={quickReactions}
      forwardTargets={forwardTargets} imageReady={Boolean(imageUri)} title={timeString}
      onReply={onReply} onReact={onReact} onMoreReactions={onMoreReactions} onCopy={onCopy}
      onCopyImage={copyImage} onSaveImage={onSaveImage} onEdit={onEdit} onForward={onForward}
      onDelete={onDelete} onUnsend={onUnsend} onReport={onReport}
      preview={<ContextPreview item={item} policy={policy} imageUri={imageUri} loading={loading} palette={palette} />}>
      {children}
    </AuxiliaryMenu>
  );

  return (
    <ContextMenu>
      <ContextMenu.Trigger>{children}</ContextMenu.Trigger>
      <ContextMenu.Preview>
        <ContextPreview item={item} policy={policy} imageUri={imageUri} loading={loading} palette={palette} />
      </ContextMenu.Preview>
      <ContextMenu.Items>
        {/* Quick Reactions Section - Separated completely from message preview */}
        <Section>
          <ControlGroup label="แสดงความรู้สึก">
            {quickReactions.map((emoji) => (
              <Button
                key={emoji}
                label={emoji}
                modifiers={[disabled(policy.pending)]}
                onPress={() => {
                  void recordReactionUsage(emoji);
                  onReact?.(item, emoji);
                }}
              />
            ))}
          </ControlGroup>
          <Button
            label="อิโมจิเพิ่มเติม..."
            systemImage="face.smiling"
            modifiers={[disabled(policy.pending)]}
            onPress={() => afterMenu(() => onMoreReactions?.(item))}
          />
        </Section>

        {/* Action Items Section with Timestamp Header */}
        <Section title={timeString}>
          <Button
            label="ตอบกลับ"
            systemImage="arrowshape.turn.up.left"
            modifiers={[disabled(policy.pending)]}
            onPress={() => onReply?.(item)}
          />

          {policy.canForward ? (
            <ContextMenu>
              <ContextMenu.Trigger>
                <Button
                  label="ส่งต่อ"
                  systemImage="paperplane"
                  onPress={() => afterMenu(() => onForward?.(item))}
                />
              </ContextMenu.Trigger>
              <ContextMenu.Items>
                <Button
                  label="เลือกบทสนทนา..."
                  systemImage="ellipsis.message"
                  onPress={() => afterMenu(() => onForward?.(item))}
                />
                {forwardTargets.map((conv) => (
                  <Button
                    key={conv.id}
                    label={conv.name || 'แชต'}
                    systemImage="person.crop.circle"
                    onPress={() => afterMenu(() => onForward?.(item, conv.id))}
                  />
                ))}
              </ContextMenu.Items>
            </ContextMenu>
          ) : null}

          {policy.canExportImage ? (
            <Button
              label="บันทึกรูปภาพ"
              systemImage="arrow.down.to.line"
              onPress={() => afterMenu(() => onSaveImage?.(item))}
            />
          ) : null}
          {policy.canExportImage ? (
            <Button
              label="คัดลอกรูปภาพ"
              systemImage="doc.on.doc"
              modifiers={[disabled(!imageUri)]}
              onPress={() => { void copyImage(); }}
            />
          ) : null}
          {policy.hasText ? (
            <Button
              label={policy.hasImage ? 'คัดลอกคำบรรยาย' : 'คัดลอกข้อความ'}
              systemImage="doc.on.doc"
              onPress={() => onCopy?.(item)}
            />
          ) : null}
          {policy.canEdit && onEdit ? (
            <Button
              label="แก้ไข"
              systemImage="pencil"
              onPress={() => onEdit(item)}
            />
          ) : null}
        </Section>

        {/* Destructive Section */}
        <Section>
          <Button
            label="ลบสำหรับคุณ"
            systemImage="trash"
            role="destructive"
            modifiers={[disabled(policy.pending)]}
            onPress={() => afterMenu(() => onDelete?.(item))}
          />
          {policy.mine ? (
            <Button
              label="ยกเลิกการส่ง"
              systemImage="arrow.uturn.backward.circle"
              role="destructive"
              modifiers={[disabled(policy.pending)]}
              onPress={() => onUnsend?.(item)}
            />
          ) : onReport ? (
            <Button
              label="รายงานข้อความนี้"
              systemImage="flag"
              role="destructive"
              modifiers={[disabled(policy.pending)]}
              onPress={() => afterMenu(() => onReport(item))}
            />
          ) : null}
        </Section>
      </ContextMenu.Items>
    </ContextMenu>
  );
}

// This component lives inside the chat's existing SwiftUI Host.
export default function MessageContextMenu({ enabled, children, ...props }) {
  return enabled ? <NativeMessageContextMenu {...props}>{children}</NativeMessageContextMenu> : children;
}
