import React, { createContext, useContext, useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { darkStyles, useAppTheme } from './AppTheme';
import { useLanguage } from './Language';
import { MotionPressable } from './MotionPressable';
import { supabase } from './supabase';

type Values = { weight_kg: number; height_cm: number };
type Store = { values: Values | null; save: (v: Values) => Promise<boolean> };
const Measurements = createContext<Store | null>(null);
export const useMeasurements = () => useContext(Measurements)!;

export function MeasurementsProvider({ id, children }: { id: string; children: React.ReactNode }) {
  const [values, setValues] = useState<Values | null>(null);
  useEffect(() => {
    let live = true;
    void supabase?.from('body_measurements').select('weight_kg,height_cm')
      .eq('user_id', id).maybeSingle().then(({ data }) => {
        if (live && data) setValues(current => current ?? data);
      });
    return () => { live = false; };
  }, [id]);

  async function save(next: Values) {
    if (!supabase) return false;
    const { error } = await supabase.from('body_measurements').upsert({ user_id: id, ...next });
    if (!error) setValues(next);
    return !error;
  }
  return <Measurements.Provider value={{ values, save }}>{children}</Measurements.Provider>;
}

export function useMeasurementForm() {
  const { values, save } = useMeasurements();
  const { t } = useLanguage();
  const [kg, setKg] = useState<string>();
  const [cm, setCm] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const weight = kg ?? values?.weight_kg.toString() ?? '';
  const height = cm ?? values?.height_cm.toString() ?? '';
  const dirty = kg !== undefined || cm !== undefined;
  const parse = (s: string) => /^\d{1,3}([.,]\d{1,2})?$/.test(s.trim()) ? Number(s.replace(',', '.')) : 0;
  async function submit() {
    if (busy) return false;
    const weight_kg = parse(weight), height_cm = parse(height);
    if (weight_kg < 1 || weight_kg > 999 || height_cm < 1 || height_cm > 300) {
      setMessage(t("Enter weight in kg (1–999) and height in cm (1–300)."));
      return false;
    }
    setBusy(true);
    try {
      if (!await save({ weight_kg, height_cm })) throw new Error();
      setKg(undefined);
      setCm(undefined);
      setMessage(t("Measurements saved"));
      return true;
    } catch {
      setMessage(t("Could not save your measurements. Try again."));
      return false;
    } finally { setBusy(false); }
  }
  function field(label: string, value: string, change: (v: string) => void) {
    return { label, value, onChangeText: (v: string) => { change(v); setMessage(''); } };
  }
  return { busy, dirty, message, submit, fields: [
    field(t("Weight (kg)"), weight, setKg), field(t("Height (cm)"), height, setCm),
  ] };
}

export function MeasurementFields({ form, setup = false, disabled = false }: {
  form: ReturnType<typeof useMeasurementForm>; setup?: boolean; disabled?: boolean;
}) {
  const { isDark } = useAppTheme();
  const { t } = useLanguage();
  return <View style={s.section}>
    <Text style={[s.hint, isDark && darkStyles.secondaryDark]}>{t("Private to your account. Update these in Settings anytime.")}</Text>
    <View style={s.row}>{form.fields.map(({ label, ...input }) =>
      <View style={s.field} key={label}>
        <Text style={[s.label, isDark && darkStyles.textDark]}>{label}</Text>
        <TextInput {...input} accessibilityLabel={label} editable={!disabled && !form.busy}
          keyboardType="decimal-pad" maxLength={7} selectTextOnFocus
          style={[s.input, isDark && darkStyles.insetDark, isDark && darkStyles.textDark]} />
      </View>)}</View>
    {!!form.message && <Text accessibilityLiveRegion="polite" style={[s.hint, isDark && darkStyles.textDark]}>{form.message}</Text>}
    {!setup && form.dirty && <MotionPressable style={s.button} accessibilityRole="button" disabled={form.busy} onPress={form.submit}>
      <Text style={s.action}>{form.busy ? t("Saving...") : t("Save measurements")}</Text>
    </MotionPressable>}
  </View>;
}

export function MeasurementSettings() {
  const form = useMeasurementForm();
  return <MeasurementFields form={form} />;
}

const s = StyleSheet.create({
  section: { marginTop: 18, gap: 9 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  field: { flexGrow: 1, flexBasis: 115, gap: 6 },
  label: { color: '#30483B', fontSize: 14, fontWeight: '600' },
  hint: { color: '#506457', fontSize: 13, lineHeight: 19 },
  input: { minHeight: 48, paddingHorizontal: 12, borderRadius: 12, backgroundColor: '#EFF5F1', color: '#1B392D', fontSize: 17 },
  button: { minHeight: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#315D46' },
  action: { color: '#FFF', fontSize: 15, fontWeight: '600' },
});
