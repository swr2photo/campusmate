import { Pressable } from './NativePressable';
import Text from './AppText';
import { AppTextInput as TextInput } from './AppText';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image as RNImage, Keyboard, KeyboardAvoidingView, Modal, PanResponder, Platform, ScrollView, StatusBar as RNStatusBar, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImageManipulator from 'expo-image-manipulator';
import * as FileSystem from 'expo-file-system/legacy';
import { WebView } from 'react-native-webview';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import FeatureIcon from './FeatureIcon';
import { showAlert } from '../utils/appAlert';

const EMPTY_IMAGE_URIS = [];

// Formal Studio Darkroom palette (Obsidian Monochrome + understated film tones)
const STUDIO = {
  bg: '#080A0D',
  surface: '#11141A',
  surfaceRaised: '#191D26',
  border: 'rgba(255, 255, 255, 0.09)',
  borderStrong: 'rgba(255, 255, 255, 0.18)',
  ink: '#FFFFFF',
  inkMuted: '#A1A1AA',
  inkSubtle: '#71717A',
  onLight: '#090B0E',
  scrim: 'rgba(0, 0, 0, 0.72)',
};

const FILTER_PRESETS = [
  { id: 'normal', name: 'ต้นฉบับ', swatchA: '#2A2F3A', swatchB: '#525866' },
  { id: 'vivid', name: 'คมชัด', swatchA: '#23395B', swatchB: '#6E91C2' },
  { id: 'warm', name: 'โทนอุ่น', swatchA: '#6E472B', swatchB: '#C89B6E' },
  { id: 'cool', name: 'โทนเย็น', swatchA: '#1B365D', swatchB: '#7CA3CE' },
  { id: 'bw', name: 'ขาวดำ', swatchA: '#14161A', swatchB: '#E4E4E7' },
  { id: 'vintage', name: 'ฟิล์ม', swatchA: '#554738', swatchB: '#B8A48A' },
];

const CROP_RATIOS = [
  { id: 'original', name: 'เดิม', ratio: null, iconW: 16, iconH: 16, dashed: false },
  { id: 'free', name: 'อิสระ', ratio: 'free', iconW: 16, iconH: 16, dashed: true },
  { id: '1:1', name: '1:1', ratio: 1, iconW: 15, iconH: 15, dashed: false },
  { id: '4:5', name: '4:5', ratio: 4 / 5, iconW: 13, iconH: 16, dashed: false },
  { id: '3:4', name: '3:4', ratio: 3 / 4, iconW: 12, iconH: 16, dashed: false },
  { id: '4:3', name: '4:3', ratio: 4 / 3, iconW: 16, iconH: 12, dashed: false },
  { id: '16:9', name: '16:9', ratio: 16 / 9, iconW: 18, iconH: 10, dashed: false },
  { id: '2:3', name: '2:3', ratio: 2 / 3, iconW: 11, iconH: 16, dashed: false },
];

// Headless HTML for fast canvas-based photo filter processing
const FILTER_PROCESSOR_HTML = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0"/>
  <style>
    html, body { margin: 0; padding: 0; background: transparent; overflow: hidden; }
    canvas { display: none; }
  </style>
</head>
<body>
  <canvas id="c"></canvas>
  <script>
    function send(obj) {
      try {
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(JSON.stringify(obj));
        }
      } catch(e) {}
    }

    function applyFilter(base64Src, filterType, requestId) {
      var img = new Image();
      img.onload = function() {
        try {
          var canvas = document.getElementById('c');
          var maxDim = 1080;
          var w = img.width;
          var h = img.height;
          if (w > maxDim || h > maxDim) {
            if (w > h) {
              h = Math.round((h * maxDim) / w);
              w = maxDim;
            } else {
              w = Math.round((w * maxDim) / h);
              h = maxDim;
            }
          }
          canvas.width = w;
          canvas.height = h;
          var ctx = canvas.getContext('2d');

          if (filterType === 'bw') {
            ctx.filter = 'grayscale(100%) contrast(115%) brightness(102%)';
          } else if (filterType === 'vivid') {
            ctx.filter = 'saturate(165%) contrast(115%) brightness(103%)';
          } else if (filterType === 'warm') {
            ctx.filter = 'sepia(35%) saturate(135%) brightness(104%)';
          } else if (filterType === 'cool') {
            ctx.filter = 'hue-rotate(185deg) sepia(18%) hue-rotate(-185deg) saturate(120%) brightness(103%)';
          } else if (filterType === 'vintage') {
            ctx.filter = 'sepia(55%) contrast(92%) brightness(96%) saturate(110%)';
          } else {
            ctx.filter = 'none';
          }

          ctx.drawImage(img, 0, 0, w, h);

          if (filterType === 'cool') {
            ctx.fillStyle = 'rgba(0, 110, 255, 0.07)';
            ctx.fillRect(0, 0, w, h);
          } else if (filterType === 'vintage') {
            ctx.fillStyle = 'rgba(255, 220, 150, 0.05)';
            ctx.fillRect(0, 0, w, h);
          }

          var resultBase64 = canvas.toDataURL('image/jpeg', 0.80);
          send({
            requestId: requestId,
            success: true,
            base64: resultBase64
          });
        } catch(err) {
          send({ requestId: requestId, success: false, error: String(err) });
        }
      };
      img.onerror = function() {
        send({ requestId: requestId, success: false, error: 'Image failed to load' });
      };
      img.src = base64Src;
    }

    function onMsg(data) {
      try {
        var payload = typeof data === 'string' ? JSON.parse(data) : data;
        if (payload && payload.action === 'applyFilter') {
          applyFilter(payload.base64, payload.filterType, payload.requestId);
        }
      } catch(e) {}
    }

    window.addEventListener('message', function(e) { onMsg(e.data); });
    document.addEventListener('message', function(e) { onMsg(e.data); });
    send({ type: 'ready' });
  </script>
