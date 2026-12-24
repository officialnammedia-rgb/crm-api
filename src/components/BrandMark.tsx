import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { getInitials } from '../utils/format';

interface BrandMarkProps {
  businessName: string;
  logoUri?: string;
  brandColor?: string;
  size?: number;
  rounded?: number;
}

/**
 * Renders the ISP's uploaded white-label logo image when available,
 * or falls back cleanly to a crisp monogram using the business initials.
 */
export const BrandMark: React.FC<BrandMarkProps> = ({
  businessName,
  logoUri,
  brandColor = '#1F2421',
  size = 36,
  rounded = 6,
}) => {
  if (logoUri) {
    return (
      <View
        style={[
          styles.logoFrame,
          { width: size, height: size, borderRadius: rounded },
        ]}
      >
        <Image
          source={{ uri: logoUri }}
          style={{ width: size, height: size, borderRadius: rounded }}
          resizeMode="cover"
        />
      </View>
    );
  }

  return (
    <View
      style={[
        styles.monogram,
        {
          width: size,
          height: size,
          borderRadius: rounded,
          backgroundColor: brandColor,
        },
      ]}
    >
      <Text
        style={[
          styles.monogramText,
          { fontSize: Math.max(10, Math.round(size * 0.36)) },
        ]}
        numberOfLines={1}
      >
        {getInitials(businessName)}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  logoFrame: {
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E2E4E8',
    backgroundColor: '#FFFFFF',
  },
  monogram: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  monogramText: {
    color: '#FFFFFF',
    fontWeight: '700',
    letterSpacing: 0.4,
  },
});
