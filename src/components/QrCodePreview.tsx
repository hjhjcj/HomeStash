import QRCode from 'qrcode';
import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

interface QrCodePreviewProps {
  value: string;
  size?: number;
  darkColor?: string;
  lightColor?: string;
}

/**
 * Pure vector SVG QR code component with zero native module dependencies.
 */
export function QrCodePreview({
  value,
  size = 120,
  darkColor = '#111827',
  lightColor = '#FFFFFF',
}: QrCodePreviewProps) {
  const { pathData, totalModules } = useMemo(() => {
    const qr = QRCode.create(value || 'homestash://empty', {
      errorCorrectionLevel: 'M',
    });
    const modules = qr.modules;
    const count = modules.size;
    const quietZone = 2;
    const parts: string[] = [];

    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (modules.get(r, c)) {
          parts.push(`M${c + quietZone},${r + quietZone}h1v1h-1z`);
        }
      }
    }

    return {
      pathData: parts.join(''),
      totalModules: count + quietZone * 2,
    };
  }, [value]);

  return (
    <View style={[styles.wrapper, { width: size, height: size, backgroundColor: lightColor }]}>
      <Svg width={size} height={size} viewBox={`0 0 ${totalModules} ${totalModules}`}>
        <Rect x={0} y={0} width={totalModules} height={totalModules} fill={lightColor} />
        <Path d={pathData} fill={darkColor} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    borderRadius: 8,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
