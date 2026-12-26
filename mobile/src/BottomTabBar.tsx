import React from 'react';
import { StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MotionPressable } from './MotionPressable';

export type BottomTab = 'Home' | 'Friends' | 'Activity' | 'Profile';

const tabs: { key: BottomTab; inactive: keyof typeof Ionicons.glyphMap; active: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'Home', inactive: 'home-outline', active: 'home' },
  { key: 'Friends', inactive: 'people-outline', active: 'people' },
  { key: 'Activity', inactive: 'walk-outline', active: 'walk' },
  { key: 'Profile', inactive: 'person-circle-outline', active: 'person-circle' },
];

type BottomTabBarProps = {
  activeTab: BottomTab;
  onTabPress: (tab: BottomTab) => void;
};

export default function BottomTabBar({ activeTab, onTabPress }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const bottomPadding = Math.max(insets.bottom, 10);

  return (
    <BlurView intensity={48} tint="dark" style={[styles.bar, { paddingBottom: bottomPadding, height: 58 + bottomPadding }]}>
      {tabs.map((tab) => {
        const selected = activeTab === tab.key;
        return (
          <MotionPressable
            key={tab.key}
            motion="icon"
            haptic={!selected && tab.key !== 'Friends' ? 'selection' : undefined}
            style={styles.item}
            onPress={() => onTabPress(tab.key)}
            accessibilityRole="tab"
            accessibilityLabel={tab.key}
            accessibilityState={{ selected }}
            hitSlop={4}
          >
            <Ionicons
              name={selected ? tab.active : tab.inactive}
              size={26}
              color={selected ? '#B9E3C4' : '#D1DCD4'}
            />
          </MotionPressable>
        );
      })}
      <View pointerEvents="none" style={styles.topHighlight} />
    </BlurView>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: 'rgba(24, 39, 34, 0.62)',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(245, 250, 246, 0.26)',
    shadowColor: '#14251C',
    shadowOpacity: 0.16,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: -3 },
    elevation: 12,
  },
  item: {
    flex: 1,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topHighlight: {
    position: 'absolute',
    top: 1,
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255,255,255,0.28)',
  },
});
