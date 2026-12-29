import { useLanguage } from './Language';
import React, { useEffect, useMemo } from 'react';
import { Animated, Easing, StyleSheet, Text, View, useAnimatedValue } from 'react-native';
import Svg, { Circle, Ellipse, Path } from 'react-native-svg';
import type { ActivityType } from './activityHistory';
import { darkStyles, useAppTheme } from './AppTheme';

type Exercise = Exclude<ActivityType, 'meditating'>;
type Gait = 'walking' | 'jogging' | 'running';
type Point = [number, number];
type Limb = [Point, Point, Point];
const cycleMs = { walking: 1160, jogging: 810, running: 665, cycling: 910, strength: 3600, yoga: 8000 };
const tau = Math.PI * 2;
const add = ([x, y]: Point, dx: number, dy: number): Point => [x + dx, y + dy];
const reach = (p: Point, angle: number, length: number) =>
  add(p, Math.sin(angle) * length, Math.cos(angle) * length);

// Solve the knee from the planted ankle or moving pedal. Both legs share the same hips.
function leg(hip: Point, foot: Point): Limb {
  const dx = foot[0] - hip[0], dy = foot[1] - hip[1];
  const distance = Math.hypot(dx, dy);
  const bend = Math.sqrt(Math.max(0, 32 ** 2 - (distance / 2) ** 2)) / distance;
  return [hip, add(hip, dx / 2 + dy * bend, dy / 2 - dx * bend), foot];
}

// Horizontal offset, ankle height on the stage, and toe drop. Contact lasts
// half a stride when walking, but only about a quarter when running.
const strides: Record<Gait, [number, number, number][]> = {
  walking: [
    [20, 149, -2], [10, 149, 1], [0, 149, 1], [-10, 149, 1],
    [-20, 145, 5], [-23, 139, 8], [-5, 141, 5], [15, 144, 0],
  ],
  jogging: [
    [20, 149, -1], [6, 149, 1], [-8, 149, 1], [-24, 143, 7],
    [-32, 127, 9], [-18, 122, 7], [1, 132, 5], [20, 141, 0],
  ],
  running: [
    [21, 149, 0], [3, 149, 1], [-16, 147, 3], [-36, 130, 9],
    [-35, 113, 10], [-17, 111, 8], [3, 122, 5], [24, 135, -1],
  ],
};

function stride(type: Gait, phase: number) {
  const keys = strides[type];
  const frame = phase * keys.length;
  const i = Math.floor(frame);
  const u = frame - i;
  // A periodic cubic keeps the swing smooth through heel strike and toe-off.
  return keys[i].map((b, axis) => {
    const at = (offset: number) => keys[(i + offset + keys.length) % keys.length][axis];
    const a = at(-1), c = at(1), d = at(2);
    return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
  });
}

