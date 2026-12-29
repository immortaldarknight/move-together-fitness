import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { File } from 'expo-file-system';
import { transcribe } from './chatService';

type Phase = 'idle' | 'starting' | 'recording' | 'transcribing';

function discard(uri: string | null) {
  if (!uri) return;
  try { new File(uri).delete(); } catch { /* Already removed from cache. */ }
}

export function useDictation(onText: (text: string) => void, onError: (error: string) => void) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [phase, setPhase] = useState<Phase>('idle');
  const state = useRef<Phase>('idle');
  const alive = useRef(true);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  function change(next: Phase) {
    state.current = next;
    if (alive.current) setPhase(next);
  }
  const restore = () => setAudioModeAsync({ allowsRecording: false, playsInSilentMode: false }).catch(() => {});

  async function finish(cancel = false) {
    if (state.current !== 'recording') return;
    clearTimeout(timer.current);
    change('transcribing');
    let uri: string | null = null;
    try {
      await recorder.stop();
      uri = recorder.uri;
      await restore();
      if (cancel || !alive.current) return;
      if (!uri) throw new Error('No audio recorded. Try again.');
      const bytes = await new File(uri).arrayBuffer();
      if (!alive.current) return;
      const text = await transcribe(bytes);
      if (alive.current) onText(text);
    } catch (error) {
      await restore();
      if (alive.current && !cancel) onError(error instanceof Error ? error.message : 'Try dictating again.');
    } finally {
      discard(uri);
      change('idle');
    }
  }

  async function start() {
    if (state.current !== 'idle') return;
    change('starting');
    onError('');
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) throw new Error('Allow microphone access in Settings to dictate a question.');
      if (!alive.current) return;
      // iOS requires playsInSilentMode whenever recording is enabled.
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      if (!alive.current || AppState.currentState === 'background') {
        await recorder.stop();
        discard(recorder.uri);
        await restore();
        change('idle');
        return;
      }
      recorder.record({ forDuration: 29 });
      change('recording');
      timer.current = setTimeout(() => void finish(), 27000);
    } catch (error) {
      await restore();
      change('idle');
      if (alive.current) onError(error instanceof Error ? error.message : 'Cannot start recording.');
    }
  }

  useEffect(() => {
    alive.current = true;
    const listener = AppState.addEventListener('change', value => {
      if (value !== 'active') void finish(true);
    });
    return () => {
      alive.current = false;
      listener.remove();
      void finish(true);
    };
  }, [recorder]);

  return { phase, busy: phase !== 'idle', recording: phase === 'recording', start, finish };
}
