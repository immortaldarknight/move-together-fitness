import React, { useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLanguage } from './Language';
import { MotionPressable } from './MotionPressable';
import StatPointsGauge from './StatPointsGauge';
import { demoProfiles } from './sampleActivity';

export function DemoProfiles({ welcome = false }: { welcome?: boolean }) {
  const { t, locale } = useLanguage();
  const [visible, setVisible] = useState(false);
  const [profile, select] = useState(demoProfiles[0]);
  const today = profile.days[6];
  const close = () => setVisible(false);
  const title = t("View demo profiles");
  return <>
    <MotionPressable accessibilityRole="button" style={[s.open, welcome && s.welcome]} onPress={() => setVisible(true)}>
      <Text style={s.action}>{title}</Text>
    </MotionPressable>
    {visible && <Modal visible onRequestClose={close} presentationStyle="fullScreen">
      <SafeAreaView style={s.safe}>
        <View style={s.header}>
          <Text style={s.title}>{t("Demo profiles")}</Text>
          <MotionPressable accessibilityRole="button" style={s.close} onPress={close}><Text style={s.action}>{t("Close")}</Text></MotionPressable>
        </View>
        <ScrollView contentContainerStyle={s.content}>
          <Text style={s.muted}>{t("Simulated data · Tap a profile to compare seven days of activity.")}</Text>
          <View style={s.tabs}>{demoProfiles.map(item => {
            const active = item === profile;
            return <MotionPressable key={item.name} accessibilityRole="button" accessibilityState={{selected:active}}
              onPress={() => select(item)} style={[s.tab, active && s.selected]}>
              <Text style={[s.name, active && s.ink]}>{item.name}</Text>
              <Text style={[s.small, active && s.ink]}>{item.points}</Text>
            </MotionPressable>;
          })}</View>
          <View style={s.panel}>
            <Text style={s.title}>{profile.name} · {t(profile.activity)}</Text>
            <StatPointsGauge value={profile.points} light />
            <Text style={s.caption}>{t("Today")} · +{today.earned} {t("Stat Points")}</Text>
            {[[t("Steps"), today.steps.toLocaleString(locale)], [t("Distance"), today.distanceKm.toLocaleString(locale) + ' ' + t("km")],
              [t("Active calories"), today.activeCalories + ' ' + t("kcal")]].map(([key,value]) =>
              <View key={key} style={s.row}><Text style={s.muted}>{key}</Text><Text style={s.name}>{value}</Text></View>)}
          </View>
          <Text style={s.name}>{t("Daily Stat Points")}</Text>
          <View style={s.chart}>{profile.days.map(({earned}, i) => {
            const date = new Date();
            date.setDate(date.getDate() + i - 6);
            return <View key={i} style={s.column}>
              <Text style={s.small}>{earned}</Text>
              <View style={[s.bar,{height:earned * 0.39}]} />
              <Text style={s.small}>{date.toLocaleDateString(locale,{weekday:'short'})}</Text>
            </View>;
          })}</View>
        </ScrollView>
      </SafeAreaView>
    </Modal>}
  </>;
}
const s = StyleSheet.create({
  safe: {flex:1, backgroundColor:'#102F28'},
  header: {paddingHorizontal:20, flexDirection:'row', alignItems:'center', justifyContent:'space-between', gap:12},
  content: {padding:20, gap:16, width:'100%', maxWidth:600, alignSelf:'center'},
  open: {minHeight:48, paddingHorizontal:14, borderRadius:14, backgroundColor:'#244D40', justifyContent:'center', alignItems:'center'},
  welcome: {marginTop:14, alignSelf:'flex-start'},
  action: {color:'#D0F790', fontSize:15, fontWeight:'700'},
  close: {minHeight:48, minWidth:48, justifyContent:'center'},
  title: {color:'white', fontSize:23, fontWeight:'700', flexShrink:1},
  muted: {color:'#D2E2DA', fontSize:15, lineHeight:21, flexShrink:1},
  tabs: {flexDirection:'row', gap:6, flexWrap:'wrap'},
  tab: {flexGrow:1, flexBasis:46, alignItems:'center', borderRadius:14, backgroundColor:'#254A40', paddingVertical:11, gap:4},
  selected: {backgroundColor:'#CCF779'},
  name: {color:'white', fontSize:17, fontWeight:'700'},
  small: {color:'#D6EADA', fontSize:13},
  ink: {color:'#102F28'},
  panel: {backgroundColor:'#193C35', padding:18, borderRadius:18},
  caption: {color:'#CCF779', textAlign:'center', marginVertical:12, fontWeight:'600'},
  row: {flexDirection:'row', alignItems:'center', justifyContent:'space-between', gap:8, paddingVertical:8, borderTopWidth:1, borderTopColor:'#335A4E'},
  chart: {flexDirection:'row', alignItems:'flex-end'},
  column: {flex:1, alignItems:'center', gap:5},
  bar: {width:'54%', backgroundColor:'#A2DBB1', borderRadius:6},
});