function pose(type: Exercise, t: number) {
  const wave = t * tau;
  const lift = (1 - Math.cos(wave)) / 2;
  if (type === 'strength' || type === 'yoga') {
    const yoga = type === 'yoga';
    const hip: Point = [126, 89];
    const shoulder = add(hip, 0, -37 - 2 * lift);
    function side(sign: number) {
      const root = add(shoulder, sign * 9, 0);
      const elbow = reach(root, sign * (yoga ? 0.24 + lift * 2.6 : 1.4 + lift * 1.5), 21);
      const hand = reach(elbow, sign * (yoga ? 0.12 + lift * 3.56 : 3.15 + lift * 0.1), 20);
      const arm: Limb = [root, elbow, hand];
      const legPose: Limb = [add(hip, sign * 5, 0), add(hip, sign * 11, 30), add(hip, sign * 16, 60)];
      return { arm, leg: legPose, toe: add(legPose[2], sign * 9, 1) };
    }
    return { hip, shoulder, head: add(shoulder, 0, -17), near: side(1), far: side(-1) };
  }

  const bike = type === 'cycling';
  const pace = type === 'running' ? 2 : type === 'jogging' ? 1 : 0;
  const hip: Point = bike ? [111, 82] : [121, 89 - pace + (1 + pace * 1.5) * Math.cos(2 * wave - pace * 0.55)];
  const shoulder = bike ? add(hip, 32, -22 + Math.sin(wave * 2)) : add(hip, 3 + 4 * pace, -38);
  const gait = type === 'cycling' ? null : type;
  function side(offset: number) {
    const phase = (t + offset) % 1;
    const a = phase * tau;
    const [x, y, drop] = gait ? stride(gait, phase) : [6 + 13 * Math.cos(a), 121 + 13 * Math.sin(a), 1];
    const foot: Point = [121 + x, Math.min(y, 150 - drop)];
    const elbow = bike ? add(shoulder, 12, 22) : reach(shoulder, -(0.48 + pace * 0.2) * Math.cos(a) - 0.24 * pace, 22);
    const hand = bike ? [171, 85] as Point : reach(elbow, 0.53 + pace * 0.47 - 0.65 * Math.cos(a - 0.22), 21);
    const arm: Limb = [shoulder, elbow, hand];
    const toe = add(foot, Math.sqrt(12 ** 2 - drop ** 2), drop);
    return { arm, leg: leg(hip, foot), toe };
  }
  return { hip, shoulder, head: add(shoulder, bike ? 11 : 3 + pace, -16), near: side(0), far: side(0.5) };
}

// Sample the joints once. Native transforms interpolate between poses without a JS render per frame.
const phases = Array.from({ length: 41 }, (_, i) => i / 40);
function athlete(type: Exercise, phase: Animated.Value, dark: boolean) {
  const frames = phases.map(t => pose(type, t));
  type Joint = (frame: typeof frames[number]) => Point;
  const tween = (outputRange: number[]) => phase.interpolate({ inputRange: phases, outputRange });
  const position = (point: Joint) => [
    { translateX: tween(frames.map(frame => point(frame)[0])) },
    { translateY: tween(frames.map(frame => point(frame)[1])) },
  ];
  function stroke(start: Joint, end: Joint, width: number, color: string) {
    const center: Joint = frame => [(start(frame)[0] + end(frame)[0]) / 2, (start(frame)[1] + end(frame)[1]) / 2];
    const angles: number[] = [];
    const lengths = frames.map(frame => {
      const [x, y] = start(frame), [u, v] = end(frame);
      let angle = Math.atan2(v - y, u - x);
      const previous = angles[angles.length - 1] ?? angle;
      // The wrist can cross the -pi/pi seam during a lift.
      angle += tau * Math.round((previous - angle) / tau);
      angles.push(angle);
      return Math.hypot(v - y, u - x);
    });
    const length = lengths[0] + width * 0.85;
    const rotate = phase.interpolate({ inputRange: phases, outputRange: angles.map(a => a.toFixed(5) + 'rad') });
    return <Animated.View style={{
      position: 'absolute', left: -length / 2, top: -width / 2, height: width, width: length,
      backgroundColor: color, borderRadius: width / 2,
      transform: [...position(center), { rotate }, { scaleX: tween(lengths.map(l => (l + width * 0.85) / length)) }],
    }} />;
  }
  const ink = dark ? '#B7E2D4' : '#193E3D';
  const skin = dark ? '#F8BC90' : '#B96542';
  const jersey = dark ? '#46CE9E' : '#159572';
  const frontal = type === 'strength' || type === 'yoga';
  const bike = type === 'cycling';
  function limbs(side: 'near' | 'far') {
    const shadow = side === 'far' && !frontal;
    const trouser = shadow ? (dark ? '#65968E' : '#517876') : ink;
    const armColor = shadow ? (dark ? '#B7826F' : '#985033') : skin;
    const hand: Joint = p => p[side].arm[2];
    return {
      legs: <>
        {stroke(p => p[side].leg[0], p => p[side].leg[1], 13, trouser)}
        {stroke(p => p[side].leg[1], p => p[side].leg[2], 9, trouser)}
        {stroke(p => p[side].leg[2], p => p[side].toe, 7, shadow ? '#BC7050' : '#F28B50')}
      </>,
      arms: <>
        {stroke(p => p[side].arm[0], p => p[side].arm[1], 10, shadow ? '#16785F' : jersey)}
        {stroke(p => p[side].arm[1], hand, 7, armColor)}
        {type === 'strength' && <Animated.View style={[styles.weight, { backgroundColor: ink, transform: position(hand) }]}>
          {[-1, 1].map(sign => <View key={sign} style={[styles.plate, { left: 8 + sign * 8, backgroundColor: ink }]} />)}
        </Animated.View>}
      </>,
    };
  }
  const near = limbs('near'), far = limbs('far');
  return <>
    {far.legs}
    {far.arms}
    {bike && <Bike color={ink} phase={phase} />}
    {stroke(p => p.hip, p => p.shoulder, frontal ? 26 : 21, jersey)}
    {near.legs}
    {stroke(p => p.shoulder, p => p.head, 9, skin)}
    <Animated.View style={[styles.head, { backgroundColor: skin, transform: position(p => p.head) }]}>
      <View style={[styles.hair, bike && styles.helmet]} />
    </Animated.View>
    {near.arms}
  </>;
}