</body>
</html>`;

// Helper to detect which handle or region is being touched
const getHandleAtPosition = (locationX, locationY, imageDisplayRect, curBox) => {
  if (!imageDisplayRect?.width || !imageDisplayRect?.height || !curBox?.width || !curBox?.height) {
    return null;
  }
  const boxLeft = imageDisplayRect.x + curBox.x;
  const boxTop = imageDisplayRect.y + curBox.y;
  const boxRight = boxLeft + curBox.width;
  const boxBottom = boxTop + curBox.height;

  const CORNER_RADIUS = 44; // Comfortable 44pt touch zone for corner brackets
  const EDGE_MARGIN = 36;   // 36pt touch zone for edge handles

  // Check 4 corners first (corners take priority)
  if (Math.hypot(locationX - boxLeft, locationY - boxTop) <= CORNER_RADIUS) return 'tl';
  if (Math.hypot(locationX - boxRight, locationY - boxTop) <= CORNER_RADIUS) return 'tr';
  if (Math.hypot(locationX - boxLeft, locationY - boxBottom) <= CORNER_RADIUS) return 'bl';
  if (Math.hypot(locationX - boxRight, locationY - boxBottom) <= CORNER_RADIUS) return 'br';

  // Check 4 edges
  if (
    Math.abs(locationY - boxTop) <= EDGE_MARGIN &&
    locationX >= boxLeft - 16 &&
    locationX <= boxRight + 16
  ) {
    return 't';
  }
  if (
    Math.abs(locationY - boxBottom) <= EDGE_MARGIN &&
    locationX >= boxLeft - 16 &&
    locationX <= boxRight + 16
  ) {
    return 'b';
  }
  if (
    Math.abs(locationX - boxLeft) <= EDGE_MARGIN &&
    locationY >= boxTop - 16 &&
    locationY <= boxBottom + 16
  ) {
    return 'l';
  }
  if (
    Math.abs(locationX - boxRight) <= EDGE_MARGIN &&
    locationY >= boxTop - 16 &&
    locationY <= boxBottom + 16
  ) {
    return 'r';
  }

  // Check inside box for moving/panning
  if (
    locationX >= boxLeft &&
    locationX <= boxRight &&
    locationY >= boxTop &&
    locationY <= boxBottom
  ) {
    return 'move';
  }

  return null;
};

export default function ChatImageEditorModal({
  visible,
  imageUri,
  imageUris = EMPTY_IMAGE_URIS,
  onClose,
  onSend,
  colors,
  initialCaption = '',
  confirmLabel = 'ส่ง',
  showCaption = true,
}) {
  const insets = useSafeAreaInsets();
  const [activeUri, setActiveUri] = useState(null);
  const [originalUri, setOriginalUri] = useState(null);
  const [urisList, setUrisList] = useState([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [caption, setCaption] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingLabel, setProcessingLabel] = useState('กำลังประมวลผลรูปภาพ...');
  const [selectedFilter, setSelectedFilter] = useState('normal');
  const [selectedCropRatio, setSelectedCropRatio] = useState('original');
  const [activeTab, setActiveTab] = useState('tools'); // 'tools' | 'crop' | 'filters'
  const [dimensions, setDimensions] = useState({ width: 1, height: 1 });
  const [hasEdits, setHasEdits] = useState(false);
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);
  const [stageLayout, setStageLayout] = useState({ width: 0, height: 0, x: 0, y: 0 });
  const [cropBox, setCropBox] = useState({ x: 0, y: 0, width: 0, height: 0 });
  const [cropOrientation, setCropOrientation] = useState('portrait'); // 'portrait' | 'landscape'
  const [isDraggingCrop, setIsDraggingCrop] = useState(false);

  const cropBoxRef = useRef({ x: 0, y: 0, width: 0, height: 0 });
  const activeHandleRef = useRef(null);
  const startDragBoxRef = useRef({ x: 0, y: 0, width: 0, height: 0 });
  const baseCropUriRef = useRef(null);
  const baseDimensionsRef = useRef({ width: 1, height: 1 });
  const webViewRef = useRef(null);
  const isWebViewReadyRef = useRef(false);
  const pendingResolvers = useRef({});
  const baseBeforeFilterUri = useRef(null);
  const cachedFilterUris = useRef({});
  const editedUrisMap = useRef({});
  const confirmingRef = useRef(false);

  const triggerHaptic = useCallback((type = 'selection') => {
    try {
      if (type === 'selection') {
        Haptics?.selectionAsync?.();
      } else if (type === 'impact') {
        Haptics?.impactAsync?.(Haptics.ImpactFeedbackStyle.Light);
      }
    } catch {}
  }, []);

  // Track keyboard state for clean non-floating layout
  useEffect(() => {
    const showSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      () => setIsKeyboardOpen(true)
    );
    const hideSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => setIsKeyboardOpen(false)
    );
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  // Initialize or reset image when opened
  useEffect(() => {
    if (visible) {
      const list = imageUris && imageUris.length > 0 ? imageUris : (imageUri ? [imageUri] : []);
      const startIndex = Math.max(0, list.indexOf(imageUri));
      const first = list[startIndex] || imageUri || null;
      setUrisList(list);
      setSelectedIdx(startIndex);
      setActiveUri(first);
      setOriginalUri(first);
      baseCropUriRef.current = first;
      baseBeforeFilterUri.current = first;
      cachedFilterUris.current = {};
      editedUrisMap.current = {};
      setCaption(initialCaption);
      setSelectedFilter('normal');
      setSelectedCropRatio('original');
      setCropOrientation('portrait');
      setActiveTab('tools');
      setHasEdits(false);

      if (first) {
        RNImage.getSize(
          first,
          (w, h) => {
            baseDimensionsRef.current = { width: w, height: h };
            setDimensions({ width: w, height: h });
          },
          () => {
            baseDimensionsRef.current = { width: 1000, height: 1000 };
            setDimensions({ width: 1000, height: 1000 });
          }
        );
      }
    }
  }, [visible, imageUri, imageUris, initialCaption]);

  // Precise calculation of fitted image bounds inside stageFrame
  const imageDisplayRect = useMemo(() => {
    const stageW = stageLayout.width;
    const stageH = stageLayout.height;
    const baseW = baseDimensionsRef.current?.width || dimensions.width || 1000;
    const baseH = baseDimensionsRef.current?.height || dimensions.height || 1000;

    if (!stageW || !stageH || !baseW || !baseH) {
      return { x: 0, y: 0, width: stageW || 300, height: stageH || 300 };
    }

    const imgRatio = baseW / baseH;
    const stageRatio = stageW / stageH;

    let renderedW = stageW;
    let renderedH = stageH;
    let renderedX = 0;
    let renderedY = 0;

    if (imgRatio > stageRatio) {
      renderedW = stageW;
      renderedH = Math.round(stageW / imgRatio);
      renderedX = 0;
      renderedY = Math.round((stageH - renderedH) / 2);
    } else {
      renderedH = stageH;
      renderedW = Math.round(stageH * imgRatio);
      renderedX = Math.round((stageW - renderedW) / 2);
      renderedY = 0;
    }

    return { x: renderedX, y: renderedY, width: renderedW, height: renderedH };
  }, [stageLayout.width, stageLayout.height, dimensions.width, dimensions.height]);

  // Sync cropBox whenever imageDisplayRect changes or when entering original mode
  useEffect(() => {
    if (imageDisplayRect.width > 0 && imageDisplayRect.height > 0) {
      if (cropBoxRef.current.width === 0 || selectedCropRatio === 'original') {
        const full = { x: 0, y: 0, width: imageDisplayRect.width, height: imageDisplayRect.height };
        setCropBox(full);
        cropBoxRef.current = full;
      }
    }
  }, [imageDisplayRect.width, imageDisplayRect.height, selectedCropRatio]);

  const cropGestureStateRef = useRef({ activeTab, imageDisplayRect, selectedCropRatio });
  cropGestureStateRef.current = { activeTab, imageDisplayRect, selectedCropRatio };
  const triggerHapticRef = useRef(triggerHaptic);
  triggerHapticRef.current = triggerHaptic;
  const cropReceiverRef = useRef(null);
  const cropReceiverOriginRef = useRef(null);
  const measureCropReceiver = useCallback(() => {
    cropReceiverRef.current?.measure?.((_x, _y, _width, _height, pageX, pageY) => {
      if (Number.isFinite(pageX) && Number.isFinite(pageY)) {
        cropReceiverOriginRef.current = { x: pageX, y: pageY };
      }
    });
  }, []);

  const panResponder = useMemo(() => {
    const pointFor = (evt) => {
      const { locationX, locationY, pageX, pageY } = evt.nativeEvent;
      const origin = cropReceiverOriginRef.current;
      if (origin && Number.isFinite(pageX) && Number.isFinite(pageY)) {
        return { x: pageX - origin.x, y: pageY - origin.y };
      }
      return { x: locationX, y: locationY };
    };
    const claim = (evt, keepActive) => {
      const { activeTab: tab, imageDisplayRect: rect } = cropGestureStateRef.current;
      if (tab !== 'crop') return false;
      if (keepActive && activeHandleRef.current) return true;
      const { x, y } = pointFor(evt);
      const handle = getHandleAtPosition(x, y, rect, cropBoxRef.current);
      if (!handle) return false;
      activeHandleRef.current = handle;
      startDragBoxRef.current = { ...cropBoxRef.current };
      return true;
    };
    const finish = () => {
      setIsDraggingCrop(false);
      activeHandleRef.current = null;
      measureCropReceiver();
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: (evt) => claim(evt, false),
      onStartShouldSetPanResponderCapture: (evt) => claim(evt, false),
      onMoveShouldSetPanResponder: (evt) => claim(evt, true),
      onMoveShouldSetPanResponderCapture: (evt) => claim(evt, true),
      onPanResponderGrant: () => {
        setIsDraggingCrop(true);
        if (activeHandleRef.current !== 'move' && cropGestureStateRef.current.selectedCropRatio !== 'free') {
          setSelectedCropRatio('free');
        }
        triggerHapticRef.current('impact');
      },
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderMove: (_evt, gestureState) => {
        const handle = activeHandleRef.current;
        if (!handle) return;
        const init = startDragBoxRef.current;
        const imgW = cropGestureStateRef.current.imageDisplayRect.width;
        const imgH = cropGestureStateRef.current.imageDisplayRect.height;
        const MIN_SIZE = 50;

        const { dx, dy } = gestureState;
        let newX = init.x;
        let newY = init.y;
        let newW = init.width;
        let newH = init.height;

        if (handle === 'move') {
          newX = Math.max(0, Math.min(imgW - init.width, init.x + dx));
          newY = Math.max(0, Math.min(imgH - init.height, init.y + dy));
        } else if (handle === 'tl') {
          newX = Math.max(0, Math.min(init.x + init.width - MIN_SIZE, init.x + dx));
          newY = Math.max(0, Math.min(init.y + init.height - MIN_SIZE, init.y + dy));
          newW = init.width - (newX - init.x);
          newH = init.height - (newY - init.y);
        } else if (handle === 'tr') {
          newY = Math.max(0, Math.min(init.y + init.height - MIN_SIZE, init.y + dy));
          newW = Math.max(MIN_SIZE, Math.min(imgW - init.x, init.width + dx));
          newH = init.height - (newY - init.y);
        } else if (handle === 'bl') {
          newX = Math.max(0, Math.min(init.x + init.width - MIN_SIZE, init.x + dx));
          newW = init.width - (newX - init.x);
          newH = Math.max(MIN_SIZE, Math.min(imgH - init.y, init.height + dy));
        } else if (handle === 'br') {
          newW = Math.max(MIN_SIZE, Math.min(imgW - init.x, init.width + dx));
          newH = Math.max(MIN_SIZE, Math.min(imgH - init.y, init.height + dy));
        } else if (handle === 't') {
          newY = Math.max(0, Math.min(init.y + init.height - MIN_SIZE, init.y + dy));
          newH = init.height - (newY - init.y);
        } else if (handle === 'b') {
          newH = Math.max(MIN_SIZE, Math.min(imgH - init.y, init.height + dy));
        } else if (handle === 'l') {
          newX = Math.max(0, Math.min(init.x + init.width - MIN_SIZE, init.x + dx));
          newW = init.width - (newX - init.x);
        } else if (handle === 'r') {
          newW = Math.max(MIN_SIZE, Math.min(imgW - init.x, init.width + dx));
        }

        const nextBox = {
          x: Math.round(newX),
          y: Math.round(newY),
          width: Math.round(newW),
          height: Math.round(newH),
        };
        cropBoxRef.current = nextBox;
        setCropBox(nextBox);
      },
      onPanResponderRelease: () => {
        finish();
        triggerHapticRef.current('selection');
      },
      onPanResponderTerminate: finish,
    });
  }, [measureCropReceiver]);

  // Handle messages from headless WebView
  const handleWebViewMessage = useCallback(async (event) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (data.type === 'ready') {
        isWebViewReadyRef.current = true;
        return;
      }

      if (data.requestId && pendingResolvers.current[data.requestId]) {
        const { resolve, reject } = pendingResolvers.current[data.requestId];
        delete pendingResolvers.current[data.requestId];

        if (data.success && data.base64) {
          try {
            const fileUri = `${FileSystem.cacheDirectory}chat_filter_${data.requestId}.jpg`;
            const cleanBase64 = data.base64.replace(/^data:image\/jpeg;base64,/, '');
            await FileSystem.writeAsStringAsync(fileUri, cleanBase64, {
              encoding: FileSystem.EncodingType.Base64,
            });
            resolve(fileUri);
          } catch (writeErr) {
            reject(writeErr);
          }
        } else {
          reject(new Error(data.error || 'Filter processing failed'));
        }
      }
    } catch (e) {
      console.warn('[ChatImageEditor] Message parse error:', e);
    }
  }, []);

  // Switch image when tapping thumbnail in multi-photo mode
  const handleSelectImageIndex = (idx) => {
    if (idx === selectedIdx) return;
    if (activeUri) {
      editedUrisMap.current[selectedIdx] = activeUri;
    }

    const nextUri = editedUrisMap.current[idx] || urisList[idx];
    if (nextUri) {
      setSelectedIdx(idx);
      setActiveUri(nextUri);
      setOriginalUri(urisList[idx]);
      baseCropUriRef.current = nextUri;
      baseBeforeFilterUri.current = nextUri;
      cachedFilterUris.current = {};
      setSelectedFilter('normal');
      setSelectedCropRatio('original');
      RNImage.getSize(
        nextUri,
        (w, h) => {
          baseDimensionsRef.current = { width: w, height: h };
          setDimensions({ width: w, height: h });
        },
        () => {
          baseDimensionsRef.current = { width: 1000, height: 1000 };
          setDimensions({ width: 1000, height: 1000 });
        }
      );
    }
  };

  // Helper to cleanly crop a source image to a numeric ratio without modifying the uncropped base
  const applyCropToSource = async (sourceUri, sourceWidth, sourceHeight, ratio) => {
    if (typeof ratio !== 'number' || !Number.isFinite(ratio) || ratio <= 0 || !sourceWidth || !sourceHeight) {
      return { uri: sourceUri, width: sourceWidth, height: sourceHeight };
    }
    let cropW = sourceWidth;
    let cropH = sourceHeight;

    if (ratio === 1) {
      const minSide = Math.min(sourceWidth, sourceHeight);
      cropW = minSide;
      cropH = minSide;
    } else if (sourceWidth / sourceHeight > ratio) {
      cropW = Math.floor(sourceHeight * ratio);
      cropH = sourceHeight;
    } else {
      cropW = sourceWidth;
      cropH = Math.floor(sourceWidth / ratio);
    }

    const originX = Math.max(0, Math.floor((sourceWidth - cropW) / 2));
    const originY = Math.max(0, Math.floor((sourceHeight - cropH) / 2));

    const result = await ImageManipulator.manipulateAsync(
      sourceUri,
      [{ crop: { originX, originY, width: cropW, height: cropH } }],
      { compress: 0.92, format: ImageManipulator.SaveFormat.JPEG }
    );
    return { uri: result.uri, width: result.width, height: result.height };
  };

  // 1. Rotate by degrees (-90 or +90) on uncropped base and safely reapply numeric crop if active
  const handleRotate = async (degrees = 90) => {
    if (!activeUri || isProcessing || !baseCropUriRef.current) return;
    setIsProcessing(true);
    setProcessingLabel('กำลังหมุนรูปภาพ...');
    try {
      const rotatedBase = await ImageManipulator.manipulateAsync(
        baseCropUriRef.current,
        [{ rotate: degrees }],
        { compress: 0.92, format: ImageManipulator.SaveFormat.JPEG }
      );
      baseCropUriRef.current = rotatedBase.uri;
      baseDimensionsRef.current = { width: rotatedBase.width, height: rotatedBase.height };
      setHasEdits(true);

      const activeRatioObj = CROP_RATIOS.find((r) => r.id === selectedCropRatio);
      let nextBase = rotatedBase.uri;
      let nextW = rotatedBase.width;
      let nextH = rotatedBase.height;

      if (activeTab !== 'crop' && activeRatioObj && typeof activeRatioObj.ratio === 'number') {
        const cropped = await applyCropToSource(
          rotatedBase.uri,
          rotatedBase.width,
          rotatedBase.height,
          activeRatioObj.ratio
        );
        nextBase = cropped.uri;
        nextW = cropped.width;
        nextH = cropped.height;
      }

      baseBeforeFilterUri.current = nextBase;
      cachedFilterUris.current = {};
      cropBoxRef.current = { x: 0, y: 0, width: 0, height: 0 };
      setDimensions({ width: nextW, height: nextH });

      if (selectedFilter !== 'normal') {
        await handleApplyFilter(selectedFilter, nextBase);
      } else {
        setActiveUri(nextBase);
      }
    } catch (err) {
      console.warn('[ChatImageEditor] Rotate error:', err);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleRotate90 = () => handleRotate(90);

  // 2. Flip Horizontally (Mirror effect) on uncropped base
  const handleFlipHorizontal = async () => {
    if (!activeUri || isProcessing || !baseCropUriRef.current) return;
    setIsProcessing(true);
    setProcessingLabel('กำลังกลับด้านรูปภาพ...');
    try {
      const flippedBase = await ImageManipulator.manipulateAsync(
        baseCropUriRef.current,
        [{ flip: ImageManipulator.FlipType.Horizontal }],
        { compress: 0.92, format: ImageManipulator.SaveFormat.JPEG }
      );
      baseCropUriRef.current = flippedBase.uri;
      setHasEdits(true);

      const activeRatioObj = CROP_RATIOS.find((r) => r.id === selectedCropRatio);
      let nextBase = flippedBase.uri;
      let nextW = baseDimensionsRef.current.width;
      let nextH = baseDimensionsRef.current.height;

      if (activeTab !== 'crop' && activeRatioObj && typeof activeRatioObj.ratio === 'number') {
        const cropped = await applyCropToSource(
          flippedBase.uri,
          baseDimensionsRef.current.width,
          baseDimensionsRef.current.height,
          activeRatioObj.ratio
        );
        nextBase = cropped.uri;
        nextW = cropped.width;
        nextH = cropped.height;
      }

      baseBeforeFilterUri.current = nextBase;
      cachedFilterUris.current = {};
      setDimensions({ width: nextW, height: nextH });

      if (selectedFilter !== 'normal') {
        await handleApplyFilter(selectedFilter, nextBase);
      } else {
        setActiveUri(nextBase);
      }
    } catch (err) {
      console.warn('[ChatImageEditor] Flip error:', err);
    } finally {
      setIsProcessing(false);
    }
  };

  // Commit current crop box onto uncropped base
  const commitCurrentCropBox = async () => {
    const box = cropBoxRef.current;
    const imgRect = imageDisplayRect;
    if (!box.width || !box.height || !imgRect.width || !imgRect.height) return null;
    const baseUri = baseCropUriRef.current;
    if (!baseUri) return null;

    const baseW = baseDimensionsRef.current?.width || dimensions.width;
    const baseH = baseDimensionsRef.current?.height || dimensions.height;

    const isFullFrame =
      box.x <= 2 &&
      box.y <= 2 &&
      Math.abs(box.width - imgRect.width) <= 4 &&
      Math.abs(box.height - imgRect.height) <= 4;

    if (isFullFrame && selectedCropRatio === 'original') {
      setActiveUri(baseUri);
      setDimensions({ width: baseW, height: baseH });
      return baseUri;
    }

    const scaleX = baseW / imgRect.width;
    const scaleY = baseH / imgRect.height;

    let originX = Math.round(box.x * scaleX);
    let originY = Math.round(box.y * scaleY);
    let cropWidth = Math.round(box.width * scaleX);
    let cropHeight = Math.round(box.height * scaleY);

    originX = Math.max(0, Math.min(baseW - 10, originX));
    originY = Math.max(0, Math.min(baseH - 10, originY));
    cropWidth = Math.max(10, Math.min(baseW - originX, cropWidth));
    cropHeight = Math.max(10, Math.min(baseH - originY, cropHeight));

    setIsProcessing(true);
    setProcessingLabel('กำลังครอบตัดรูปภาพ...');
    try {
      const result = await ImageManipulator.manipulateAsync(
        baseUri,
        [{ crop: { originX, originY, width: cropWidth, height: cropHeight } }],
        { compress: 0.92, format: ImageManipulator.SaveFormat.JPEG }
      );
      baseBeforeFilterUri.current = result.uri;
      baseCropUriRef.current = result.uri;
      baseDimensionsRef.current = { width: result.width, height: result.height };
      cachedFilterUris.current = {};
      setDimensions({ width: result.width, height: result.height });
      setHasEdits(true);

      if (selectedFilter !== 'normal') {
        await handleApplyFilter(selectedFilter, result.uri);
      } else {
        setActiveUri(result.uri);
      }
      return result.uri;
    } catch (err) {
      console.warn('[ChatImageEditor] Commit crop error:', err);
      return null;
    } finally {
      setIsProcessing(false);
    }
  };

  // 3. Crop Preset or Freeform Selection
  const handleCropPreset = async (cropItem) => {
    if (!activeUri || isProcessing || !baseCropUriRef.current) return;
    const targetId = typeof cropItem === 'object' ? cropItem?.id : (CROP_RATIOS.find((r) => r.ratio === cropItem)?.id || 'custom');
    const targetRatio = typeof cropItem === 'object' ? cropItem?.ratio : cropItem;

    setSelectedCropRatio(targetId);

    if (targetId === 'free') {
      const imgW = imageDisplayRect.width;
      const imgH = imageDisplayRect.height;
      const cur = cropBoxRef.current;
      if (
        cur.width === 0 ||
        (cur.x <= 2 && cur.y <= 2 && Math.abs(cur.width - imgW) <= 4 && Math.abs(cur.height - imgH) <= 4)
      ) {
        const insetW = Math.round(imgW * 0.86);
        const insetH = Math.round(imgH * 0.86);
        const insetX = Math.round((imgW - insetW) / 2);
        const insetY = Math.round((imgH - insetH) / 2);
        const nextBox = { x: insetX, y: insetY, width: insetW, height: insetH };
        cropBoxRef.current = nextBox;
        setCropBox(nextBox);
      }
      triggerHaptic('selection');
      return;
    }

    if (targetId === 'original') {
      const full = { x: 0, y: 0, width: imageDisplayRect.width, height: imageDisplayRect.height };
      cropBoxRef.current = full;
      setCropBox(full);
      baseBeforeFilterUri.current = baseCropUriRef.current;
      cachedFilterUris.current = {};
      setDimensions(baseDimensionsRef.current);
      if (selectedFilter !== 'normal') {
        await handleApplyFilter(selectedFilter, baseCropUriRef.current);
      } else {
        setActiveUri(baseCropUriRef.current);
      }
      triggerHaptic('impact');
      return;
    }

    let ratio = targetRatio;
    if (typeof ratio === 'number') {
      if (cropOrientation === 'landscape' && ratio < 1) {
        ratio = 1 / ratio;
      } else if (cropOrientation === 'portrait' && ratio > 1) {
        ratio = 1 / ratio;
      }
      const imgW = imageDisplayRect.width;
      const imgH = imageDisplayRect.height;
      if (imgW && imgH) {
        let boxW = imgW;
        let boxH = imgH;
        if (imgW / imgH > ratio) {
          boxW = Math.round(imgH * ratio);
          boxH = imgH;
        } else {
          boxW = imgW;
          boxH = Math.round(imgW / ratio);
        }
        const boxX = Math.round((imgW - boxW) / 2);
        const boxY = Math.round((imgH - boxH) / 2);
        const nextBox = { x: boxX, y: boxY, width: boxW, height: boxH };
        cropBoxRef.current = nextBox;
        setCropBox(nextBox);
        triggerHaptic('impact');
      }
    }
  };

  // Switch aspect ratio orientation between portrait and landscape
  const handleToggleOrientation = (targetOrientation) => {
    if (targetOrientation === cropOrientation) return;
    setCropOrientation(targetOrientation);
    triggerHaptic('impact');

    const cur = cropBoxRef.current;
    if (selectedCropRatio === 'free') {
      const imgW = imageDisplayRect.width;
      const imgH = imageDisplayRect.height;
      const newW = Math.min(imgW, cur.height);
      const newH = Math.min(imgH, cur.width);
      const newX = Math.round((imgW - newW) / 2);
      const newY = Math.round((imgH - newH) / 2);
      const swapped = { x: newX, y: newY, width: newW, height: newH };
      cropBoxRef.current = swapped;
      setCropBox(swapped);
      return;
    }

    const activeRatioObj = CROP_RATIOS.find((r) => r.id === selectedCropRatio);
    if (activeRatioObj && typeof activeRatioObj.ratio === 'number') {
      let ratio = activeRatioObj.ratio;
      if (targetOrientation === 'landscape' && ratio < 1) {
        ratio = 1 / ratio;
      } else if (targetOrientation === 'portrait' && ratio > 1) {
        ratio = 1 / ratio;
      }
      const imgW = imageDisplayRect.width;
      const imgH = imageDisplayRect.height;
      if (imgW && imgH) {
        let boxW = imgW;
        let boxH = imgH;
        if (imgW / imgH > ratio) {
          boxW = Math.round(imgH * ratio);
          boxH = imgH;
        } else {
          boxW = imgW;
          boxH = Math.round(imgW / ratio);
        }
        const boxX = Math.round((imgW - boxW) / 2);
        const boxY = Math.round((imgH - boxH) / 2);
        const nextBox = { x: boxX, y: boxY, width: boxW, height: boxH };
        cropBoxRef.current = nextBox;
        setCropBox(nextBox);
      }
    }
  };

  // Immediate Apply crop button
  const handleApplyCropNow = async () => {
    triggerHaptic('impact');
    const croppedUri = await commitCurrentCropBox();
    if (croppedUri) {
      setSelectedCropRatio('original');
      setActiveTab('tools');
    }
  };

  // 4. Apply Real Photo Filter via Canvas Processor
  const handleApplyFilter = async (filterId, overrideBaseUri) => {
    if (isProcessing) return;

    if (filterId === 'normal') {
      setSelectedFilter('normal');
      const base = overrideBaseUri || baseBeforeFilterUri.current || originalUri;
      if (base) {
        setActiveUri(base);
        RNImage.getSize(
          base,
          (w, h) => setDimensions({ width: w, height: h }),
          () => {}
        );
      }
      return;
    }

    const currentBase = overrideBaseUri || baseBeforeFilterUri.current || activeUri || originalUri;
    const cacheKey = `${filterId}_${currentBase}`;

    if (cachedFilterUris.current[cacheKey]) {
      const cached = cachedFilterUris.current[cacheKey];
      setSelectedFilter(filterId);
      setActiveUri(cached);
      setHasEdits(true);
      RNImage.getSize(
        cached,
        (w, h) => setDimensions({ width: w, height: h }),
        () => {}
      );
      return;
    }

    setIsProcessing(true);
    setProcessingLabel('กำลังปรับโทนสี...');
    setSelectedFilter(filterId);

    try {
      const manipRes = await ImageManipulator.manipulateAsync(
        currentBase,
        [{ resize: { width: 1400 } }],
        { compress: 0.88, format: ImageManipulator.SaveFormat.JPEG, base64: true }
      );

      const requestId = `${filterId}_${Date.now()}`;
      const filterPromise = new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          delete pendingResolvers.current[requestId];
          reject(new Error('Filter timeout'));
        }, 4000);

        pendingResolvers.current[requestId] = {
          resolve: (uri) => {
            clearTimeout(timeout);
            resolve(uri);
          },
          reject: (err) => {
            clearTimeout(timeout);
            reject(err);
          },
        };
      });

      const payload = JSON.stringify({
        action: 'applyFilter',
        base64: `data:image/jpeg;base64,${manipRes.base64}`,
        filterType: filterId,
        requestId,
      });

      webViewRef.current?.postMessage(payload);
      const filteredUri = await filterPromise;

      cachedFilterUris.current[cacheKey] = filteredUri;
      setActiveUri(filteredUri);
      setHasEdits(true);
      RNImage.getSize(
        filteredUri,
        (w, h) => setDimensions({ width: w, height: h }),
        () => {}
      );
    } catch (err) {
      console.warn('[ChatImageEditor] Apply filter error:', err);
      setSelectedFilter('normal');
    } finally {
      setIsProcessing(false);
    }
  };

  // 5. Reset to Original
  const handleReset = () => {
    if (originalUri && hasEdits) {
      baseCropUriRef.current = originalUri;
      baseBeforeFilterUri.current = originalUri;
      cachedFilterUris.current = {};
      setActiveUri(originalUri);
      setSelectedFilter('normal');
      setSelectedCropRatio('original');
      setCropOrientation('portrait');
      setHasEdits(false);
      RNImage.getSize(
        originalUri,
        (w, h) => {
          baseDimensionsRef.current = { width: w, height: h };
          setDimensions({ width: w, height: h });
          cropBoxRef.current = { x: 0, y: 0, width: 0, height: 0 };
        },
        () => {
          baseDimensionsRef.current = { width: 1000, height: 1000 };
          setDimensions({ width: 1000, height: 1000 });
        }
      );
    }
  };

  // 6. Final Send (preserves exact contract verified by test-profile-photo-editor.mjs)
  const handleConfirmSend = async () => {
    if (!activeUri || isProcessing || confirmingRef.current) return;
    confirmingRef.current = true;
    setIsProcessing(true);
    setProcessingLabel('กำลังเตรียมรูปภาพ...');
    try {
      let finalUri = activeUri;

      if (typeof activeTab !== 'undefined' && activeTab === 'crop' && typeof commitCurrentCropBox === 'function') {
        const cropped = await commitCurrentCropBox();
        if (cropped) {
          finalUri = cropped;
        }
      }

      let finalUris = urisList.length > 0 ? [...urisList] : [finalUri];
      Object.keys(editedUrisMap.current).forEach((idx) => {
        if (editedUrisMap.current[idx]) {
          finalUris[Number(idx)] = editedUrisMap.current[idx];
        }
      });
      if (urisList.length > 0 && selectedIdx >= 0) finalUris[selectedIdx] = finalUri;

      await onSend?.(finalUris.length > 1 ? finalUris : finalUri, caption.trim());
      onClose?.();
    } catch (err) {
      console.warn('[ChatImageEditor] Confirm send error:', err);
      showAlert('ใช้รูปภาพไม่สำเร็จ', err?.message || 'กรุณาลองใหม่อีกครั้ง');
    } finally {
      confirmingRef.current = false;
      setIsProcessing(false);
    }
  };

  if (!visible) return null;

  const cropStatusLabel = selectedCropRatio === 'free'
    ? 'ครอบตัดอิสระ'
    : selectedCropRatio === 'original'
      ? 'สัดส่วนเดิม'
      : selectedCropRatio === '1:1'
        ? '1:1'
        : `${selectedCropRatio} · ${cropOrientation === 'portrait' ? 'แนวตั้ง' : 'แนวนอน'}`;

  return (
    <Modal
      animationType="fade"
      hardwareAccelerated
      onRequestClose={() => { if (!isProcessing) onClose?.(); }}
      statusBarTranslucent
      transparent={false}
      visible={visible}
    >
      <StatusBar style="light" />
      {Platform.OS === 'android' ? <RNStatusBar backgroundColor="transparent" barStyle="light-content" translucent /> : null}
      <View style={styles.root}>
        {/* Minimalist Studio Header Bar */}
        <View style={[styles.headerBar, { paddingTop: Math.max(insets.top, 16) + 6 }]}>
          <Pressable
            accessibilityLabel="ยกเลิกการแก้ไข"
            accessibilityRole="button"
            disabled={isProcessing}
            hitSlop={10}
            onPress={onClose}
            style={({ pressed }) => [styles.headerIconBtn, pressed && styles.pressed]}
          >
            <Ionicons color={STUDIO.ink} name="close" size={22} />
          </Pressable>

          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>
              {activeTab === 'crop' ? 'ครอบตัดรูปภาพ' : activeTab === 'filters' ? 'โทนสีรูปภาพ' : 'แต่งรูปภาพ'}
            </Text>
            {urisList.length > 1 ? (
              <View style={styles.counterBadge}>
                <Text style={styles.counterText}>{`${selectedIdx + 1} / ${urisList.length}`}</Text>
              </View>
            ) : null}
          </View>

          {hasEdits ? (
            <Pressable
              accessibilityLabel="คืนค่ารูปภาพเดิม"
              accessibilityRole="button"
              disabled={isProcessing}
              hitSlop={10}
              onPress={() => {
                triggerHaptic('impact');
                handleReset();
              }}
              style={({ pressed }) => [styles.resetBtn, pressed && styles.pressed]}
            >
              <Ionicons color={STUDIO.ink} name="arrow-undo-outline" size={14} />
              <Text style={styles.resetText}>คืนค่าเดิม</Text>
            </Pressable>
          ) : (
            <View style={styles.headerSpacer} />
          )}
        </View>

        {/* Main Studio Body */}
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={0}
          style={styles.keyboardBody}
        >
          {/* Full-Bleed Borderless Darkroom Photo Stage */}
          <View style={styles.canvasContainer}>
            <View
              onLayout={(e) => setStageLayout(e.nativeEvent.layout)}
              style={styles.stageFrame}
            >
              {activeUri ? (
                <View
                  pointerEvents={activeTab === 'crop' ? 'none' : 'auto'}
                  style={styles.imageWrapper}
                >
                  <Image
                    cachePolicy="memory-disk"
                    contentFit="contain"
                    contentPosition="center"
                    source={{ uri: activeTab === 'crop' && baseCropUriRef.current ? baseCropUriRef.current : activeUri }}
                    style={styles.mainImage}
                    transition={80}
                  />
                </View>
              ) : null}

              {/* Interactive Crop Frame & Scrim */}
              {activeTab === 'crop' && imageDisplayRect.width > 0 ? (
                <>
                  <View pointerEvents="none" style={[styles.scrim, { top: 0, left: 0, right: 0, height: Math.max(0, imageDisplayRect.y + (cropBox.height > 0 ? cropBox.y : 0)) }]} />
                  <View pointerEvents="none" style={[styles.scrim, { top: imageDisplayRect.y + (cropBox.height > 0 ? cropBox.y : 0) + (cropBox.height > 0 ? cropBox.height : imageDisplayRect.height), left: 0, right: 0, bottom: 0 }]} />
                  <View pointerEvents="none" style={[styles.scrim, { top: imageDisplayRect.y + (cropBox.height > 0 ? cropBox.y : 0), left: 0, width: Math.max(0, imageDisplayRect.x + (cropBox.width > 0 ? cropBox.x : 0)), height: cropBox.height > 0 ? cropBox.height : imageDisplayRect.height }]} />
                  <View pointerEvents="none" style={[styles.scrim, { top: imageDisplayRect.y + (cropBox.height > 0 ? cropBox.y : 0), left: imageDisplayRect.x + (cropBox.width > 0 ? cropBox.x : 0) + (cropBox.width > 0 ? cropBox.width : imageDisplayRect.width), right: 0, height: cropBox.height > 0 ? cropBox.height : imageDisplayRect.height }]} />

                  <View
                    pointerEvents="none"
                    style={[
                      styles.cropBoxFrame,
                      {
                        left: imageDisplayRect.x + (cropBox.width > 0 ? cropBox.x : 0),
                        top: imageDisplayRect.y + (cropBox.height > 0 ? cropBox.y : 0),
                        width: cropBox.width > 0 ? cropBox.width : imageDisplayRect.width,
                        height: cropBox.height > 0 ? cropBox.height : imageDisplayRect.height,
                      },
                    ]}
                  >
                    {/* Rule-of-Thirds Grid */}
                    <View style={[styles.gridLineH, { top: '33.33%', opacity: isDraggingCrop ? 0.55 : 0.3 }]} />
                    <View style={[styles.gridLineH, { top: '66.67%', opacity: isDraggingCrop ? 0.55 : 0.3 }]} />
                    <View style={[styles.gridLineV, { left: '33.33%', opacity: isDraggingCrop ? 0.55 : 0.3 }]} />
                    <View style={[styles.gridLineV, { left: '66.67%', opacity: isDraggingCrop ? 0.55 : 0.3 }]} />

                    {/* 4 Corner L-Brackets */}
                    <View style={[styles.cornerHandle, styles.cornerHandleTL]}>
                      <View style={styles.cornerBarH} />
                      <View style={styles.cornerBarV} />
                    </View>
                    <View style={[styles.cornerHandle, styles.cornerHandleTR]}>
                      <View style={[styles.cornerBarH, { right: 0 }]} />
                      <View style={[styles.cornerBarV, { right: 0 }]} />
                    </View>
                    <View style={[styles.cornerHandle, styles.cornerHandleBL]}>
                      <View style={[styles.cornerBarH, { bottom: 0 }]} />
                      <View style={[styles.cornerBarV, { bottom: 0 }]} />
                    </View>
                    <View style={[styles.cornerHandle, styles.cornerHandleBR]}>
                      <View style={[styles.cornerBarH, { right: 0, bottom: 0 }]} />
                      <View style={[styles.cornerBarV, { right: 0, bottom: 0 }]} />
                    </View>

                    {/* 4 Edge Handles */}
                    <View style={[styles.edgeHandleH, { top: -1.5 }]} />
                    <View style={[styles.edgeHandleH, { bottom: -1.5 }]} />
                    <View style={[styles.edgeHandleV, { left: -1.5 }]} />
                    <View style={[styles.edgeHandleV, { right: -1.5 }]} />
                  </View>

                  {/* Floating Ratio Pill (absolutely positioned so it never shifts stage layout) */}
                  <View pointerEvents="none" style={styles.cropScaleBadge}>
                    <Ionicons color={STUDIO.ink} name="crop-outline" size={12} />
                    <Text style={styles.cropScaleBadgeText}>{cropStatusLabel}</Text>
                  </View>

                  {/* Gesture Receiver */}
                  <View
                    ref={cropReceiverRef}
                    onLayout={measureCropReceiver}
                    {...panResponder.panHandlers}
                    style={styles.cropGestureReceiver}
                  />
                </>
              ) : null}

              {isProcessing ? (
                <View style={styles.processingOverlay}>
                  <View style={styles.processingCard}>
                    <ActivityIndicator color={STUDIO.ink} size="small" />
                    <Text style={styles.processingText}>{processingLabel}</Text>
                  </View>
                </View>
              ) : null}
            </View>
          </View>

          {/* Multi-Photo Thumbnail Strip */}
          {urisList.length > 1 ? (
            <View style={styles.multiThumbStrip}>
              <ScrollView
                contentContainerStyle={styles.multiThumbContent}
                horizontal
                showsHorizontalScrollIndicator={false}
              >
                {urisList.map((uri, idx) => {
                  const isCurrent = idx === selectedIdx;
                  const displayUri = editedUrisMap.current[idx] || uri;
                  return (
                    <Pressable
                      accessibilityLabel={`เลือกรูปที่ ${idx + 1}`}
                      accessibilityRole="button"
                      key={idx}
                      onPress={() => {
                        triggerHaptic('selection');
                        handleSelectImageIndex(idx);
                      }}
                      style={[
                        styles.thumbItem,
                        isCurrent && styles.thumbItemActive,
                      ]}
                    >
                      <Image
                        cachePolicy="memory-disk"
                        contentFit="cover"
                        source={{ uri: displayUri }}
                        style={styles.thumbImage}
                      />
                      <View style={[styles.thumbBadge, isCurrent && styles.thumbBadgeActive]}>
                        <Text style={[styles.thumbBadgeText, isCurrent && styles.thumbBadgeTextActive]}>
                          {idx + 1}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}

          {/* Studio Control Dock */}
          {!isKeyboardOpen ? (
            <View style={styles.controlsContainer}>
              {/* Active Sub-Tool Tray (directly under the photo for natural focus) */}
              <View style={styles.subToolsRow}>
                {activeTab === 'tools' ? (
                  <View style={styles.actionsRow}>
                    <Pressable
                      accessibilityLabel="หมุนรูปซ้าย 90 องศา"
                      accessibilityRole="button"
                      disabled={isProcessing}
                      onPress={() => {
                        triggerHaptic('impact');
                        handleRotate(-90);
                      }}
                      style={({ pressed }) => [styles.studioActionCard, pressed && styles.pressed]}
                    >
                      <Ionicons
                        color={STUDIO.ink}
                        name="refresh-outline"
                        size={19}
                        style={styles.rotateLeftIcon}
                      />
                      <Text style={styles.studioActionLabel}>หมุนซ้าย</Text>
                    </Pressable>

                    <Pressable
                      accessibilityLabel="หมุนรูปขวา 90 องศา"
                      accessibilityRole="button"
                      disabled={isProcessing}
                      onPress={() => {
                        triggerHaptic('impact');
                        handleRotate90();
                      }}
                      style={({ pressed }) => [styles.studioActionCard, pressed && styles.pressed]}
                    >
                      <Ionicons color={STUDIO.ink} name="refresh-outline" size={19} />
                      <Text style={styles.studioActionLabel}>หมุนขวา</Text>
                    </Pressable>

                    <Pressable
                      accessibilityLabel="กลับด้านรูปภาพแนวนอน"
                      accessibilityRole="button"
                      disabled={isProcessing}
                      onPress={() => {
                        triggerHaptic('impact');
                        handleFlipHorizontal();
                      }}
                      style={({ pressed }) => [styles.studioActionCard, pressed && styles.pressed]}
                    >
                      <Ionicons color={STUDIO.ink} name="swap-horizontal-outline" size={19} />
                      <Text style={styles.studioActionLabel}>กลับด้าน</Text>
                    </Pressable>
                  </View>
                ) : null}

                {activeTab === 'crop' ? (
                  <View style={styles.cropToolsContainer}>
                    {/* Quick Rotate/Flip + Orientation Switch + Apply */}
                    <View style={styles.cropSubHeaderRow}>
                      <View style={styles.cropQuickActions}>
                        <Pressable
                          accessibilityLabel="หมุนรูป 90 องศา"
                          accessibilityRole="button"
                          disabled={isProcessing}
                          hitSlop={6}
                          onPress={() => {
                            triggerHaptic('impact');
                            handleRotate90();
                          }}
                          style={({ pressed }) => [styles.cropIconBtn, pressed && styles.pressed]}
                        >
                          <Ionicons color={STUDIO.ink} name="refresh-outline" size={17} />
                        </Pressable>

                        <Pressable
                          accessibilityLabel="กลับด้านรูปภาพ"
                          accessibilityRole="button"
                          disabled={isProcessing}
                          hitSlop={6}
                          onPress={() => {
                            triggerHaptic('impact');
                            handleFlipHorizontal();
                          }}
                          style={({ pressed }) => [styles.cropIconBtn, pressed && styles.pressed]}
                        >
                          <Ionicons color={STUDIO.ink} name="swap-horizontal-outline" size={17} />
                        </Pressable>

                        <View style={styles.orientationSwitchGroup}>
                          <Pressable
                            accessibilityLabel="ครอบตัดแนวตั้ง"
                            accessibilityRole="button"
                            onPress={() => handleToggleOrientation('portrait')}
                            style={[
                              styles.orientationBtn,
                              cropOrientation === 'portrait' && styles.orientationBtnActive,
                            ]}
                          >
                            <View
                              style={[
                                styles.orientationIconV,
                                cropOrientation === 'portrait' && styles.orientationIconActive,
                              ]}
                            />
                          </Pressable>

                          <Pressable
                            accessibilityLabel="ครอบตัดแนวนอน"
                            accessibilityRole="button"
                            onPress={() => handleToggleOrientation('landscape')}
                            style={[
                              styles.orientationBtn,
                              cropOrientation === 'landscape' && styles.orientationBtnActive,
                            ]}
                          >
                            <View
                              style={[
                                styles.orientationIconH,
                                cropOrientation === 'landscape' && styles.orientationIconActive,
                              ]}
                            />
                          </Pressable>
                        </View>
                      </View>

                      <Pressable
                        accessibilityLabel="นำการครอบตัดไปใช้"
                        accessibilityRole="button"
                        disabled={isProcessing}
                        onPress={handleApplyCropNow}
                        style={({ pressed }) => [styles.applyCropPillBtn, pressed && styles.pressed]}
                      >
                        <Ionicons color={STUDIO.onLight} name="checkmark-sharp" size={14} />
                        <Text style={styles.applyCropPillText}>ใช้กรอบนี้</Text>
                      </Pressable>
                    </View>

                    {/* Clean Visual Ratio Presets */}
                    <ScrollView
                      contentContainerStyle={styles.cropPresetsContent}
                      horizontal
                      showsHorizontalScrollIndicator={false}
                    >
                      {CROP_RATIOS.map((item) => {
                        const isSelected = selectedCropRatio === item.id;
                        const swapFrame =
                          typeof item.ratio === 'number' &&
                          item.ratio !== 1 &&
                          ((cropOrientation === 'landscape' && item.iconW < item.iconH) ||
                            (cropOrientation === 'portrait' && item.iconW > item.iconH));
                        const frameW = swapFrame ? item.iconH : item.iconW;
                        const frameH = swapFrame ? item.iconW : item.iconH;

                        return (
                          <Pressable
                            accessibilityLabel={`ครอบตัดสัดส่วน ${item.name}`}
                            accessibilityRole="button"
                            disabled={isProcessing}
                            key={item.id}
                            onPress={() => {
                              triggerHaptic('selection');
                              handleCropPreset(item);
                            }}
                            style={({ pressed }) => [
                              styles.cropPresetBtn,
                              isSelected && styles.cropPresetBtnActive,
                              pressed && styles.pressed,
                            ]}
                          >
                            <View style={styles.cropPresetGlyphSlot}>
                              <View
                                style={[
                                  styles.cropPresetGlyph,
                                  {
                                    width: frameW,
                                    height: frameH,
                                    borderStyle: item.dashed ? 'dashed' : 'solid',
                                    borderColor: isSelected ? STUDIO.ink : STUDIO.inkMuted,
                                  },
                                ]}
                              />
                            </View>
                            <Text style={[styles.cropPresetLabel, isSelected && styles.cropPresetLabelActive]}>
                              {item.name}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                  </View>
                ) : null}

                {activeTab === 'filters' ? (
                  <ScrollView
                    contentContainerStyle={styles.filtersContent}
                    horizontal
                    showsHorizontalScrollIndicator={false}
                  >
                    {FILTER_PRESETS.map((filter) => {
                      const isSelected = selectedFilter === filter.id;
                      return (
                        <Pressable
                          accessibilityLabel={`ฟิลเตอร์ ${filter.name}`}
                          accessibilityRole="button"
                          disabled={isProcessing}
                          key={filter.id}
                          onPress={() => {
                            triggerHaptic('selection');
                            handleApplyFilter(filter.id);
                          }}
                          style={({ pressed }) => [styles.filterItem, pressed && styles.pressed]}
                        >
                          <View style={[styles.filterSwatchRing, isSelected && styles.filterSwatchRingActive]}>
                            <View style={[styles.filterSwatchDisc, { backgroundColor: filter.swatchA }]}>
                              <View style={[styles.filterSwatchHalf, { backgroundColor: filter.swatchB }]} />
                            </View>
                          </View>
                          <Text style={[styles.filterLabel, isSelected && styles.filterLabelActive]}>
                            {filter.name}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                ) : null}
              </View>

              {/* Monochrome Mode Switcher */}
              <View style={styles.tabBar}>
                <Pressable
                  accessibilityLabel="เลือกโหมดปรับทรง"
                  accessibilityRole="tab"
                  accessibilityState={{ selected: activeTab === 'tools' }}
                  onPress={() => {
                    triggerHaptic('selection');
                    setActiveTab('tools');
                  }}
                  style={[styles.tabBtn, activeTab === 'tools' && styles.tabBtnActive]}
                >
                  <FeatureIcon
                    color={activeTab === 'tools' ? STUDIO.onLight : STUDIO.inkMuted}
                    name="slider.horizontal.3"
                    size={14}
                  />
                  <Text style={[styles.tabText, activeTab === 'tools' && styles.tabTextActive]}>
                    ปรับทรง
                  </Text>
                </Pressable>

                <Pressable
                  accessibilityLabel="เลือกโหมดครอบตัด"
                  accessibilityRole="tab"
                  accessibilityState={{ selected: activeTab === 'crop' }}
                  onPress={() => {
                    triggerHaptic('selection');
                    setActiveTab('crop');
                    if (selectedCropRatio === 'original') {
                      setSelectedCropRatio('free');
                      const imgW = imageDisplayRect.width;
                      const imgH = imageDisplayRect.height;
                      if (imgW > 0 && imgH > 0) {
                        const insetW = Math.round(imgW * 0.86);
                        const insetH = Math.round(imgH * 0.86);
                        const insetX = Math.round((imgW - insetW) / 2);
                        const insetY = Math.round((imgH - insetH) / 2);
                        const nextBox = { x: insetX, y: insetY, width: insetW, height: insetH };
                        cropBoxRef.current = nextBox;
                        setCropBox(nextBox);
                      }
                    }
                  }}
                  style={[styles.tabBtn, activeTab === 'crop' && styles.tabBtnActive]}
                >
                  <FeatureIcon
                    color={activeTab === 'crop' ? STUDIO.onLight : STUDIO.inkMuted}
                    name="crop"
                    size={14}
                  />
                  <Text style={[styles.tabText, activeTab === 'crop' && styles.tabTextActive]}>
                    ครอบตัด
                  </Text>
                </Pressable>

                <Pressable
                  accessibilityLabel="เลือกโหมดโทนสี"
                  accessibilityRole="tab"
                  accessibilityState={{ selected: activeTab === 'filters' }}
                  onPress={() => {
                    triggerHaptic('selection');
                    setActiveTab('filters');
                  }}
                  style={[styles.tabBtn, activeTab === 'filters' && styles.tabBtnActive]}
                >
                  <FeatureIcon
                    color={activeTab === 'filters' ? STUDIO.onLight : STUDIO.inkMuted}
                    name="camera.filters"
                    size={14}
                  />
                  <Text style={[styles.tabText, activeTab === 'filters' && styles.tabTextActive]}>
                    โทนสี
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          {/* Bottom Bar: Caption Input & High-Contrast Monochrome Confirm Pill */}
          <View style={[styles.bottomBarWrapper, { paddingBottom: isKeyboardOpen ? 10 : Math.max(insets.bottom + 8, 22) }]}>
            <View style={[styles.captionInputRow, !showCaption && { justifyContent: 'flex-end' }]}>
              {showCaption ? (
                <TextInput
                  accessibilityLabel="เพิ่มคำบรรยายรูปภาพ"
                  keyboardAppearance="dark"
                  maxLength={280}
                  multiline={false}
                  onChangeText={setCaption}
                  placeholder="เพิ่มคำบรรยาย..."
                  placeholderTextColor={STUDIO.inkSubtle}
                  returnKeyType="done"
                  style={styles.captionInput}
                  value={caption}
                />
              ) : null}

              <Pressable
                accessibilityLabel={confirmLabel}
                accessibilityRole="button"
                disabled={isProcessing}
                onPress={() => {
                  triggerHaptic('impact');
                  handleConfirmSend();
                }}
                style={({ pressed }) => [
                  styles.sendBtn,
                  isProcessing && styles.sendBtnDisabled,
                  pressed && styles.pressed,
                ]}
              >
                {isProcessing ? (
                  <ActivityIndicator color={STUDIO.onLight} size="small" />
                ) : (
                  <>
                    <Ionicons
                      color={STUDIO.onLight}
                      name={showCaption ? 'arrow-up' : 'checkmark-sharp'}
                      size={17}
                    />
                    <Text style={styles.sendBtnText}>{confirmLabel}</Text>
                  </>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>

        {/* Hidden Headless WebView for Real Canvas Filter Processing */}
        <View pointerEvents="none" style={styles.hiddenWebView}>
          <WebView
            allowFileAccess
            allowUniversalAccessFromFileURLs
            domStorageEnabled
            javaScriptEnabled
            onMessage={handleWebViewMessage}
            originWhitelist={['*']}
            ref={webViewRef}
            source={{ html: FILTER_PROCESSOR_HTML }}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    backgroundColor: STUDIO.bg,
    flex: 1,
  },
  keyboardBody: {
    flex: 1,
  },
  headerBar: {
    alignItems: 'center',
    backgroundColor: STUDIO.bg,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingBottom: 10,
    paddingHorizontal: 14,
    zIndex: 20,
  },
  headerIconBtn: {
    alignItems: 'center',
    backgroundColor: STUDIO.surfaceRaised,
    borderColor: STUDIO.border,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  headerCenter: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  headerTitle: {
    color: STUDIO.ink,
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  headerSpacer: {
    width: 40,
  },
  counterBadge: {
    backgroundColor: STUDIO.surfaceRaised,
    borderColor: STUDIO.border,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  counterText: {
    color: STUDIO.inkMuted,
    fontSize: 11,
    fontWeight: '700',
    includeFontPadding: false,
  },
  resetBtn: {
    alignItems: 'center',
    backgroundColor: STUDIO.surfaceRaised,
    borderColor: STUDIO.borderStrong,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 5,
    minHeight: 34,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  resetText: {
    color: STUDIO.ink,
    fontSize: 12,
    fontWeight: '600',
    includeFontPadding: false,
  },
  canvasContainer: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    position: 'relative',
    width: '100%',
  },
  stageFrame: {
    alignItems: 'center',
    backgroundColor: STUDIO.bg,
    height: '100%',
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'relative',
    width: '100%',
  },
  imageWrapper: {
    alignItems: 'center',
    height: '100%',
    justifyContent: 'center',
    width: '100%',
  },
  mainImage: {
    height: '100%',
    width: '100%',
  },
  gridLineH: {
    backgroundColor: 'rgba(255, 255, 255, 0.45)',
    height: StyleSheet.hairlineWidth,
    left: 0,
    position: 'absolute',
    right: 0,
  },
  gridLineV: {
    backgroundColor: 'rgba(255, 255, 255, 0.45)',
    bottom: 0,
    position: 'absolute',
    top: 0,
    width: StyleSheet.hairlineWidth,
  },
  cropScaleBadge: {
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: 'rgba(12, 15, 20, 0.86)',
    borderColor: STUDIO.borderStrong,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    position: 'absolute',
    top: 10,
    zIndex: 25,
  },
  cropScaleBadgeText: {
    color: STUDIO.ink,
    fontSize: 12,
    fontWeight: '600',
    includeFontPadding: false,
    letterSpacing: 0.1,
  },
  cropGestureReceiver: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.001)',
    elevation: 999,
    zIndex: 999,
  },
  scrim: {
    backgroundColor: STUDIO.scrim,
    position: 'absolute',
    zIndex: 12,
  },
  cropBoxFrame: {
    borderColor: 'rgba(255, 255, 255, 0.92)',
    borderWidth: 1,
    position: 'absolute',
    zIndex: 15,
  },
  cornerHandle: {
    height: 22,
    position: 'absolute',
    width: 22,
    zIndex: 25,
  },
  cornerHandleTL: { left: -1.5, top: -1.5 },
  cornerHandleTR: { right: -1.5, top: -1.5 },
  cornerHandleBL: { bottom: -1.5, left: -1.5 },
  cornerHandleBR: { bottom: -1.5, right: -1.5 },
  cornerBarH: {
    backgroundColor: STUDIO.ink,
    borderRadius: 1,
    height: 3,
    position: 'absolute',
    width: 20,
  },
  cornerBarV: {
    backgroundColor: STUDIO.ink,
    borderRadius: 1,
    height: 20,
    position: 'absolute',
    width: 3,
  },
  edgeHandleH: {
    alignSelf: 'center',
    backgroundColor: STUDIO.ink,
    borderRadius: 1.5,
    height: 3,
    position: 'absolute',
    width: 26,
  },
  edgeHandleV: {
    backgroundColor: STUDIO.ink,
    borderRadius: 1.5,
    height: 26,
    marginTop: -13,
    position: 'absolute',
    top: '50%',
    width: 3,
  },
  processingOverlay: {
    alignItems: 'center',
    backgroundColor: 'rgba(8, 10, 13, 0.45)',
    justifyContent: 'center',
    ...StyleSheet.absoluteFill,
    zIndex: 30,
  },
  processingCard: {
    alignItems: 'center',
    backgroundColor: 'rgba(17, 20, 26, 0.94)',
    borderColor: STUDIO.borderStrong,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 18,
    paddingVertical: 11,
  },
  processingText: {
    color: STUDIO.ink,
    fontSize: 13,
    fontWeight: '600',
    includeFontPadding: false,
  },
  multiThumbStrip: {
    borderTopColor: STUDIO.border,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingVertical: 8,
  },
  multiThumbContent: {
    gap: 8,
    paddingHorizontal: 16,
  },
  thumbItem: {
    borderColor: 'transparent',
    borderRadius: 10,
    borderWidth: 2,
    height: 48,
    overflow: 'hidden',
    position: 'relative',
    width: 48,
  },
  thumbItemActive: {
    borderColor: STUDIO.ink,
  },
  thumbImage: {
    height: '100%',
    width: '100%',
  },
  thumbBadge: {
    alignItems: 'center',
    backgroundColor: 'rgba(8, 10, 13, 0.72)',
    borderRadius: 7,
    bottom: 2,
    height: 15,
    justifyContent: 'center',
    position: 'absolute',
    right: 2,
    width: 15,
  },
  thumbBadgeActive: {
    backgroundColor: STUDIO.ink,
  },
  thumbBadgeText: {
    color: STUDIO.ink,
    fontSize: 9,
    fontWeight: '700',
    includeFontPadding: false,
  },
  thumbBadgeTextActive: {
    color: STUDIO.onLight,
  },
  controlsContainer: {
    backgroundColor: STUDIO.surface,
    borderTopColor: STUDIO.border,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingBottom: 8,
    paddingTop: 10,
  },
  subToolsRow: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
    minHeight: 62,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    width: '100%',
  },
  studioActionCard: {
    alignItems: 'center',
    backgroundColor: STUDIO.surfaceRaised,
    borderColor: STUDIO.border,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    flex: 1,
    gap: 5,
    justifyContent: 'center',
    minHeight: 58,
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  studioActionLabel: {
    color: STUDIO.ink,
    fontSize: 12,
    fontWeight: '600',
    includeFontPadding: false,
  },
  rotateLeftIcon: {
    transform: [{ scaleX: -1 }],
  },
  cropToolsContainer: {
    gap: 10,
    width: '100%',
  },
  cropSubHeaderRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    width: '100%',
  },
  cropQuickActions: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  cropIconBtn: {
    alignItems: 'center',
    backgroundColor: STUDIO.surfaceRaised,
    borderColor: STUDIO.border,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  orientationSwitchGroup: {
    alignItems: 'center',
    backgroundColor: STUDIO.surfaceRaised,
    borderColor: STUDIO.border,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 2,
    padding: 3,
  },
  orientationBtn: {
    alignItems: 'center',
    borderRadius: 9,
    height: 30,
    justifyContent: 'center',
    width: 34,
  },
  orientationBtnActive: {
    backgroundColor: STUDIO.ink,
  },
  orientationIconV: {
    borderColor: STUDIO.inkMuted,
    borderRadius: 2,
    borderWidth: 1.5,
    height: 15,
    width: 10,
  },
  orientationIconH: {
    borderColor: STUDIO.inkMuted,
    borderRadius: 2,
    borderWidth: 1.5,
    height: 10,
    width: 15,
  },
  orientationIconActive: {
    borderColor: STUDIO.onLight,
  },
  applyCropPillBtn: {
    alignItems: 'center',
    backgroundColor: STUDIO.ink,
    borderRadius: 999,
    flexDirection: 'row',
    gap: 5,
    height: 36,
    paddingHorizontal: 14,
  },
  applyCropPillText: {
    color: STUDIO.onLight,
    fontSize: 12.5,
    fontWeight: '700',
    includeFontPadding: false,
  },
  cropPresetsContent: {
    gap: 8,
    paddingHorizontal: 16,
  },
  cropPresetBtn: {
    alignItems: 'center',
    backgroundColor: STUDIO.surfaceRaised,
    borderColor: STUDIO.border,
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 52,
    minWidth: 56,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  cropPresetBtnActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderColor: STUDIO.ink,
  },
  cropPresetGlyphSlot: {
    alignItems: 'center',
    height: 18,
    justifyContent: 'center',
    marginBottom: 4,
  },
  cropPresetGlyph: {
    borderRadius: 2.5,
    borderWidth: 1.5,
  },
  cropPresetLabel: {
    color: STUDIO.inkMuted,
    fontSize: 11,
    fontWeight: '600',
    includeFontPadding: false,
  },
  cropPresetLabelActive: {
    color: STUDIO.ink,
    fontWeight: '700',
  },
  filtersContent: {
    gap: 14,
    paddingHorizontal: 18,
  },
  filterItem: {
    alignItems: 'center',
    gap: 6,
    minWidth: 52,
  },
  filterSwatchRing: {
    alignItems: 'center',
    borderColor: 'transparent',
    borderRadius: 22,
    borderWidth: 2,
    height: 44,
    justifyContent: 'center',
    padding: 2,
    width: 44,
  },
  filterSwatchRingActive: {
    borderColor: STUDIO.ink,
  },
  filterSwatchDisc: {
    borderColor: 'rgba(255, 255, 255, 0.16)',
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    height: '100%',
    overflow: 'hidden',
    width: '100%',
  },
  filterSwatchHalf: {
    bottom: 0,
    position: 'absolute',
    right: 0,
    top: 0,
    width: '50%',
  },
  filterLabel: {
    color: STUDIO.inkMuted,
    fontSize: 11,
    fontWeight: '600',
    includeFontPadding: false,
  },
  filterLabelActive: {
    color: STUDIO.ink,
    fontWeight: '700',
  },
  tabBar: {
    backgroundColor: STUDIO.surfaceRaised,
    borderColor: STUDIO.border,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 4,
    marginHorizontal: 16,
    padding: 4,
  },
  tabBtn: {
    alignItems: 'center',
    borderRadius: 999,
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    minHeight: 38,
    paddingVertical: 8,
  },
  tabBtnActive: {
    backgroundColor: STUDIO.ink,
  },
  tabText: {
    color: STUDIO.inkMuted,
    fontSize: 12.5,
    fontWeight: '600',
    includeFontPadding: false,
  },
  tabTextActive: {
    color: STUDIO.onLight,
    fontWeight: '700',
  },
  bottomBarWrapper: {
    backgroundColor: STUDIO.bg,
    borderTopColor: STUDIO.border,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  captionInputRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
  },
  captionInput: {
    backgroundColor: STUDIO.surfaceRaised,
    borderColor: STUDIO.border,
    borderRadius: 23,
    borderWidth: StyleSheet.hairlineWidth,
    color: STUDIO.ink,
    flex: 1,
    fontSize: 14,
    height: 46,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  sendBtn: {
    alignItems: 'center',
    backgroundColor: STUDIO.ink,
    borderRadius: 23,
    flexDirection: 'row',
    gap: 6,
    height: 46,
    justifyContent: 'center',
    minWidth: 96,
    paddingHorizontal: 20,
  },
  sendBtnDisabled: {
    opacity: 0.6,
  },
  sendBtnText: {
    color: STUDIO.onLight,
    fontSize: 14.5,
    fontWeight: '700',
    includeFontPadding: false,
  },
  pressed: {
    opacity: 0.8,
    transform: [{ scale: 0.97 }],
  },
  hiddenWebView: {
    height: 1,
    opacity: 0,
    overflow: 'hidden',
    position: 'absolute',
    width: 1,
  },
});
