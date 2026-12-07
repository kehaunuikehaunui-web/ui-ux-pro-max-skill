import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';

import { canAccess, type AdminSection } from '@/domain/admin';
import { isBackendConfigured } from '@/lib/env';
import { useOnline } from '@/lib/network';
import { qk, queryClient } from '@/lib/query';
import {
  fetchAdminStats,
  fetchAuditLog,
  fetchDailyUsage,
  fetchUsageByAssistant,
  listAssistantConfigs,
  listOfficialCourses,
  listReports,
  listSubjects,
  listUsers,
  USERS_PAGE,
  type CourseStatus,
  type ReportStatus,
} from '@/services/admin';
import { useAppSession } from '@/providers/SessionProvider';
import { useSession } from '@/stores/session';

/** Whether the signed-in account may open an admin section now (UI only: the database enforces it). */
export function useAdminAccess(section: AdminSection) {
  const role = useSession((s) => s.role);
  const { isGuest } = useAppSession();
  const online = useOnline();
  const allowed = !isGuest && canAccess(role, section);
  return { role, allowed, online, ready: allowed && online && isBackendConfigured };
}

export const useAdminStats = (enabled: boolean) => useQuery({ queryKey: qk.admin('stats'), queryFn: fetchAdminStats, enabled });
export const useDailyUsage = (enabled: boolean) => useQuery({ queryKey: qk.admin('usage-daily'), queryFn: () => fetchDailyUsage(7), enabled });
export const useUsageByAssistant = (enabled: boolean) => useQuery({ queryKey: qk.admin('usage-assistants'), queryFn: () => fetchUsageByAssistant(7), enabled });
export const useAuditLog = (enabled: boolean) => useQuery({ queryKey: qk.admin('audit'), queryFn: () => fetchAuditLog(20), enabled });

export const useAdminUsers = (search: string, enabled: boolean) =>
  useInfiniteQuery({
    queryKey: [...qk.admin('users'), search],
    queryFn: ({ pageParam }) => listUsers(search, pageParam),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.length === USERS_PAGE ? pages.length * USERS_PAGE : undefined),
    enabled,
  });

export const useOfficialCourses = (status: CourseStatus, enabled: boolean) =>
  useQuery({ queryKey: [...qk.admin('courses'), status], queryFn: () => listOfficialCourses(status), enabled });

export const useReports = (status: ReportStatus, enabled: boolean) =>
  useQuery({ queryKey: [...qk.admin('reports'), status], queryFn: () => listReports(status), enabled });

export const useAssistantConfigs = (enabled: boolean) => useQuery({ queryKey: qk.admin('assistants'), queryFn: listAssistantConfigs, enabled });
export const useAdminSubjects = (enabled: boolean) => useQuery({ queryKey: qk.admin('subjects'), queryFn: listSubjects, enabled });

/** A write followed by a refresh of the given admin sections (and the overview counters). */
export function useAdminMutation<V>(fn: (vars: V) => Promise<void>, sections: string[], extraKeys: (readonly unknown[])[] = []) {
  return useMutation({
    mutationFn: fn,
    onSettled: () => {
      for (const s of [...sections, 'stats', 'audit']) void queryClient.invalidateQueries({ queryKey: qk.admin(s) });
      for (const key of extraKeys) void queryClient.invalidateQueries({ queryKey: key });
    },
  });
}