function Bike({ color, phase }: { color: string; phase: Animated.Value }) {
  const rotate = phase.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  return <>
    {[77, 177].map(x => (
      <Animated.View key={x} style={[styles.wheel, { left: x - 28, borderColor: color, transform: [{ rotate }] }]}>
        {[0, 60, 120].map(angle => <View key={angle} style={[styles.spoke, { backgroundColor: color, transform: [{ rotate: angle + 'deg' }] }]} />)}
      </Animated.View>
    ))}
    <Svg width={252} height={172} style={StyleSheet.absoluteFill}>
      <Path d="M77 125 L114 90 L127 121 Z M114 90 L159 89 L127 121 M177 125 L157 85 H171 M104 90 H118"
        stroke="#F28B50" strokeWidth={4} strokeLinejoin="round" strokeLinecap="round" fill="none" />
      <Circle cx={127} cy={121} r={6} fill={color} />
    </Svg>
    <Animated.View style={[styles.crank, { backgroundColor: color, transform: [{ rotate }] }]} />
  </>;
}

const MovingFigure = React.memo(function MovingFigure({ type, paused }: { type: Exercise; paused: boolean }) {
  const { isDark, reduceMotion } = useAppTheme();
  const phase = useAnimatedValue(0);
  const figure = useMemo(() => athlete(type, phase, isDark), [type, phase, isDark]);

  useEffect(() => {
    if (reduceMotion) {
      phase.setValue(0.12);
      return;
    }
    if (paused) return;
    let active = true;
    const timing = (fraction: number) => Animated.timing(phase, {
      toValue: 1, duration: cycleMs[type] * fraction, easing: Easing.linear,
      isInteraction: false, useNativeDriver: true,
    });
    // Resume the interrupted stride before returning to the repeating cycle.
    phase.stopAnimation(value => {
      if (!active) return;
      const repeat = () => {
        phase.setValue(0);
        Animated.loop(timing(1)).start();
      };
      if (value <= 0 || value >= 1) repeat();
      else timing(1 - value).start(({ finished }) => { if (active && finished) repeat(); });
    });
    return () => { active = false; phase.stopAnimation(); };
  }, [type, phase, reduceMotion, paused]);

  return (
    <View style={styles.stage} pointerEvents="none" accessibilityElementsHidden>
      <Svg width={252} height={172} style={StyleSheet.absoluteFill}>
        <Circle cx={126} cy={87} r={76} fill={isDark ? '#213D34' : '#E0EEE6'} />
        <Circle cx={175} cy={44} r={14} fill={isDark ? '#9C8353' : '#F7CC8A'} />
        <Path d="M12 151 Q67 60 150 130 Q202 84 240 151Z" fill={isDark ? '#294C40' : '#CFE4D8'} />
        <Path d="M12 151 Q55 119 123 143 Q192 102 240 151Z" fill={isDark ? '#365F51' : '#B3D7C6'} />
        <Ellipse cx={126} cy={154} rx={type === 'cycling' ? 86 : 55} ry={4} fill={isDark ? '#0A1813' : '#ADC7B9'} />
      </Svg>
      {figure}
    </View>
  );
});

