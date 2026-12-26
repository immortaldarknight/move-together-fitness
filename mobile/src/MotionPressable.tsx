import React, { useEffect, useMemo } from 'react';
import { Animated, Pressable, useAnimatedValue, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useAppTheme } from './AppTheme';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

const pressedScale = { card: 0.982, button: 0.96, tile: 0.945, icon: 0.88 };

type MotionPressableProps = Omit<PressableProps, 'style'> & {
  style?: StyleProp<ViewStyle>;
  motion?: keyof typeof pressedScale;
  haptic?: 'selection' | 'light';
};

export function MotionPressable({
  style, motion = 'button', haptic, onPress, onPressIn, onPressOut, disabled, ...props
}: MotionPressableProps) {
  const { reduceMotion } = useAppTheme();
  const pressure = useAnimatedValue(0);
  const feedback = useMemo(() => ({
    opacity: pressure.interpolate({
      inputRange: [0, 1], outputRange: [1, reduceMotion ? 0.68 : 0.86], extrapolate: 'clamp',
    }),
    transform: reduceMotion ? undefined : [{
      scale: pressure.interpolate({ inputRange: [0, 1], outputRange: [1, pressedScale[motion]] }),
    }],
  }), [motion, pressure, reduceMotion]);

  useEffect(() => {
    if (disabled) pressure.setValue(0);
  }, [disabled, pressure]);

  const setPressed = (down: boolean) => {
    const toValue = down ? 1 : 0;
    if (reduceMotion) {
      pressure.setValue(toValue);
      return;
    }
    // Retarget the same value so a second tap can interrupt the return spring.
    const frequency = down ? 46 : 21;
    Animated.spring(pressure, {
      toValue,
      stiffness: frequency ** 2,
      damping: 2 * frequency,
      mass: 1,
      overshootClamping: true,
      useNativeDriver: true,
      isInteraction: false,
    }).start();
  };

  return (
    <AnimatedPressable
      pressRetentionOffset={10}
      {...props}
      disabled={disabled}
      onPressIn={(event) => {
        if (!disabled) setPressed(true);
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        setPressed(false);
        onPressOut?.(event);
      }}
      onPress={onPress && (event => {
        if (disabled) return;
        // Scrolling away cancels the press before any haptic is sent.
        if (haptic === 'selection') void Haptics.selectionAsync().catch(() => {});
        if (haptic === 'light') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        onPress(event);
      })}
      style={[style, !disabled && feedback]}
    />
  );
}
