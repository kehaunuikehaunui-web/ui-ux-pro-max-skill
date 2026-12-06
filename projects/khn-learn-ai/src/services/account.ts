import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import { getDb } from '@/db/client';
import { purgeOwnerData } from '@/db/people';
import { queryClient } from '@/lib/query';
import { requireSupabase } from '@/lib/supabase';
import { useSession } from '@/stores/session';

import { signOut } from './auth';
import { AppError } from './errors';
import { clearParentPin } from './parental-pin';
import { syncInfo, syncNow } from './sync';

/** Pushes what can be pushed; returns the number of changes still only on this device. */
export async function flushBeforeSignOut(userId: string): Promise<number> {
  await syncNow();
  return (await syncInfo(userId)).pending;
}

/** Removes the account's data from this device (shared tablets, privacy). */
async function forgetAccountLocally(userId: string): Promise<void> {
  await purgeOwnerData(getDb(), userId);
  await clearParentPin();
  useSession.getState().setActiveLearner(null);
  queryClient.clear();
}

export async function signOutAndForget(userId: string): Promise<void> {
  try {
    await signOut();
  } finally {
    // Even if the server could not be reached, the local session is gone.
    await forgetAccountLocally(userId);
  }
}

/** GDPR export (RPC `export_my_data`, only the caller's rows) shared as a JSON file. */
export async function exportMyData(): Promise<void> {
  const { data, error } = await requireSupabase().rpc('export_my_data');
  if (error) throw error;
  const json = JSON.stringify(data, null, 2);
  const name = `khn-learn-ai-export-${new Date().toISOString().slice(0, 10)}.json`;

  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return;
  }
  if (!(await Sharing.isAvailableAsync())) throw new AppError('sharing_unavailable');
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  await file.write(json);
  await Sharing.shareAsync(file.uri, { mimeType: 'application/json', UTI: 'public.json', dialogTitle: name });
}

/** Deletes the account server-side (Edge Function `account`), then everything local. */
export async function deleteMyAccount(userId: string): Promise<void> {
  const { error } = await requireSupabase().functions.invoke('account', { body: { action: 'delete' } });
  if (error) throw error;
  await signOutAndForget(userId);
}