function Breath({ paused, seconds }: { paused: boolean; seconds: number }) {
  const { t } = useLanguage();
  const { isDark, reduceMotion } = useAppTheme();
  const expansion = useAnimatedValue(0);
  const inhale = seconds % 8 < 4;
  const beat = seconds % 4;
  useEffect(() => {
    if (paused || reduceMotion) return;
    // Advance one timer beat at a time so paused time never advances the cue.
    const next = (inhale ? beat + 1 : 3 - beat) / 4;
    const animation = Animated.timing(expansion, {
      toValue: next, duration: 1000, easing: Easing.linear,
      useNativeDriver: true, isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [expansion, inhale, beat, paused, reduceMotion]);
  const bloom = useMemo(() => {
    const eased = expansion.interpolate({
      inputRange: phases, outputRange: phases.map(t => (1 - Math.cos(Math.PI * t)) / 2),
    });
    const scale = eased.interpolate({ inputRange: [0, 1], outputRange: [0.62, 1] });
    const rotate = eased.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '30deg'] });
    return { transform: [{ scale }, { rotate }] };
  }, [expansion]);
  return (
    <View style={styles.stage}>
      <Animated.View style={[styles.bloom, !reduceMotion && bloom]}>
        {Array.from({ length: 8 }, (_, index) => (
          <View key={index} style={[styles.petal, {
            backgroundColor: isDark ? '#6BE1B238' : '#339B762E',
            transform: [{ rotate: index * 45 + 'deg' }, { translateY: -35 }],
          }]} />
        ))}
      </Animated.View>
      <Text style={[styles.cue, isDark && darkStyles.textDark]}>{paused ? t("Paused") : inhale ? t("Inhale") : t("Exhale")}</Text>
    </View>
  );
}

export default function WorkoutMotion({ type, paused, seconds }: {
  type: ActivityType; paused: boolean; seconds: number;
}) {
  const { t } = useLanguage();
  const { isDark } = useAppTheme();
  if (type === 'meditating') return <Breath paused={paused} seconds={seconds} />;
  return (
    <View style={styles.scene}>
      <MovingFigure type={type} paused={paused} />
      <Text style={[styles.hint, isDark && darkStyles.secondaryDark]}>
        {paused ? t("Paused") : type === 'yoga' || type === 'strength' ? t("Move at your own pace") : t("Keep moving at your own pace")}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  scene: { alignItems: 'center', marginVertical: 10 },
  stage: { width: 252, height: 172, alignItems: 'center', justifyContent: 'center' },
  hint: { fontSize: 14, color: '#55695C', marginBottom: 6 },
  head: { position: 'absolute', left: -10, top: -11, width: 20, height: 22, borderRadius: 10 },
  hair: { width: 21, height: 10, borderTopLeftRadius: 12, borderTopRightRadius: 12, backgroundColor: '#243439' },
  helmet: { width: 25, height: 12, backgroundColor: '#F28B50' },
  weight: { position: 'absolute', left: -10, top: -2, width: 20, height: 4, borderRadius: 2 },
  plate: { position: 'absolute', top: -5, width: 5, height: 14, borderRadius: 2 },
  wheel: { position: 'absolute', top: 97, width: 56, height: 56, borderWidth: 4, borderRadius: 28 },
  spoke: { position: 'absolute', left: 0, top: 23, width: 48, height: 2, opacity: 0.34 },
  crank: { position: 'absolute', top: 119, left: 114, height: 4, width: 26, borderRadius: 2 },
  bloom: { position: 'absolute', alignItems: 'center', justifyContent: 'center', width: 170, height: 170 },
  petal: { position: 'absolute', width: 90, height: 98, borderRadius: 45 },
  cue: { fontWeight: '600', fontSize: 20, color: '#133E32' },
});
