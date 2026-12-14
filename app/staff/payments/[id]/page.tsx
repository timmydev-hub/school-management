'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Printer, Undo2 } from 'lucide-react';

import { PageHeader } from '@/components/shared/page-header';
import { StatusBadge } from '@/components/shared/status-badge';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { ErrorStateWithRetry, LoadingPage } from '@/components/shared/states';
import { CurrencyDisplay } from '@/components/shared/currency-display';
import { FormSection } from '@/components/shared/form-section';
import { Field } from '@/components/shared/field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/components/auth-provider';
import { paymentsApi } from '@/lib/api';
import type { AllocationRow, ReversalRow } from '@/lib/api/types';
import { ApiClientError } from '@/lib/api/client';
import { qk } from '@/lib/query-keys';
import { formatDate, formatDateTime, titleCase } from '@/lib/format';

export default function PaymentDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const router = useRouter();
  const { hasPermission } = useAuth();
  const canManage = hasPermission('payments.manage');
  const queryClient = useQueryClient();

  const [reverseOpen, setReverseOpen] = useState(false);
  const [reverseAmount, setReverseAmount] = useState('');
  const [reverseReason, setReverseReason] = useState('');

  const paymentQuery = useQuery({
    queryKey: qk.payment(id),
    queryFn: () => paymentsApi.get(id),
  });

  const reversalsQuery = useQuery({
    queryKey: ['payments', id, 'reversals'],
    queryFn: () => paymentsApi.reversals(id),
  });

  const reverseMutation = useMutation({
    mutationFn: () =>
      paymentsApi.reverse(id, {
        amountKobo: Math.round(Number(reverseAmount) * 100),
        reason: reverseReason,
      }),
    onSuccess: () => {
      toast.success('Reversal recorded.');
      setReverseOpen(false);
      setReverseAmount('');
      setReverseReason('');
      queryClient.invalidateQueries({ queryKey: qk.payment(id) });
      queryClient.invalidateQueries({ queryKey: ['payments', id, 'reversals'] });
      queryClient.invalidateQueries({ queryKey: qk.payments() });
      queryClient.invalidateQueries({ queryKey: qk.invoices() });
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Could not reverse payment.'),
  });

  if (paymentQuery.isLoading) return <LoadingPage />;
  if (paymentQuery.isError || !paymentQuery.data) {
    return <ErrorStateWithRetry onRetry={() => paymentQuery.refetch()} />;
  }

  const payment = paymentQuery.data;
  const allocations: AllocationRow[] = payment.allocations ?? [];
  const reversals: ReversalRow[] = reversalsQuery.data ?? [];
  const isReversed = payment.status === 'REVERSED';

  return (
    <div className="space-y-6">
      <PageHeader
        title={payment.receiptNo || payment.reference}
        description={`${titleCase(payment.method)} · ${formatDateTime(payment.paidAt ?? payment.createdAt)}`}
        secondaryActions={<StatusBadge status={payment.status} />}
        actions={
          <>
            <Button variant="outline" onClick={() => window.print()}>
              <Printer className="mr-2 h-4 w-4" /> Print receipt
            </Button>
            {canManage && !isReversed ? (
              <Button variant="destructive" onClick={() => setReverseOpen(true)}>
                <Undo2 className="mr-2 h-4 w-4" /> Reverse
              </Button>
            ) : null}
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <FormSection title="Payment details">
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Reference</dt>
              <dd className="font-medium">{payment.reference}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Amount</dt>
              <dd className="font-semibold tabular-nums">
                <CurrencyDisplay kobo={payment.amountKobo} />
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Method</dt>
              <dd>{titleCase(payment.method)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Date</dt>
              <dd>{formatDate(payment.paidAt ?? payment.createdAt)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Payer</dt>
              <dd>{payment.payerName ?? '—'}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Recorded by</dt>
              <dd>{payment.recordedByName ?? '—'}</dd>
            </div>
          </dl>
        </FormSection>

        <FormSection title="Invoice allocations" description="How this payment has been applied to invoices.">
          {allocations.length === 0 ? (
            <p className="rounded-lg border border-dashed px-6 py-8 text-center text-sm text-muted-foreground">
              No allocations yet. This payment is held unallocated against the student&apos;s account.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full min-w-[420px] text-sm">
                <thead>
                  <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                    <th className="px-3 py-2 font-medium">Invoice</th>
                    <th className="px-3 py-2 text-right font-medium">Amount allocated</th>
                    <th className="px-3 py-2 text-right font-medium">Date</th>
                  </tr>
                </thead>
                <tbody>
                  {allocations.map((a) => (
                    <tr key={a.id} className="border-b last:border-b-0">
                      <td className="px-3 py-2.5 font-medium">{a.invoiceNo}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        <CurrencyDisplay kobo={a.amountKobo} />
                      </td>
                      <td className="px-3 py-2.5 text-right text-muted-foreground">{formatDate(a.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {reversals.length > 0 ? (
            <div className="mt-4 space-y-2">
              <h3 className="text-sm font-semibold">Reversal history</h3>
              <ul className="space-y-2">
                {reversals.map((r) => (
                  <li key={r.id} className="rounded-md border p-3 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="font-medium tabular-nums">
                        <CurrencyDisplay kobo={r.amountKobo} />
                      </span>
                      <StatusBadge status={r.status} />
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {r.reason} · requested {formatDateTime(r.requestedAt)}
                      {r.processedAt ? ` · processed ${formatDateTime(r.processedAt)}` : ''}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </FormSection>
      </div>

      <ConfirmDialog
        open={reverseOpen}
        onClose={() => setReverseOpen(false)}
        onConfirm={() => {
          if (!reverseReason.trim()) {
            toast.error('A reversal reason is required.');
            return;
          }
          reverseMutation.mutate();
        }}
        title="Reverse payment"
        description="Reversals are permanent, audited corrections. Allocations will be adjusted and this cannot be undone. Use the audited reversal workflow — never delete records."
        confirmLabel="Record reversal"
        destructive
        loading={reverseMutation.isPending}
      >
        <div className="space-y-3">
          <Field label="Amount to reverse (₦)" required htmlFor="reverse-amount" hint="Leave the full amount to reverse everything; or a partial amount.">
            <Input
              id="reverse-amount"
              type="number"
              step="0.01"
              min="0"
              max={payment.amountKobo / 100}
              value={reverseAmount}
              onChange={(e) => setReverseAmount(e.target.value)}
            />
          </Field>
          <Field label="Reason" required htmlFor="reverse-reason">
            <Textarea
              id="reverse-reason"
              rows={2}
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
              placeholder="e.g. Duplicate entry, wrong amount…"
            />
          </Field>
        </div>
      </ConfirmDialog>

      <Button variant="outline" onClick={() => router.back()} className="print:hidden">
        Back
      </Button>
    </div>
  );
}
