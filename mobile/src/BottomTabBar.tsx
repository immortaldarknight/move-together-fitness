import React from 'react';
import { useLanguage } from './Language';
import { Platform, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useFriends } from './FriendsProvider';
import { BlurTargetView, BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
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

const android = Platform.OS === 'android';

export default function TabScreen({ children, style, ...tabs }: BottomTabBarProps & {
  children: React.ReactNode;
  style: StyleProp<ViewStyle>;
}) {
  const target = React.useRef<React.ComponentRef<typeof View>>(null);
  return (
    <SafeAreaView style={style} edges={['top', 'left', 'right']}>
      {android ? <BlurTargetView ref={target} style={styles.content}>{children}</BlurTargetView> : children}
      <BottomTabBar {...tabs} target={target} />
    </SafeAreaView>
  );
}

function BottomTabBar({ activeTab, onTabPress, target }: BottomTabBarProps & {
  target: React.RefObject<React.ComponentRef<typeof View> | null>;
}) {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const { links } = useFriends();
  const count = links.filter(item => item.incoming && item.status === 'pending').length;
  const bottomPadding = Math.max(insets.bottom, 10);

  return (
    <BlurView
      intensity={48}
      tint="dark"
      blurMethod={android ? 'dimezisBlurView' : 'none'}
      blurTarget={android ? target : undefined}
      blurReductionFactor={3}
      style={[styles.bar, { paddingBottom: bottomPadding, height: 58 + bottomPadding }]}
    >
      {android && <View pointerEvents="none" style={styles.tint} />}
      {tabs.map((tab) => {
        const selected = activeTab === tab.key;
        return (
          <MotionPressable
            key={tab.key}
            motion="icon"
            haptic={!selected ? 'selection' : undefined}
            style={styles.item}
            onPress={() => onTabPress(tab.key)}
            accessibilityRole="tab"
            accessibilityLabel={tab.key === 'Friends' && count ? t("Friends, {count} pending requests", { count }) : t(tab.key)}
            accessibilityState={{ selected }}
            hitSlop={4}
          >
            <Ionicons
              name={selected ? tab.active : tab.inactive}
              size={26}
              style={android ? styles.androidIcon : undefined}
              color={selected ? '#B9E3C4' : '#D1DCD4'}
            />
            {tab.key === 'Friends' && count > 0 && <View style={styles.badge}>
              <Text maxFontSizeMultiplier={1.2} style={styles.count}>{count > 99 ? '99+' : count}</Text>
            </View>}
          </MotionPressable>
        );
      })}
      <View pointerEvents="none" style={styles.topHighlight} />
    </BlurView>
  );
}

const styles = StyleSheet.create({
  content: { flex: 1 },
  // Native blur draws above its background. Put the contrast layer above
  // the blur and below the controls so bright cards never wash out icons.
  tint: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(10, 36, 29, 0.66)' },
  badge: { position: 'absolute', left: '55%', top: 6, backgroundColor: '#BA3142', borderRadius: 12, minWidth: 19, minHeight: 19, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
  count: { color: 'white', fontWeight: '700', fontSize: 11 },
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: android ? 'transparent' : 'rgba(24, 39, 34, 0.62)',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(245, 250, 246, 0.26)',
    shadowColor: '#14251C',
    shadowOpacity: 0.16,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: -3 },
    elevation: 12,
  },
  androidIcon: { includeFontPadding: false, textAlignVertical: 'center' },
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
