'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { Plus } from 'lucide-react';

import { PageHeader } from '@/components/shared/page-header';
import { LoadingPage, LoadingRows, ErrorStateWithRetry, EmptyState } from '@/components/shared/states';
import { DataTable } from '@/components/shared/data-table';
import type { Column } from '@/components/shared/data-table';
import { Field } from '@/components/shared/field';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/components/auth-provider';
import { academicsApi } from '@/lib/api/academics';
import { promotionsApi, type PromotionBatchRow } from '@/lib/api/resources';
import { ApiClientError } from '@/lib/api/client';
import { qk } from '@/lib/query-keys';
import { formatDate } from '@/lib/format';

const createSchema = z.object({
  fromSessionId: z.string().min(1, 'Select the source session'),
  toSessionId: z.string().min(1, 'Select the next session'),
  classLevelId: z.string().min(1, 'Select a class level'),
});
type CreateForm = z.infer<typeof createSchema>;

export default function PromotionsPage() {
  const router = useRouter();
  const { hasPermission } = useAuth();
  const canManage = hasPermission('academics.manage');
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);

  const batchesQuery = useQuery({ queryKey: qk.promotions, queryFn: () => promotionsApi.list() });
  const sessionsQuery = useQuery({ queryKey: qk.sessions, queryFn: () => academicsApi.listSessions() });
  const levelsQuery = useQuery({ queryKey: qk.classLevels, queryFn: () => academicsApi.listClassLevels() });

  const form = useForm<CreateForm>({
    resolver: zodResolver(createSchema),
    defaultValues: { fromSessionId: '', toSessionId: '', classLevelId: '' },
  });

  const createMutation = useMutation({
    mutationFn: (values: CreateForm) =>
      promotionsApi.create({ ...values, promotionThreshold: '45' }),
    onSuccess: (batch) => {
      queryClient.invalidateQueries({ queryKey: qk.promotions });
      setCreateOpen(false);
      form.reset();
      toast.success('Promotion batch created.');
      router.push(`/staff/promotions/${batch.id}`);
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Could not create the batch.'),
  });

  const columns: Column<PromotionBatchRow>[] = [
    {
      key: 'sessions',
      header: 'Sessions',
      render: (b) => (
        <span className="font-medium">
          {b.fromSessionName ?? '—'} <span className="text-muted-foreground">→</span> {b.toSessionName ?? '—'}
        </span>
      ),
    },
    { key: 'level', header: 'Class level', render: (b) => b.classLevelName ?? '—' },
    {
      key: 'status',
      header: 'Status',
      render: (b) => <StatusBadge status={b.status ?? 'DRAFT'} />,
    },
    { key: 'calculated', header: 'Calculated', render: (b) => (b.calculatedAt ? formatDate(b.calculatedAt) : '—') },
    { key: 'executed', header: 'Executed', render: (b) => (b.executedAt ? formatDate(b.executedAt) : '—') },
  ];

  if (batchesQuery.isLoading) return <LoadingPage />;
  if (batchesQuery.isError) return <ErrorStateWithRetry onRetry={() => batchesQuery.refetch()} />;

  const batches = batchesQuery.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Promotions"
        description="Move students to the next class level at the end of an academic session. Promotion uses the default 45% average threshold."
        actions={
          canManage ? (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="mr-2 h-4 w-4" /> New promotion batch
            </Button>
          ) : undefined
        }
      />

      {batches.length === 0 ? (
        <EmptyState
          title="No promotion batches yet"
          description="Create a batch when the session ends to calculate who moves to the next class level."
        />
      ) : (
        <DataTable
          columns={columns}
          data={batches}
          loading={batchesQuery.isFetching}
          emptyMessage="No promotion batches."
          onRowClick={(b) => router.push(`/staff/promotions/${b.id}`)}
        />
      )}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New promotion batch</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Promotions are calculated from the three term averages of the selected session, using the default 45%
            threshold. Fee balance is never a factor in promotion.
          </p>
          <form id="promotion-create-form" onSubmit={form.handleSubmit((v) => createMutation.mutate(v))} className="space-y-4">
            <Field label="From session (current)" required error={form.formState.errors.fromSessionId?.message} htmlFor="promo-from">
              <select id="promo-from" className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" {...form.register('fromSessionId')}>
                <option value="">Select session…</option>
                {(sessionsQuery.data ?? []).map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </Field>
            <Field label="To session (next)" required error={form.formState.errors.toSessionId?.message} htmlFor="promo-to">
              <select id="promo-to" className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" {...form.register('toSessionId')}>
                <option value="">Select session…</option>
                {(sessionsQuery.data ?? []).map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </Field>
            <Field label="Class level" required error={form.formState.errors.classLevelId?.message} htmlFor="promo-level">
              <select id="promo-level" className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" {...form.register('classLevelId')}>
                <option value="">Select class level…</option>
                {(levelsQuery.data ?? []).map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </select>
            </Field>
          </form>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" form="promotion-create-form" disabled={createMutation.isPending}>
              {createMutation.isPending ? 'Creating…' : 'Create batch'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
