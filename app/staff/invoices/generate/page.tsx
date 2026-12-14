'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { CheckCircle2, AlertTriangle, XCircle, Play } from 'lucide-react';

import { PageHeader } from '@/components/shared/page-header';
import { StatusBadge } from '@/components/shared/status-badge';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { ErrorStateWithRetry, LoadingPage } from '@/components/shared/states';
import { CurrencyDisplay } from '@/components/shared/currency-display';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { useAuth } from '@/components/auth-provider';
import { academicsApi } from '@/lib/api/academics';
import { invoicesApi, feesApi, type FeeStructureRow, type GenerationBatch } from '@/lib/api/resources';
import { ApiClientError } from '@/lib/api/client';
import { qk } from '@/lib/query-keys';

export default function GenerateInvoicesPage() {
  const { hasPermission } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [structureId, setStructureId] = useState('');
  const [classScope, setClassScope] = useState<'ALL' | 'CLASS'>('ALL');
  const [classId, setClassId] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [batch, setBatch] = useState<GenerationBatch | null>(null);

  const sessionsQuery = useQuery({ queryKey: qk.sessions, queryFn: () => academicsApi.listSessions() });
  const currentSession = sessionsQuery.data?.find((s) => s.isCurrent) ?? sessionsQuery.data?.[0];
  const termsQuery = useQuery({
    queryKey: qk.terms(currentSession?.id),
    queryFn: () => academicsApi.listTerms(currentSession?.id),
    enabled: Boolean(currentSession?.id),
  });
  const classesQuery = useQuery({
    queryKey: qk.classes({ sessionId: currentSession?.id }),
    queryFn: () => academicsApi.listClasses({ sessionId: currentSession?.id }),
    enabled: Boolean(currentSession?.id),
  });

  // Published structures are the only ones eligible for generation.
  const structuresQuery = useQuery({
    queryKey: qk.fees.structures,
    queryFn: () => feesApi.listStructures({ status: 'PUBLISHED' }),
  });

  const structures: FeeStructureRow[] = structuresQuery.data ?? [];
  const selected = structures.find((s) => s.id === structureId);

  const structureDetailQuery = useQuery({
    queryKey: qk.feeStructure(structureId),
    queryFn: () => feesApi.getStructure(structureId),
    enabled: Boolean(structureId),
  });

  useEffect(() => {
    if (structures.length > 0 && !structureId) setStructureId(structures[0].id);
  }, [structures, structureId]);

  const generateMutation = useMutation({
    mutationFn: async () => {
      if (!structureId) throw new Error('Select a fee structure first.');
      if (classScope === 'CLASS') {
        if (!classId) throw new Error('Select a class first.');
        return invoicesApi.generateForClass(structureId, classId);
      }
      return invoicesApi.generate(structureId);
    },
    onSuccess: (result) => {
      setBatch(result.batch);
      toast.success('Invoice generation finished.');
      queryClient.invalidateQueries({ queryKey: qk.invoices() });
      queryClient.invalidateQueries({ queryKey: qk.invoiceBatches });
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Invoice generation failed.'),
  });

  const retryMutation = useMutation({
    mutationFn: (id: string) => invoicesApi.retryBatch(id),
    onSuccess: (b) => {
      setBatch(b);
      toast.success('Retry finished.');
      queryClient.invalidateQueries({ queryKey: qk.invoices() });
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Retry failed.'),
  });

  if (sessionsQuery.isLoading || termsQuery.isLoading || structuresQuery.isLoading) return <LoadingPage />;
  if (!hasPermission('invoices.generate')) {
    return <ErrorStateWithRetry onRetry={() => router.push('/staff/invoices')} description="You do not have permission to generate invoices." />;
  }

  const detail = structureDetailQuery.data;
  const requiredItems = detail?.items?.filter((i) => i.isRequired) ?? [];
  const optionalItems = detail?.items?.filter((i) => !i.isRequired) ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Generate invoices"
        description="Create invoices for a published fee structure. Duplicates are skipped automatically."
        secondaryActions={
          <Button variant="outline" onClick={() => router.push('/staff/invoices')}>
            Back to invoices
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-4 rounded-lg border bg-card p-5">
          <h2 className="text-base font-semibold">1. Choose fee structure</h2>
          {structures.length === 0 ? (
            <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
              No published fee structures yet. Publish a structure first.
            </p>
          ) : (
            <div className="space-y-1.5">
              <label htmlFor="structure-select" className="text-sm font-medium">
                Published structures <span className="text-destructive" aria-hidden>*</span>
              </label>
              <select
                id="structure-select"
                value={structureId}
                onChange={(e) => setStructureId(e.target.value)}
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
              >
                {structures.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title || `${s.levelName} — ${s.termName}`}
                  </option>
                ))}
              </select>
            </div>
          )}

          {selected ? (
            <div className="space-y-1 text-sm text-muted-foreground">
              <p>
                {selected.sessionName} · {selected.termName} · {selected.levelName}
              </p>
              {detail ? (
                <p>
                  {requiredItems.length} required line{requiredItems.length === 1 ? '' : 's'}
                  {optionalItems.length > 0 ? `, ${optionalItems.length} optional` : ''} — required total{' '}
                  <CurrencyDisplay
                    kobo={requiredItems.reduce((sum, i) => sum + i.amountKobo, 0)}
                  />
                </p>
              ) : null}
            </div>
          ) : null}

          <h2 className="pt-2 text-base font-semibold">2. Who should be invoiced?</h2>
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" name="scope" checked={classScope === 'ALL'} onChange={() => setClassScope('ALL')} />
              All active enrollments in the structure&apos;s class level
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" name="scope" checked={classScope === 'CLASS'} onChange={() => setClassScope('CLASS')} />
              A single class arm
            </label>
            {classScope === 'CLASS' ? (
              <select
                aria-label="Class"
                value={classId}
                onChange={(e) => setClassId(e.target.value)}
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
              >
                <option value="">Select class…</option>
                {(classesQuery.data ?? [])
                  .filter((c) => c.levelId === selected?.levelId)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.levelName} {c.arm}
                    </option>
                  ))}
              </select>
            ) : null}
          </div>

          <Button className="w-full" onClick={() => setConfirmOpen(true)} disabled={!structureId || (classScope === 'CLASS' && !classId)}>
            <Play className="mr-2 h-4 w-4" /> Run generation
          </Button>
        </div>

        <div className="space-y-4 rounded-lg border bg-card p-5">
          <h2 className="text-base font-semibold">3. Result</h2>
          {!batch ? (
            <p className="text-sm text-muted-foreground">
              Run a generation to see results here. Existing invoices are never duplicated — students already invoiced for this structure are skipped.
            </p>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <StatusBadge status={batch.status ?? 'PENDING'} />
                <span className="text-xs text-muted-foreground">Batch {batch.id.slice(0, 8)}</span>
              </div>
              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="rounded-lg border p-3">
                  <CheckCircle2 className="mx-auto h-4 w-4 text-emerald-600" aria-hidden />
                  <p className="mt-1 text-lg font-semibold">{batch.createdCount ?? 0}</p>
                  <p className="text-xs text-muted-foreground">Created</p>
                </div>
                <div className="rounded-lg border p-3">
                  <AlertTriangle className="mx-auto h-4 w-4 text-amber-600" aria-hidden />
                  <p className="mt-lg text-lg font-semibold">{batch.skippedCount ?? 0}</p>
                  <p className="text-xs text-muted-foreground">Skipped (already invoiced)</p>
                </div>
                <div className="rounded-lg border p-3">
                  <XCircle className="mx-auto h-4 w-4 text-red-600" aria-hidden />
                  <p className="mt-1 text-lg font-semibold">{batch.failedCount ?? 0}</p>
                  <p className="text-xs text-muted-foreground">Failed</p>
                </div>
              </div>
              {(batch.failedCount ?? 0) > 0 ? (
                <Button variant="outline" size="sm" onClick={() => retryMutation.mutate(batch.id)} disabled={retryMutation.isPending}>
                  {retryMutation.isPending ? 'Retrying…' : 'Retry failed items'}
                </Button>
              ) : null}
              <div className="max-h-72 overflow-y-auto rounded-lg border">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-muted">
                    <tr className="text-left text-xs text-muted-foreground">
                      <th className="px-3 py-2 font-medium">Student</th>
                      <th className="px-3 py-2 font-medium">Outcome</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(batch.items ?? []).map((item) => (
                      <tr key={item.id} className="border-t">
                        <td className="px-3 py-2">
                          {item.studentName}
                          <span className="block text-xs text-muted-foreground">{item.regNo}</span>
                        </td>
                        <td className="px-3 py-2">
                          {item.status === 'CREATED' ? (
                            <span className="text-xs font-medium text-emerald-700">Invoice created</span>
                          ) : item.status === 'SKIPPED_EXISTING' ? (
                            <span className="text-xs font-medium text-amber-700">Skipped — already invoiced</span>
                          ) : (
                            <span className="text-xs font-medium text-red-700" title={item.errorMessage ?? undefined}>
                              Failed{item.errorMessage ? `: ${item.errorMessage}` : ''}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => {
          setConfirmOpen(false);
          generateMutation.mutate();
        }}
        title="Generate invoices"
        description={
          selected
            ? `Generate invoices for "${selected.title || `${selected.levelName} — ${selected.termName}`}"${classScope === 'CLASS' ? ' for the selected class only' : ' for the whole class level'}? Students already invoiced for this structure will be skipped.`
            : 'Select a fee structure first.'
        }
        confirmLabel="Generate"
        loading={generateMutation.isPending}
      />
    </div>
  );
}
