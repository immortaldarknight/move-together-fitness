import { useLanguage } from './Language';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';

const radius = 92;
const arcLength = Math.PI * radius;
const arc = 'M 18 104 A 92 92 0 0 1 202 104';

export default function StatPointsGauge({ value, light = false }: { value: number | null; light?: boolean }) {
  const { t } = useLanguage();
  const safeValue = value !== null && Number.isFinite(value) ? Math.max(0, Math.min(1000, value)) : null;
  const progress = safeValue === null ? 0 : safeValue / 1000;
  const gradientId = light ? 'homeStatGradient' : 'profileStatGradient';

  return (
    <View style={styles.wrap}>
      <Svg width="100%" height={116} viewBox="0 0 220 116" accessibilityLabel={`${t("Stat Points")} ${safeValue === null ? t("not available") : t("{n} out of 1000", { n: Math.round(safeValue) })}`}>
        <Defs>
          <LinearGradient id={gradientId} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0%" stopColor="#E76157" />
            <Stop offset="52%" stopColor="#E8B84F" />
            <Stop offset="100%" stopColor="#69B57A" />
          </LinearGradient>
        </Defs>
        <Path d={arc} fill="none" stroke={light ? '#456157' : '#E2E8E2'} strokeWidth={14} strokeLinecap="round" />
        {progress > 0 && <Path
          d={arc}
          fill="none"
          stroke={`url(#${gradientId})`}
          strokeWidth={14}
          strokeLinecap="round"
          strokeDasharray={`${arcLength * progress} ${arcLength}`}
        />}
      </Svg>
      <View style={styles.value}>
        <Text style={[styles.number, light && styles.numberLight]}>{safeValue === null ? '—' : Math.round(safeValue)}<Text style={[styles.total, light && styles.totalLight]}>/1000</Text></Text>
        <Text style={[styles.label, light && styles.labelLight]}>{t("STAT POINTS")}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', maxWidth: 270, alignSelf: 'center', alignItems: 'center', marginTop: 12 },
  value: { alignItems: 'center', marginTop: 1 },
  number: { color: '#24342D', fontSize: 26, fontWeight: '800' },
  numberLight: { color: '#FFFFFF' },
  total: { color: '#65746B', fontSize: 14, fontWeight: '600' },
  totalLight: { color: '#BBD0C2' },
  label: { color: '#586C5F', fontSize: 11, letterSpacing: 0.9, fontWeight: '700', marginTop: 2 },
  labelLight: { color: '#D4E2D9' },
});
