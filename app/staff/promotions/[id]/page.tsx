'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { ArrowLeft } from 'lucide-react';
import { useForm } from 'react-hook-form';

import { PageHeader } from '@/components/shared/page-header';
import { FormSection } from '@/components/shared/form-section';
import { Field } from '@/components/shared/field';
import { LoadingPage, LoadingRows, ErrorStateWithRetry, EmptyState } from '@/components/shared/states';
import { StatusBadge } from '@/components/shared/status-badge';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useAuth } from '@/components/auth-provider';
import { promotionsApi, type PromotionDecisionRow } from '@/lib/api/resources';
import { ApiClientError } from '@/lib/api/client';
import { qk } from '@/lib/query-keys';

export default function PromotionBatchPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const router = useRouter();
  const { hasPermission } = useAuth();
  const canManage = hasPermission('academics.manage');
  const queryClient = useQueryClient();

  const [action, setAction] = useState<'submit' | 'approve' | 'execute' | 'cancel' | null>(null);
  const [overrideTarget, setOverrideTarget] = useState<PromotionDecisionRow | null>(null);

  const batchQuery = useQuery({ queryKey: qk.promotionBatch(id), queryFn: () => promotionsApi.get(id) });
  const decisionsQuery = useQuery({ queryKey: qk.promotionDecisions(id), queryFn: () => promotionsApi.decisions(id) });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: qk.promotionBatch(id) });
    queryClient.invalidateQueries({ queryKey: qk.promotionDecisions(id) });
    queryClient.invalidateQueries({ queryKey: qk.promotions });
  };

  const lifecycleMutation = useMutation({
    mutationFn: (step: 'calculate' | 'submit' | 'approve' | 'execute' | 'cancel') =>
      promotionsApi[step](id),
    onSuccess: (_data, step) => {
      invalidate();
      setAction(null);
      toast.success(
        step === 'calculate' ? 'Promotion decisions calculated.'
        : step === 'submit' ? 'Batch submitted for approval.'
        : step === 'approve' ? 'Batch approved.'
        : step === 'execute' ? 'Promotion executed. New enrollments were created for the next session.'
        : 'Batch cancelled.',
      );
    },
    onError: (e) => {
      setAction(null);
      toast.error(e instanceof ApiClientError ? e.message : 'Action failed.');
    },
  });

  const overrideForm = useForm<{ decision: string; reason: string }>({
    defaultValues: { decision: 'PROMOTE', reason: '' },
  });

  const overrideMutation = useMutation({
    mutationFn: (input: { decisionId: string; decision: string; reason: string }) =>
      promotionsApi.overrideDecision(input.decisionId, { decision: input.decision, reason: input.reason }),
    onSuccess: () => {
      setOverrideTarget(null);
      overrideForm.reset();
      invalidate();
      toast.success('Decision overridden.');
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Could not override the decision.'),
  });

  if (batchQuery.isLoading) return <LoadingPage />;
  if (batchQuery.isError || !batchQuery.data) return <ErrorStateWithRetry onRetry={() => batchQuery.refetch()} />;

  const batch = batchQuery.data;
  const decisions = decisionsQuery.data ?? [];
  const status = batch.status ?? 'DRAFT';
  const summary = batch.summary ?? {};
  const canEdit = canManage && (status === 'DRAFT' || status === 'CALCULATED');

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${batch.fromSessionName ?? 'Current session'} → ${batch.toSessionName ?? 'Next session'}`}
        description={`Class level: ${batch.classLevelName ?? '—'} · promotion threshold 45% overall average · fee balance is never a factor`}
        secondaryActions={
          <Button variant="outline" onClick={() => router.push('/staff/promotions')}>
            <ArrowLeft className="mr-2 h-4 w-4" /> All batches
          </Button>
        }
        actions={
          <div className="flex flex-wrap gap-2">
            {canEdit && status === 'DRAFT' ? (
              <Button onClick={() => lifecycleMutation.mutate('calculate')} disabled={lifecycleMutation.isPending}>
                {lifecycleMutation.isPending ? 'Calculating…' : 'Calculate decisions'}
              </Button>
            ) : null}
            {canEdit && status === 'CALCULATED' ? (
              <Button onClick={() => setAction('submit')}>Submit for approval</Button>
            ) : null}
            {canManage && status === 'SUBMITTED' ? (
              <>
                <Button onClick={() => setAction('approve')}>Approve</Button>
                <Button variant="outline" onClick={() => lifecycleMutation.mutate('calculate')} disabled={lifecycleMutation.isPending}>
                  Recalculate
                </Button>
              </>
            ) : null}
            {canManage && status === 'APPROVED' ? (
              <Button onClick={() => setAction('execute')} className="bg-emerald-600 hover:bg-emerald-700">
                Execute promotion
              </Button>
            ) : null}
            {canEdit && status !== 'EXECUTED' && status !== 'CANCELLED' ? (
              <Button variant="outline" className="text-destructive" onClick={() => setAction('cancel')}>
                Cancel batch
              </Button>
            ) : null}
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <StatusBadge status={status} />
        {Object.entries(summary).map(([key, value]) => (
          <span key={key} className="rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground">
            {key.replaceAll('_', ' ').toLowerCase()}: {value}
          </span>
        ))}
      </div>

      {status === 'APPROVED' ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          Executing this promotion will create new enrollments in the next session for every promoted student. This
          cannot be undone.
        </div>
      ) : null}

      <FormSection title="Promotion decisions" description="Calculated from the three term averages against the 45% threshold.">
        {decisionsQuery.isLoading ? (
          <LoadingRows rows={6} />
        ) : decisionsQuery.isError ? (
          <ErrorStateWithRetry onRetry={() => decisionsQuery.refetch()} />
        ) : decisions.length === 0 ? (
          <EmptyState
            title="No decisions yet"
            description={status === 'DRAFT' ? 'Run "Calculate decisions" to generate promotion outcomes from term results.' : 'This batch has no decisions.'}
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[900px] text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                  <th className="px-3 py-2 font-medium">Student</th>
                  <th className="px-3 py-2 font-medium">Reg. no.</th>
                  <th className="px-3 py-2 text-right font-medium">Term averages</th>
                  <th className="px-3 py-2 text-right font-medium">Overall</th>
                  <th className="px-3 py-2 font-medium">Suggested</th>
                  <th className="px-3 py-2 font-medium">Effective</th>
                  <th className="px-3 py-2 font-medium">Next level</th>
                  {canEdit ? <th className="px-3 py-2 text-right font-medium">Action</th> : null}
                </tr>
              </thead>
              <tbody>
                {decisions.map((d) => (
                  <tr key={d.id} className="border-b last:border-b-0 hover:bg-muted/30">
                    <td className="px-3 py-2.5 font-medium">{d.studentName ?? '—'}</td>
                    <td className="px-3 py-2.5 text-muted-foreground">{d.regNo ?? '—'}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">
                      {(d.termAverages ?? []).map((t) => (t.average == null ? '—' : t.average.toFixed(1))).join(' / ') || '—'}
                    </td>
                    <td className="px-3 py-2.5 text-right font-medium tabular-nums">
                      {d.overallAverage == null ? '—' : d.overallAverage.toFixed(1)}
                    </td>
                    <td className="px-3 py-2.5">
                      <StatusBadge status={d.suggestedDecision ?? '—'} />
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-col gap-0.5">
                        <StatusBadge status={d.effectiveDecision ?? '—'} />
                        {d.overrideReason ? (
                          <span className="text-xs text-muted-foreground" title={d.overrideReason}>
                            Override: {d.overrideReason.length > 40 ? `${d.overrideReason.slice(0, 40)}…` : d.overrideReason}
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground">{d.nextClassLevelName ?? '—'}</td>
                    {canEdit ? (
                      <td className="px-3 py-2.5 text-right">
                        {status === 'CALCULATED' || status === 'DRAFT' ? (
                          <Button variant="ghost" size="sm" onClick={() => { setOverrideTarget(d); overrideForm.reset({ decision: d.suggestedDecision === 'PROMOTE' ? 'REPEAT' : 'PROMOTE', reason: '' }); }}>
                            Override
                          </Button>
                        ) : null}
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </FormSection>

      <ConfirmDialog
        open={action === 'submit'}
        onClose={() => setAction(null)}
        onConfirm={() => lifecycleMutation.mutate('submit')}
        title="Submit batch for approval?"
        description="The calculated decisions will be locked for review. A principal or authorized approver must approve before execution."
        confirmLabel="Submit"
        loading={lifecycleMutation.isPending}
      />
      <ConfirmDialog
        open={action === 'approve'}
        onClose={() => setAction(null)}
        onConfirm={() => lifecycleMutation.mutate('approve')}
        title="Approve promotion batch?"
        description="After approval, the batch can be executed. Executing creates new enrollments in the next session."
        confirmLabel="Approve"
        loading={lifecycleMutation.isPending}
      />
      <ConfirmDialog
        open={action === 'execute'}
        onClose={() => setAction(null)}
        onConfirm={() => lifecycleMutation.mutate('execute')}
        title="Execute promotion?"
        description="This will create new enrollments in the next session for every promoted student. This cannot be undone. Promotion is based on academic performance only — fee balances are not affected by promotion."
        confirmLabel="Execute promotion"
        loading={lifecycleMutation.isPending}
      />
      <ConfirmDialog
        open={action === 'cancel'}
        onClose={() => setAction(null)}
        onConfirm={() => lifecycleMutation.mutate('cancel')}
        title="Cancel this batch?"
        description="A cancelled batch cannot be resumed. You would need to create a new batch."
        confirmLabel="Cancel batch"
        destructive
        loading={lifecycleMutation.isPending}
      />

      <Dialog open={Boolean(overrideTarget)} onOpenChange={(o) => { if (!o) setOverrideTarget(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Override decision — {overrideTarget?.studentName}</DialogTitle>
          </DialogHeader>
          <form id="override-form" onSubmit={overrideForm.handleSubmit((v) => overrideTarget && overrideMutation.mutate({ decisionId: overrideTarget.id, decision: v.decision, reason: v.reason }))} className="space-y-4">
            <Field label="Decision" required htmlFor="override-decision">
              <select id="override-decision" className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" {...overrideForm.register('decision')}>
                <option value="PROMOTE">Promote</option>
                <option value="REPEAT">Repeat</option>
              </select>
            </Field>
            <Field label="Reason (required)" required htmlFor="override-reason">
              <Textarea id="override-reason" rows={3} placeholder="Explain why this decision is being overridden…" {...overrideForm.register('reason', { required: 'A reason is required for every override' })} />
              {overrideForm.formState.errors.reason ? (
                <p className="text-sm text-destructive">{overrideForm.formState.errors.reason.message}</p>
              ) : null}
            </Field>
          </form>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOverrideTarget(null)}>Cancel</Button>
            <Button type="submit" form="override-form" disabled={overrideMutation.isPending}>
              {overrideMutation.isPending ? 'Saving…' : 'Save override'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
