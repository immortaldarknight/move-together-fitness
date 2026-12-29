import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

// The cards sit on a plain canvas. One static highlight per surface keeps
// scrolling cheap and leaves the live blur for the overlapping tab bar.
export const AndroidGlass = React.memo(function AndroidGlass({ dark }: { dark: boolean }) {
  if (Platform.OS !== 'android') return null;
  return (
    <View pointerEvents="none" style={[styles.surface, dark && styles.dark]}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="sheen" x1="0%" y1="0%" x2="85%" y2="100%">
            <Stop offset="0%" stopColor="#FFFFFF" stopOpacity={dark ? 0.14 : 0.96} />
            <Stop offset="44%" stopColor="#EBFFF4" stopOpacity={dark ? 0.035 : 0.42} />
            <Stop offset="100%" stopColor={dark ? '#08261B' : '#B6D9CA'} stopOpacity={0.32} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" rx={15} fill="url(#sheen)" />
      </Svg>
    </View>
  );
});

const styles = StyleSheet.create({
  surface: { ...StyleSheet.absoluteFill, borderRadius: 15, overflow: 'hidden', backgroundColor: 'rgba(242,250,246,0.86)' },
  dark: { backgroundColor: 'rgba(44,68,57,0.9)' },
});
