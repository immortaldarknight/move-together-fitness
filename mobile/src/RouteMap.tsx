import { useLanguage } from './Language';
import React, { useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';
import Svg, { Circle, Polyline as Trace } from 'react-native-svg';
import type { RoutePoint } from './activityHistory';
import { darkStyles, metricShadows, useAppTheme } from './AppTheme';

type RouteProps = { route: RoutePoint[][] };

function bounds(route: RoutePoint[][]) {
  let north = -90, south = 90, west = 180, east = -180;
  for (const segment of route) {
    for (const { latitude, longitude } of segment) {
      north = Math.max(north, latitude);
      south = Math.min(south, latitude);
      east = Math.max(east, longitude);
      west = Math.min(west, longitude);
    }
  }
  return {
    latitude: (north + south) / 2,
    longitude: (east + west) / 2,
    latitudeDelta: north - south,
    longitudeDelta: east - west,
  };
}

// History rows only need a small outline, so scrolling doesn't load a map per workout.
export const RouteThumbnail = React.memo(function RouteThumbnail({ route }: RouteProps) {
  const { isDark } = useAppTheme();
  const box = bounds(route);
  const xScale = Math.cos(box.latitude * Math.PI / 180);
  const scale = 34 / Math.max(box.latitudeDelta, box.longitudeDelta * xScale, 0.00001);
  return (
    <View style={[styles.thumbnail, isDark && darkStyles.insetDark]} pointerEvents="none">
      <Svg width={48} height={48} viewBox="0 0 48 48">
        {route.map((segment, index) => (
          <Trace key={index} fill="none" stroke={isDark ? '#A4F2C5' : '#087451'}
            strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round"
            points={segment.map(point => {
              const x = 24 + (point.longitude - box.longitude) * xScale * scale;
              const y = 24 - (point.latitude - box.latitude) * scale;
              return `${x.toFixed(1)},${y.toFixed(1)}`;
            }).join(' ')}
          />
        ))}
      </Svg>
    </View>
  );
});

export function RouteMap({ route }: RouteProps) {
  const { t } = useLanguage();
  const { isDark } = useAppTheme();
  const map = useRef<MapView>(null);
  const box = bounds(route);
  const start = route[0][0];
  const last = route[route.length - 1];
  const finish = last[last.length - 1];

  // Draw the GPS trace offline on Android. A native Google map requires a separate Maps key.
  if (Platform.OS === 'android') {
    const longitudeFactor = Math.cos(box.latitude * Math.PI / 180);
    const scale = Math.min(280 / Math.max(box.longitudeDelta * longitudeFactor, 0.00001),
      196 / Math.max(box.latitudeDelta, 0.00001));
    const x = (p: RoutePoint) => 160 + (p.longitude - box.longitude) * longitudeFactor * scale;
    const y = (p: RoutePoint) => 120 - (p.latitude - box.latitude) * scale;
    return <View style={[styles.card, isDark ? metricShadows.dark : metricShadows.light]}>
      <View style={[styles.frame, isDark && darkStyles.surfaceDark]} accessible accessibilityLabel={t('Recorded workout route')}>
        <Svg width="100%" height="100%" viewBox="0 0 320 240">
          {route.map((segment, i) => <Trace key={i} fill="none" stroke={isDark ? '#53E6A2' : '#007B54'}
            strokeWidth={5} strokeLinecap="round" strokeLinejoin="round"
            points={segment.map(p => x(p) + ',' + y(p)).join(' ')} />)}
          <Circle cx={x(start)} cy={y(start)} r={9} stroke="#fff" strokeWidth={3} fill="#008357" />
          <Circle cx={x(finish)} cy={y(finish)} r={7} stroke="#fff" strokeWidth={3} fill="#D84234" />
        </Svg>
      </View>
    </View>;
  }

  return (
    <View style={[styles.card, isDark ? metricShadows.dark : metricShadows.light]}>
      <View style={[styles.frame, isDark && darkStyles.surfaceDark]}>
        <MapView
          ref={map}
          style={StyleSheet.absoluteFill}
          accessibilityLabel={t("Recorded workout route")}
          userInterfaceStyle={isDark ? 'dark' : 'light'}
          initialRegion={{
            latitude: box.latitude, longitude: box.longitude,
            latitudeDelta: Math.max(0.001, box.latitudeDelta * 1.5),
            longitudeDelta: Math.max(0.001, box.longitudeDelta * 1.5),
          }}
          onMapReady={() => map.current?.fitToCoordinates(route.flat(), {
            edgePadding: { top: 36, right: 32, bottom: 40, left: 32 },
            animated: false,
          })}
          rotateEnabled={false}
          pitchEnabled={false}
          toolbarEnabled={false}
          showsPointsOfInterests={false}
          showsUserLocation={false}
        >
          {route.map((segment, index) => (
            <Polyline key={index} coordinates={segment} strokeWidth={5}
              strokeColor={isDark ? '#53E6A2' : '#007B54'} lineCap="round" lineJoin="round" />
          ))}
          <Marker coordinate={start} title={t("Start")} anchor={{ x: 0.5, y: 0.5 }}>
            <View style={[styles.marker, styles.start]} />
          </Marker>
          <Marker coordinate={finish} title={t("Finish")} anchor={{ x: 0.5, y: 0.5 }}>
            <View style={[styles.marker, styles.finish]} />
          </Marker>
        </MapView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  thumbnail: { width: 48, height: 48, borderRadius: 13, backgroundColor: '#E3F3E7' },
  card: { marginBottom: 18, borderRadius: 16 },
  frame: { height: 240, borderRadius: 16, overflow: 'hidden', backgroundColor: '#DFEBE3' },
  marker: { width: 17, height: 17, borderRadius: 9, borderWidth: 3, borderColor: '#FFFFFF' },
  start: { backgroundColor: '#008357' },
  finish: { backgroundColor: '#D84234' },
});
