import React, { useMemo, useRef } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';

export interface NormalizedCropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface InteractiveCropOverlayProps {
  boxWidth: number;
  boxHeight: number;
  crop: NormalizedCropRect;
  onChange: (next: NormalizedCropRect) => void;
  accentColor: string;
}

const MIN_SIZE = 0.16;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function InteractiveCropOverlay({
  boxWidth,
  boxHeight,
  crop,
  onChange,
  accentColor,
}: InteractiveCropOverlayProps) {
  const startCropRef = useRef<NormalizedCropRect>(crop);
  const latestCropRef = useRef<NormalizedCropRect>(crop);
  latestCropRef.current = crop;

  const createCornerResponder = (corner: 'tl' | 'tr' | 'bl' | 'br' | 'move') =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        startCropRef.current = { ...latestCropRef.current };
      },
      onPanResponderMove: (_evt, gesture) => {
        if (boxWidth <= 0 || boxHeight <= 0) return;
        const dx = gesture.dx / boxWidth;
        const dy = gesture.dy / boxHeight;
        const base = startCropRef.current;

        if (corner === 'move') {
          const nx = clamp(base.x + dx, 0, 1 - base.width);
          const ny = clamp(base.y + dy, 0, 1 - base.height);
          onChange({ x: nx, y: ny, width: base.width, height: base.height });
          return;
        }

        let left = base.x;
        let top = base.y;
        let right = base.x + base.width;
        let bottom = base.y + base.height;

        if (corner === 'tl' || corner === 'bl') {
          left = clamp(base.x + dx, 0, right - MIN_SIZE);
        }
        if (corner === 'tr' || corner === 'br') {
          right = clamp(base.x + base.width + dx, left + MIN_SIZE, 1);
        }
        if (corner === 'tl' || corner === 'tr') {
          top = clamp(base.y + dy, 0, bottom - MIN_SIZE);
        }
        if (corner === 'bl' || corner === 'br') {
          bottom = clamp(base.y + base.height + dy, top + MIN_SIZE, 1);
        }

        onChange({
          x: left,
          y: top,
          width: right - left,
          height: bottom - top,
        });
      },
    });

  const responders = useMemo(
    () => ({
      move: createCornerResponder('move'),
      tl: createCornerResponder('tl'),
      tr: createCornerResponder('tr'),
      bl: createCornerResponder('bl'),
      br: createCornerResponder('br'),
    }),
    // Rebind when stage dimensions change
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [boxWidth, boxHeight]
  );

  const pxLeft = crop.x * boxWidth;
  const pxTop = crop.y * boxHeight;
  const pxW = crop.width * boxWidth;
  const pxH = crop.height * boxHeight;

  return (
    <View style={[StyleSheet.absoluteFill, { width: boxWidth, height: boxHeight }]} pointerEvents="box-none">
      {/* Semi-transparent darkened exterior masks */}
      <View style={[styles.mask, { top: 0, left: 0, right: 0, height: pxTop }]} pointerEvents="none" />
      <View
        style={[styles.mask, { top: pxTop + pxH, left: 0, right: 0, bottom: 0 }]}
        pointerEvents="none"
      />
      <View
        style={[styles.mask, { top: pxTop, left: 0, width: pxLeft, height: pxH }]}
        pointerEvents="none"
      />
      <View
        style={[styles.mask, { top: pxTop, left: pxLeft + pxW, right: 0, height: pxH }]}
        pointerEvents="none"
      />

      {/* Draggable active crop window */}
      <View
        {...responders.move.panHandlers}
        style={[
          styles.cropRect,
          {
            left: pxLeft,
            top: pxTop,
            width: pxW,
            height: pxH,
            borderColor: accentColor,
          },
        ]}
      >
        <View style={[styles.handle, styles.handleTL, { borderColor: accentColor }]} {...responders.tl.panHandlers} />
        <View style={[styles.handle, styles.handleTR, { borderColor: accentColor }]} {...responders.tr.panHandlers} />
        <View style={[styles.handle, styles.handleBL, { borderColor: accentColor }]} {...responders.bl.panHandlers} />
        <View style={[styles.handle, styles.handleBR, { borderColor: accentColor }]} {...responders.br.panHandlers} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  mask: {
    position: 'absolute',
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  cropRect: {
    position: 'absolute',
    borderWidth: 2,
    borderRadius: 4,
    backgroundColor: 'transparent',
  },
  handle: {
    position: 'absolute',
    width: 28,
    height: 28,
    borderWidth: 4,
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: 4,
  },
  handleTL: { top: -10, left: -10, borderRightWidth: 0, borderBottomWidth: 0 },
  handleTR: { top: -10, right: -10, borderLeftWidth: 0, borderBottomWidth: 0 },
  handleBL: { bottom: -10, left: -10, borderRightWidth: 0, borderTopWidth: 0 },
  handleBR: { bottom: -10, right: -10, borderLeftWidth: 0, borderTopWidth: 0 },
});
