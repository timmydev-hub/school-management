'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Plus, Receipt } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';

import { PageHeader } from '@/components/shared/page-header';
import { DataTable, type Column } from '@/components/shared/data-table';
import { FilterBar, FilterSelect } from '@/components/shared/filter-bar';
import { StatusBadge } from '@/components/shared/status-badge';
import { ErrorStateWithRetry, LoadingPage } from '@/components/shared/states';
import { CurrencyDisplay } from '@/components/shared/currency-display';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useAuth } from '@/components/auth-provider';
import { academicsApi, type Term } from '@/lib/api/academics';
import { feesApi, type FeeStructureRow } from '@/lib/api/resources';
import { ApiClientError } from '@/lib/api/client';
import { qk } from '@/lib/query-keys';

const createSchema = z.object({
  termId: z.string().min(1, 'Term is required'),
  levelId: z.string().min(1, 'Class level is required'),
  title: z.string().optional(),
});
type CreateForm = z.infer<typeof createSchema>;

export default function FeeStructuresPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('fees.manage');
  const router = useRouter();
  const queryClient = useQueryClient();

  const [termFilter, setTermFilter] = useState('__all__');
  const [levelFilter, setLevelFilter] = useState('__all__');
  const [createOpen, setCreateOpen] = useState(false);

  const sessionsQuery = useQuery({ queryKey: qk.sessions, queryFn: () => academicsApi.listSessions() });
  const currentSession = sessionsQuery.data?.find((s) => s.isCurrent) ?? sessionsQuery.data?.[0];
  const termsQuery = useQuery({
    queryKey: qk.terms(currentSession?.id),
    queryFn: () => academicsApi.listTerms(currentSession?.id),
    enabled: Boolean(currentSession?.id),
  });
  const levelsQuery = useQuery({ queryKey: qk.classLevels, queryFn: () => academicsApi.listClassLevels() });

  const termId = termFilter === '__all__' ? undefined : termFilter;
  const levelId = levelFilter === '__all__' ? undefined : levelFilter;

  const structuresQuery = useQuery({
    queryKey: qk.fees.structures,
    queryFn: () => feesApi.listStructures({ termId, levelId }),
  });

  const createForm = useForm<CreateForm>({
    resolver: zodResolver(createSchema),
    defaultValues: { termId: '', levelId: '', title: '' },
  });

  const createMutation = useMutation({
    mutationFn: (values: CreateForm) =>
      feesApi.createStructure({ termId: values.termId, levelId: values.levelId, title: values.title || undefined }),
    onSuccess: (created) => {
      toast.success('Draft fee structure created. Add fee lines, then publish.');
      setCreateOpen(false);
      queryClient.invalidateQueries({ queryKey: qk.fees.structures });
      router.push(`/staff/fees/structures/${created.id}`);
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Could not create fee structure.'),
  });

  const termName = (t?: string) => {
    if (t) return t;
    return '—';
  };

  const columns: Array<Column<FeeStructureRow>> = useMemo(
    () => [
      {
        key: 'title',
        header: 'Structure',
        render: (r) => (
          <button
            className="text-left font-medium text-primary hover:underline"
            onClick={() => router.push(`/staff/fees/structures/${r.id}`)}
          >
            {r.title || `${r.levelName ?? 'Class level'} — ${r.termName ?? 'Term'}`}
            {r.revision ? <span className="ml-1 text-xs text-muted-foreground">rev {r.revision}</span> : null}
          </button>
        ),
      },
      { key: 'level', header: 'Class level', render: (r) => r.levelName ?? '—' },
      { key: 'term', header: 'Term', render: (r) => termName(r.termName) },
      { key: 'session', header: 'Session', render: (r) => r.sessionName ?? '—' },
      {
        key: 'total',
        header: 'Total amount',
        align: 'right',
        render: (r) => <CurrencyDisplay kobo={r.totalKobo} />,
      },
      { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    ],
    [router],
  );

  if (sessionsQuery.isLoading || termsQuery.isLoading || levelsQuery.isLoading) return <LoadingPage />;
  if (structuresQuery.isError) return <ErrorStateWithRetry onRetry={() => structuresQuery.refetch()} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Fee structures"
        description="Term-by-term fee templates per class level. Drafts are editable; publishing locks them for invoice generation."
        actions={
          canManage && termsQuery.data && termsQuery.data.length > 0 ? (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="mr-2 h-4 w-4" /> New structure
            </Button>
          ) : undefined
        }
      />

      {canManage && (!termsQuery.data || termsQuery.data.length === 0) ? (
        <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          <Receipt className="mx-auto mb-2 h-6 w-6" aria-hidden />
          Create at least one term for the current academic session before building fee structures.
        </div>
      ) : null}

      <FilterBar>
        <FilterSelect
          label="Term"
          value={termFilter}
          onChange={setTermFilter}
          options={(termsQuery.data ?? []).map((t: Term) => ({ label: t.name, value: t.id }))}
        />
        <FilterSelect
          label="Class level"
          value={levelFilter}
          onChange={setLevelFilter}
          options={(levelsQuery.data ?? []).map((l) => ({ label: l.name, value: l.id }))}
        />
      </FilterBar>

      <div className="rounded-lg border bg-card">
        <DataTable
          columns={columns}
          rows={structuresQuery.data}
          getRowKey={(r) => r.id}
          loading={structuresQuery.isLoading}
          emptyTitle="No fee structures found"
          emptyDescription="Fee structures define what each class level is charged for a term."
          emptyAction={canManage && termsQuery.data && termsQuery.data.length > 0 ? { label: 'New structure', onClick: () => setCreateOpen(true) } : undefined}
        />
      </div>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New fee structure</DialogTitle>
          </DialogHeader>
          <form
            id="new-structure"
            onSubmit={createForm.handleSubmit((values) => createMutation.mutate(values))}
            className="space-y-4"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="new-structure-term" className="text-sm font-medium">
                  Term <span className="text-destructive" aria-hidden>*</span>
                </label>
                <select
                  id="new-structure-term"
                  {...createForm.register('termId')}
                  className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
                >
                  <option value="">Select term…</option>
                  {(termsQuery.data ?? []).map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} {t.sessionName ? `(${t.sessionName})` : ''}
                    </option>
                  ))}
                </select>
                {createForm.formState.errors.termId ? (
                  <p role="alert" className="text-xs font-medium text-destructive">
                    {createForm.formState.errors.termId.message}
                  </p>
                ) : null}
              </div>
              <div className="space-y-1.5">
                <label htmlFor="new-structure-level" className="text-sm font-medium">
                  Class level <span className="text-destructive" aria-hidden>*</span>
                </label>
                <select
                  id="new-structure-level"
                  {...createForm.register('levelId')}
                  className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
                >
                  <option value="">Select class level…</option>
                  {(levelsQuery.data ?? []).map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
                {createForm.formState.errors.levelId ? (
                  <p role="alert" className="text-xs font-medium text-destructive">
                    {createForm.formState.errors.levelId.message}
                  </p>
                ) : null}
              </div>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="new-structure-title" className="text-sm font-medium">
                Title <span className="text-xs text-muted-foreground">(optional)</span>
              </label>
              <Input id="new-structure-title" placeholder="e.g. First term 2025/26 fees" {...createForm.register('title')} />
            </div>
            <p className="text-xs text-muted-foreground">
              The structure starts as a draft. You will add fee lines, then publish it to make it usable for invoicing.
            </p>
          </form>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="new-structure" disabled={createMutation.isPending}>
              {createMutation.isPending ? 'Creating…' : 'Create draft'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
