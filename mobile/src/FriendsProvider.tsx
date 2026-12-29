import { useLanguage } from './Language';
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Alert, AppState } from 'react-native';
import { supabase } from './supabase';
import { registerAlerts } from './friendAlerts';
import type { Profile } from './ProfileScreen';

type Link = { id: string; status: 'pending' | 'accepted'; incoming: boolean; person: Profile };
type Action = 'send' | 'accept' | 'decline';
type FriendsState = {
  links: Link[];
  refresh: () => Promise<void>;
  change: (action: Action, person: Profile) => Promise<void>;
  busy: boolean;
  loading: boolean;
  error: string;
  push: boolean;
  enable: () => Promise<void>;
};
const Friends = createContext<FriendsState | null>(null);
export const useFriends = () => useContext(Friends)!;
export const publicFields = 'id,name,public_code,bio,avatar_url,interests,instagram_url,x_url,stat_points';
const selectLinks = 'id,status,sender:profiles!friend_requests_sender_id_fkey(' + publicFields +
  '),receiver:profiles!friend_requests_receiver_id_fkey(' + publicFields + ')';

export function FriendsProvider({ userId, children }: { userId: string; children: React.ReactNode }) {
  const { t } = useLanguage();
  const [links, setLinks] = useState<Link[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [push, setPush] = useState(false);
  const generation = useRef(0);
  const lock = useRef(false);
  const previous = useRef<Set<string> | null>(null);

  async function refresh() {
    if (!supabase) return;
    const current = ++generation.current;
    try {
      const { data, error } = await supabase.from('friend_requests').select(selectLinks)
        .or('sender_id.eq.' + userId + ',receiver_id.eq.' + userId)
        .order('created_at', { ascending: false })
        .returns<{ id: string; status: Link['status']; sender: Profile; receiver: Profile }[]>();
      if (current !== generation.current) return;
      if (error) throw error;
      const next = data.map(({ id, status, sender, receiver }) => ({
        id, status, incoming: receiver.id === userId, person: receiver.id === userId ? sender : receiver,
      }));
      const inbox = next.filter(item => item.incoming && item.status === 'pending');
      const added = inbox.filter(item => previous.current && !previous.current.has(item.id));
      previous.current = new Set(inbox.map(item => item.id));
      setLinks(next);
      setError('');
      if (added.length && AppState.currentState === 'active') {
        Alert.alert(t("New friend request"), (added.length === 1 ? t("{name} wants to connect.", { name: added[0].person.name }) :
          t("{n} people want to connect.", { n: added.length })) + ' ' + t("Open Friends to respond."));
      }
    } catch {
      if (current === generation.current) setError(t("Could not refresh Friends. Check your connection and retry."));
    } finally {
      if (current === generation.current) setLoading(false);
    }
  }

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    let active = true;
    const update = () => {
      if (active && AppState.currentState === 'active') void refresh();
    };
    const channel = client.channel('friends-' + userId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friend_requests' }, update)
      .subscribe(status => { if (status === 'SUBSCRIBED') update(); });
    const subscription = AppState.addEventListener('change', update);
    const poll = setInterval(update, 60000);
    void refresh();
    void registerAlerts(false).then(value => { if (active) setPush(value); }).catch(() => {});
    return () => {
      active = false;
      generation.current++;
      clearInterval(poll);
      subscription.remove();
      void client.removeChannel(channel);
    };
  }, [userId, t]);

  async function change(action: Action, person: Profile) {
    if (!supabase || lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      const table = supabase.from('friend_requests');
      const result = action === 'send'
        ? await table.insert({ sender_id: userId, receiver_id: person.id }).select('id').single()
        : await (action === 'accept' ? table.update({ status: 'accepted' }) : table.delete())
          .eq('receiver_id', userId).eq('sender_id', person.id).eq('status', 'pending').select('id').single();
      if (result.error) throw result.error;
    } catch {
      Alert.alert(t("Request not changed"), t("Check the latest request status and your connection."));
    } finally {
      await refresh();
      lock.current = false;
      setBusy(false);
    }
  }

  async function enable() {
    try { setPush(await registerAlerts(true)); }
    catch (reason) {
      Alert.alert(t("Alerts unavailable"), reason instanceof Error ? t(reason.message) : t("Please try again."));
    }
  }

  return <Friends.Provider value={{ links, loading, busy, change, refresh, error, push, enable }}>
    {children}
  </Friends.Provider>;
}
