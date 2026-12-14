'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { CheckCheck } from 'lucide-react';

import { PageHeader } from '@/components/shared/page-header';
import { FilterBar, FilterSelect } from '@/components/shared/filter-bar';
import { LoadingPage, LoadingRows, ErrorStateWithRetry, EmptyState } from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import { ApiClientError } from '@/lib/api/client';
import { notificationsApi } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import { formatDateTime } from '@/lib/format';
import { useRouter } from 'next/navigation';

export default function NotificationsPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [view, setView] = useState<'__all__' | 'unread' | 'read'>('__all__');

  const listQuery = useQuery({
    queryKey: qk.notifications(view === 'unread' ? true : undefined),
    queryFn: () => notificationsApi.list(view === 'unread' ? true : undefined, 100),
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) => notificationsApi.markRead(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Could not mark as read.'),
  });

  const markAllMutation = useMutation({
    mutationFn: () => notificationsApi.markAllRead(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      toast.success('All notifications marked as read.');
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Could not mark all as read.'),
  });

  const items = listQuery.data?.items ?? [];
  const filtered = items.filter((n) => {
    if (view === 'unread') return !n.readAt;
    if (view === 'read') return Boolean(n.readAt);
    return true;
  });
  const unreadCount = items.filter((n) => !n.readAt).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        description="Your personal notifications. Only you can see these."
        actions={
          unreadCount > 0 ? (
            <Button variant="outline" onClick={() => markAllMutation.mutate()} disabled={markAllMutation.isPending}>
              <CheckCheck className="mr-2 h-4 w-4" /> Mark all as read ({unreadCount})
            </Button>
          ) : undefined
        }
      />

      <FilterBar>
        <FilterSelect
          label="View"
          value={view}
          onChange={(v) => setView(v as '__all__' | 'unread' | 'read')}
          options={[
            { value: '__all__', label: 'All' },
            { value: 'unread', label: 'Unread' },
            { value: 'read', label: 'Read' },
          ]}
        />
      </FilterBar>

      {listQuery.isLoading ? (
        <LoadingPage />
      ) : listQuery.isError ? (
        <ErrorStateWithRetry onRetry={() => listQuery.refetch()} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={view === 'unread' ? 'No unread notifications' : 'No notifications yet'}
          description="Notifications about results, payments and school announcements will appear here."
        />
      ) : (
        <div className="space-y-2">
          {filtered.map((n) => (
            <div
              key={n.id}
              className={`flex items-start justify-between gap-4 rounded-lg border p-4 transition-colors ${
                n.readAt ? 'bg-card' : 'border-l-4 border-l-primary bg-muted/30'
              }`}
            >
              <button
                type="button"
                className="min-w-0 flex-1 text-left"
                onClick={() => {
                  if (!n.readAt) markReadMutation.mutate(n.id);
                  if (n.link && typeof n.link === 'string') router.push(n.link);
                }}
              >
                <p className={`text-sm ${n.readAt ? 'text-muted-foreground' : 'font-medium'}`}>
                  {n.title ?? 'Notification'}
                </p>
                {n.body ? <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">{n.body}</p> : null}
                <p className="mt-1 text-xs text-muted-foreground">{formatDateTime(n.createdAt)}</p>
              </button>
              {!n.readAt ? (
                <Button variant="ghost" size="sm" onClick={() => markReadMutation.mutate(n.id)}>
                  Mark read
                </Button>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
