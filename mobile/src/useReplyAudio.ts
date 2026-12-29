import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import { speakReply } from './chatService';
import type { Language } from './Language';

type Playback = {
  index: number;
  controller: AbortController;
  player?: ReturnType<typeof createAudioPlayer>;
  listener?: { remove: () => void };
  timer?: ReturnType<typeof setTimeout>;
  audioMode?: boolean;
};

function discard(file: File) {
  try { file.delete(); } catch { /* The OS may already have cleared the cache. */ }
}

export function isAudioStopRequest(text: string) {
  const command = text.trim().toLowerCase().replace(/[.!?।]+$/, '').replace(/\s+/g, ' ');
  return /^(?:(?:can|could) you )?(?:please )?stop(?: playing| reading| talking| speaking)?(?: (?:the |this )?(?:audio|reply|response|playback))?(?: please)?$/.test(command)
    || /^(?:ऑडियो |आवाज़ )?(?:रोको|रोकें|रोक दो|बंद करो|बंद करें)$/.test(command)
    || /^(?:ఆడియో |ఆడియోని |ఆడియోను )?(?:ఆపు|ఆపండి)$/.test(command);
}

export function useReplyAudio(language: Language) {
  const [current, setCurrent] = useState<{ index: number; loading: boolean } | null>(null);
  const [error, setError] = useState<{ index: number; message: string } | null>(null);
  const active = useRef<Playback | null>(null);
  const cache = useRef(new Map<string, File>());

  const stop = useCallback(() => {
    const session = active.current;
    if (!session) return;
    active.current = null;
    // On iOS remove() unregisters the player but can leave its AVPlayer playing.
    session.player?.pause();
    session.controller.abort();
    clearTimeout(session.timer);
    session.listener?.remove();
    session.player?.remove();
    if (session.audioMode) {
      void setAudioModeAsync({ allowsRecording: false, playsInSilentMode: false }).catch(() => {});
    }
    setCurrent(null);
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') stop();
    });
    return () => {
      subscription.remove();
      stop();
      cache.current.forEach(discard);
      cache.current.clear();
    };
  }, [language, stop]);

  async function toggle(index: number, text: string) {
    const same = active.current?.index === index;
    stop();
    setError(null);
    if (same) return;

    const session: Playback = { index, controller: new AbortController() };
    active.current = session;
    setCurrent({ index, loading: true });
    const key = language + ':' + text;
    function fail(message = 'Could not play audio. Try again.') {
      if (active.current !== session) return;
      stop();
      const file = cache.current.get(key);
      if (file) discard(file);
      cache.current.delete(key);
      setError({ index, message });
    }

    try {
      session.timer = setTimeout(() => fail(), 55000);
      let file = cache.current.get(key);
      if (!file?.exists) {
        const audio = await speakReply(text, language, session.controller.signal);
        if (active.current !== session) return;
        file = new File(Paths.cache, 'coach-' + Date.now() + '-' + index + '.mp3');
        try { await file.write(audio, { encoding: 'base64' }); }
        catch { discard(file); throw new Error('Could not play audio. Try again.'); }
        if (active.current !== session) { discard(file); return; }
        cache.current.set(key, file);
        if (cache.current.size > 5) {
          const oldest = cache.current.entries().next().value;
          if (oldest) { discard(oldest[1]); cache.current.delete(oldest[0]); }
        }
      }
      session.audioMode = true;
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
      if (active.current !== session) return;
      const player = createAudioPlayer(file.uri);
      session.player = player;
      session.listener = player.addListener('playbackStatusUpdate', status => {
        if (active.current !== session) return;
        if (status.didJustFinish) stop();
        else if (status.playbackState === 'failed' || status.playbackState === 'error') fail();
        else if (status.playing && session.timer) {
          clearTimeout(session.timer);
          session.timer = undefined;
          setCurrent({ index, loading: false });
        }
      });
      player.play();
    } catch (reason) {
      if (session.audioMode || !(reason instanceof Error)) fail();
      else fail(reason.message);
    }
  }

  return { current, error, toggle, stop };
}
