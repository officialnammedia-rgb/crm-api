import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';
import QRCode from 'qrcode';
import { colors, radius } from '../theme/tokens';

interface QrCodeSvgProps {
  value: string;
  size?: number;
  color?: string;
  bgColor?: string;
  padding?: number;
  frameRadius?: number;
  borderColor?: string;
}

export const QrCodeSvg: React.FC<QrCodeSvgProps> = ({
  value,
  size = 188,
  color = '#111315',
  bgColor = '#FFFFFF',
  padding = 14,
  frameRadius = radius.lg,
  borderColor = colors.border,
}) => {
  const { modules, moduleCount } = useMemo(() => {
    const qr = QRCode.create(value || 'payment', {
      errorCorrectionLevel: 'M',
    });
    const count = qr.modules.size;
    const data = qr.modules.data;
    const coords: { x: number; y: number }[] = [];
    for (let y = 0; y < count; y += 1) {
      for (let x = 0; x < count; x += 1) {
        if (data[y * count + x]) {
          coords.push({ x, y });
        }
      }
    }
    return { modules: coords, moduleCount: count };
  }, [value]);

  const cellSize = size / moduleCount;

  return (
    <View
      style={[
        styles.frame,
        {
          backgroundColor: bgColor,
          padding,
          borderRadius: frameRadius,
          borderColor,
        },
      ]}
    >
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <Rect x={0} y={0} width={size} height={size} fill={bgColor} />
        {modules.map((m) => (
          <Rect
            key={`${m.x}-${m.y}`}
            x={m.x * cellSize}
            y={m.y * cellSize}
            width={cellSize + 0.15}
            height={cellSize + 0.15}
            fill={color}
          />
        ))}
      </Svg>
    </View>
  );
};

const styles = StyleSheet.create({
  frame: {
    padding: 14,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
});
