'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Check, Send, X, Banknote } from 'lucide-react';

import { PageHeader } from '@/components/shared/page-header';
import { FormSection } from '@/components/shared/form-section';
import { StatusBadge } from '@/components/shared/status-badge';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { ErrorStateWithRetry, LoadingPage } from '@/components/shared/states';
import { CurrencyDisplay } from '@/components/shared/currency-display';
import { Field } from '@/components/shared/field';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/components/auth-provider';
import { expensesApi, type ExpenseRow } from '@/lib/api/resources';
import { ApiClientError } from '@/lib/api/client';
import { qk } from '@/lib/query-keys';
import { formatDate, titleCase } from '@/lib/format';

export default function ExpenseDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const router = useRouter();
  const { hasPermission, me } = useAuth();
  const queryClient = useQueryClient();

  const [note, setNote] = useState('');
  const [confirmAction, setConfirmAction] = useState<null | 'submit' | 'approve' | 'reject' | 'paid'>(null);

  const expenseQuery = useQuery({
    queryKey: qk.expense(id),
    queryFn: () => expensesApi.get(id),
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: qk.expense(id) });
    queryClient.invalidateQueries({ queryKey: qk.expenses() });
  };

  const actMutation = useMutation({
    mutationFn: (action: 'submit' | 'approve' | 'reject' | 'paid') => {
      if (action === 'submit') return expensesApi.submit(id, note || undefined);
      if (action === 'approve') return expensesApi.approve(id, note || undefined);
      if (action === 'reject') return expensesApi.reject(id, note || undefined);
      return expensesApi.markPaid(id, note || undefined);
    },
    onSuccess: () => {
      toast.success('Expense updated.');
      setConfirmAction(null);
      setNote('');
      invalidate();
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Action failed.'),
  });

  if (expenseQuery.isLoading) return <LoadingPage />;
  if (expenseQuery.isError || !expenseQuery.data) {
    return <ErrorStateWithRetry onRetry={() => expenseQuery.refetch()} />;
  }

  const expense = expenseQuery.data as ExpenseRow;
  const status = expense.status ?? 'DRAFT';
  const isCreator = Boolean(me?.user?.id && expense.submittedBy && expense.submittedBy === me.user.id);
  const canManage = hasPermission('expenses.manage');
  const canApprove = hasPermission('expenses.approve');

  // A user must never approve their own expense.
  const showApprove = canApprove && !isCreator && status === 'PENDING_APPROVAL';
  const showSubmit = canManage && (status === 'DRAFT' || status === 'REJECTED');
  const showMarkPaid = canApprove && status === 'APPROVED';

  return (
    <div className="space-y-6">
      <PageHeader
        title={expense.description}
        description={`${expense.categoryName ?? 'Uncategorised'} · ${formatDate(expense.expenseDate)}`}
        secondaryActions={<StatusBadge status={status} />}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <FormSection title="Expense information">
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Amount</dt>
              <dd className="text-base font-semibold tabular-nums">
                <CurrencyDisplay kobo={expense.amountKobo} />
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Vendor</dt>
              <dd>{expense.vendor ?? '—'}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Category</dt>
              <dd>{expense.categoryName ?? '—'}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Date</dt>
              <dd>{formatDate(expense.expenseDate)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Payment method</dt>
              <dd>{expense.method ? titleCase(expense.method) : '—'}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Reference</dt>
              <dd>{expense.reference ?? '—'}</dd>
            </div>
          </dl>
        </FormSection>

        <FormSection title="Workflow" description="Draft → Submit → Approval → Paid. All actions are audited.">
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Submitted by</dt>
              <dd>{expense.submittedByName ?? '—'}</dd>
            </div>
            {expense.approvedAt ? (
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Approved on</dt>
                <dd>{formatDate(expense.approvedAt)}</dd>
              </div>
            ) : null}
            {expense.paidAt ? (
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Paid on</dt>
                <dd>{formatDate(expense.paidAt)}</dd>
              </div>
            ) : null}
            {expense.rejectionReason ? (
              <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3">
                <p className="text-xs font-medium text-destructive">Rejection reason</p>
                <p className="text-sm">{expense.rejectionReason}</p>
              </div>
            ) : null}
          </dl>

          <Field label="Note (optional)" htmlFor="expense-note">
            <Textarea id="expense-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add context for this action…" />
          </Field>

          <div className="flex flex-wrap justify-end gap-2">
            {showSubmit ? (
              <Button variant="outline" onClick={() => setConfirmAction('submit')} disabled={actMutation.isPending}>
                <Send className="mr-2 h-4 w-4" /> Submit for approval
              </Button>
            ) : null}
            {showApprove ? (
              <>
                <Button variant="outline" className="text-destructive" onClick={() => setConfirmAction('reject')} disabled={actMutation.isPending}>
                  <X className="mr-2 h-4 w-4" /> Reject
                </Button>
                <Button onClick={() => setConfirmAction('approve')} disabled={actMutation.isPending}>
                  <Check className="mr-2 h-4 w-4" /> Approve
                </Button>
              </>
            ) : null}
            {showMarkPaid ? (
              <Button onClick={() => setConfirmAction('paid')} disabled={actMutation.isPending}>
                <Banknote className="mr-2 h-4 w-4" /> Mark as paid
              </Button>
            ) : null}
          </div>
        </FormSection>
      </div>

      <ConfirmDialog
        open={confirmAction === 'submit'}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => actMutation.mutate('submit')}
        title="Submit for approval"
        description="The expense will be locked for editing and sent to an authorised approver."
        confirmLabel="Submit"
        loading={actMutation.isPending}
      />
      <ConfirmDialog
        open={confirmAction === 'approve'}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => actMutation.mutate('approve')}
        title="Approve expense"
        description={`Approve ${expense.description} for`}
        confirmLabel="Approve"
        loading={actMutation.isPending}
      >
        <CurrencyDisplay kobo={expense.amountKobo} className="font-semibold" />
      </ConfirmDialog>
      <ConfirmDialog
        open={confirmAction === 'reject'}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => {
          if (!note.trim()) {
            toast.error('A rejection reason is required — add a note first.');
            return;
          }
          actMutation.mutate('reject');
        }}
        title="Reject expense"
        description="Add a rejection reason in the note field above so the submitter knows what to fix."
        confirmLabel="Reject"
        destructive
        loading={actMutation.isPending}
      />
      <ConfirmDialog
        open={confirmAction === 'paid'}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => actMutation.mutate('paid')}
        title="Mark as paid"
        description="Confirm that this expense has actually been paid out."
        confirmLabel="Mark as paid"
        loading={actMutation.isPending}
      />

      <Button variant="outline" onClick={() => router.back()}>
        Back
      </Button>
    </div>
  );
}
