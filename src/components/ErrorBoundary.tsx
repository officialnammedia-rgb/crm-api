import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { colors, radius, spacing } from '../theme/tokens';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    if (__DEV__) {
      console.error('ErrorBoundary caught:', error);
    }
  }

  handleRecover = () => {
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <View style={styles.root}>
        <View style={styles.card}>
          <View style={styles.iconWrap}>
            <Feather name="alert-triangle" size={24} color="#F59E0B" />
          </View>
          <Text style={styles.title}>Something went wrong</Text>
          <Text style={styles.sub} numberOfLines={3}>
            {this.state.message}
          </Text>
          <TouchableOpacity
            onPress={this.handleRecover}
            activeOpacity={0.82}
            style={styles.btn}
          >
            <Feather name="refresh-cw" size={14} color="#08080A" />
            <Text style={styles.btnText}>Reload App</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  card: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#121216',
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.12)',
    padding: spacing.xxl,
    alignItems: 'center',
    gap: 12,
  },
  iconWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(245,158,11,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 19,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.3,
  },
  sub: {
    fontSize: 13,
    color: 'rgba(235,235,245,0.6)',
    textAlign: 'center',
    lineHeight: 19,
  },
  btn: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    width: '100%',
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
  },
  btnText: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#08080A',
  },
});
