import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { MediRecallLogo } from '../components/ui';
import { useThemePalette } from '../hooks/useThemePalette';

export default function SplashIndexScreen() {
  const theme = useThemePalette();
  return (
    <View style={[styles.container, { backgroundColor: theme.primary }]}>
      <MediRecallLogo size={82} primary="#065F46" />
      <Text style={styles.title}>MediRecall</Text>
      <Text style={styles.tagline}>Scan. Verify. Act.</Text>
      <ActivityIndicator color="#FFFFFF" style={{ marginTop: 24 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 10 },
  title: { fontSize: 32, fontWeight: '800', color: '#FFFFFF', letterSpacing: -0.5 },
  tagline: { fontSize: 15, fontWeight: '600', color: '#D1FAE5' },
});
