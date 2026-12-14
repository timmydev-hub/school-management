'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Wallet } from 'lucide-react';

import { PageHeader } from '@/components/shared/page-header';
import { FormSection } from '@/components/shared/form-section';
import { Field } from '@/components/shared/field';
import { LoadingPage } from '@/components/shared/states';
import { CurrencyDisplay } from '@/components/shared/currency-display';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/components/auth-provider';
import { studentsApi, type StudentRow } from '@/lib/api';
import { invoicesApi, paymentsApi } from '@/lib/api/resources';
import type { InvoiceRow } from '@/lib/api/types';
import { ApiClientError } from '@/lib/api/client';
import { qk } from '@/lib/query-keys';
import { titleCase } from '@/lib/format';

interface AllocationDraft {
  invoiceId: string;
  amountNaira: string;
}

export default function RecordPaymentPage() {
  const { hasPermission } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const canRecord = hasPermission('payments.manage');

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [studentId, setStudentId] = useState('');
  const [method, setMethod] = useState('CASH');
  const [amountNaira, setAmountNaira] = useState('');
  const [paidAt, setPaidAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [allocations, setAllocations] = useState<Record<string, string>>({});

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  const studentsQuery = useQuery({
    queryKey: qk.students({ search: debouncedSearch, limit: 10 }),
    queryFn: () => studentsApi.list({ search: debouncedSearch, limit: 10 }),
    enabled: canRecord && debouncedSearch.trim().length >= 2,
  });

  const invoicesQuery = useQuery({
    queryKey: qk.studentInvoices(studentId),
    queryFn: () => invoicesApi.studentInvoices(studentId),
    enabled: Boolean(studentId),
  });

  const outstanding: InvoiceRow[] = useMemo(
    () =>
      (invoicesQuery.data ?? []).filter((inv) => {
        const balance = inv.balanceKobo ?? inv.chargedKobo - inv.allocatedKobo;
        return inv.status !== 'PAID' && balance > 0;
      }),
    [invoicesQuery.data],
  );

  const amountKobo = Math.round(Number(amountNaira || 0) * 100);
  const totalAllocatedKobo = Object.entries(allocations).reduce(
    (sum, [, naira]) => sum + Math.round(Number(naira || 0) * 100),
    0,
  );
  const unallocated = amountKobo - totalAllocatedKobo;

  const allocationError = useMemo(() => {
    if (!amountNaira) return null;
    if (unallocated < 0) return 'Allocated amount exceeds the payment amount.';
    if (totalAllocatedKobo > 0 && unallocated > 0 && method !== 'PAYSTACK')
      return `${unallocated / 100 > 0 ? '₦' : ''}${(unallocated / 100).toLocaleString()} remains unallocated. Allocate the full amount or record it as unallocated (advance) only if the school allows it.`;
    return null;
  }, [amountNaira, unallocated, totalAllocatedKobo, method]);

  const recordMutation = useMutation({
    mutationFn: () => {
      const allocationList = Object.entries(allocations)
        .map(([invId, naira]) => ({ invoiceId: invId, amountKobo: Math.round(Number(naira || 0) * 100) }))
        .filter((a) => a.amountKobo > 0);
      return paymentsApi.record({
        studentId,
        method,
        amountKobo,
        paidAt,
        reference: reference || undefined,
        notes: notes || undefined,
        allocations: allocationList.length > 0 ? allocationList : undefined,
      });
    },
    onSuccess: (payment) => {
      toast.success('Payment recorded.');
      queryClient.invalidateQueries({ queryKey: qk.payments() });
      queryClient.invalidateQueries({ queryKey: qk.invoices() });
      queryClient.invalidateQueries({ queryKey: qk.studentFinance(studentId) });
      queryClient.invalidateQueries({ queryKey: qk.studentInvoices(studentId) });
      router.push(`/staff/payments/${payment.id}`);
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Could not record payment.'),
  });

  if (!canRecord) return <LoadingPage />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Record payment"
        description="Record a cash, bank transfer or Paystack payment and allocate it to one or more invoices."
        secondaryActions={
          <Button variant="outline" onClick={() => router.push('/staff/payments')}>
            Back to payments
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-5">
          <FormSection title="Payer" description="Search for the paying student by name or registration number.">
            <Field label="Student" required htmlFor="payer-search">
              <Input
                id="payer-search"
                placeholder="Type at least 2 characters…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                autoComplete="off"
              />
            </Field>
            {debouncedSearch.trim().length >= 2 && studentsQuery.isLoading ? (
              <p className="text-xs text-muted-foreground">Searching…</p>
            ) : null}
            {debouncedSearch.trim().length >= 2 && (studentsQuery.data?.items.length ?? 0) > 0 ? (
              <ul className="divide-y rounded-md border">
                {studentsQuery.data!.items.map((s: StudentRow) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      className={`w-full px-3 py-2 text-left text-sm hover:bg-muted/60 ${studentId === s.id ? 'bg-primary/5 font-medium' : ''}`}
                      onClick={() => {
                        setStudentId(s.id);
                        setSearch(`${s.firstName} ${s.lastName}`);
                        setAllocations({});
                      }}
                    >
                      {s.firstName} {s.lastName}
                      <span className="ml-2 text-xs text-muted-foreground">{s.regNo}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </FormSection>

          <FormSection title="Payment details">
            <Field label="Payment method" required htmlFor="pay-method">
              <select
                id="pay-method"
                value={method}
                onChange={(e) => setMethod(e.target.value)}
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
              >
                <option value="CASH">Cash</option>
                <option value="BANK_TRANSFER">Bank transfer</option>
                <option value="PAYSTACK">Paystack</option>
              </select>
            </Field>
            <Field label="Amount (₦)" required error={amountNaira && Number(amountNaira) <= 0 ? 'Enter an amount greater than zero.' : undefined} htmlFor="pay-amount">
              <Input id="pay-amount" type="number" step="0.01" min="0" value={amountNaira} onChange={(e) => setAmountNaira(e.target.value)} placeholder="0.00" />
            </Field>
            <Field label="Payment date" required htmlFor="pay-date">
              <Input id="pay-date" type="date" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} />
            </Field>
            <Field label="Payment reference" hint="Bank transfer reference or receipt number, if any." htmlFor="pay-ref">
              <Input id="pay-ref" value={reference} onChange={(e) => setReference(e.target.value)} />
            </Field>
            <Field label="Notes" htmlFor="pay-notes">
              <Textarea id="pay-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
            </Field>
          </FormSection>
        </div>

        <FormSection
          title="Allocation"
          description="Split the payment across outstanding invoices. Totals are validated by the backend."
        >
          {!studentId ? (
            <p className="rounded-lg border border-dashed px-6 py-10 text-center text-sm text-muted-foreground">
              Select a student to see their outstanding invoices.
            </p>
          ) : invoicesQuery.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading invoices…</p>
          ) : outstanding.length === 0 ? (
            <p className="rounded-lg border border-dashed px-6 py-10 text-center text-sm text-muted-foreground">
              <Wallet className="mx-auto mb-2 h-6 w-6" aria-hidden />
              No outstanding invoices for this student. You can still record the payment as unallocated.
            </p>
          ) : (
            <div className="space-y-3">
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full min-w-[520px] text-sm">
                  <thead>
                    <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                      <th className="px-3 py-2 font-medium">Invoice</th>
                      <th className="px-3 py-2 text-right font-medium">Outstanding</th>
                      <th className="px-3 py-2 text-right font-medium">Allocation (₦)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {outstanding.map((inv) => {
                      const balance = inv.balanceKobo ?? inv.chargedKobo - inv.allocatedKobo;
                      return (
                        <tr key={inv.id} className="border-b last:border-b-0">
                          <td className="px-3 py-2.5">
                            <span className="font-medium">{inv.invoiceNo}</span>
                            <span className="block text-xs text-muted-foreground">
                              {inv.termName ?? ''} {inv.sessionName ? `· ${inv.sessionName}` : ''}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            <CurrencyDisplay kobo={balance} />
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <Input
                              type="number"
                              step="0.01"
                              min="0"
                              className="ml-auto h-8 w-32 text-right"
                              aria-label={`Allocation for ${inv.invoiceNo}`}
                              value={allocations[inv.id] ?? ''}
                              onChange={(e) => setAllocations((prev) => ({ ...prev, [inv.id]: e.target.value }))}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <dl className="space-y-1 rounded-md border bg-muted/30 p-3 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Payment amount</dt>
                  <dd className="tabular-nums font-medium">
                    <CurrencyDisplay kobo={amountKobo} />
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Total allocated</dt>
                  <dd className="tabular-nums font-medium">
                    <CurrencyDisplay kobo={totalAllocatedKobo} />
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Remaining unallocated</dt>
                  <dd className={`tabular-nums font-medium ${unallocated < 0 ? 'text-destructive' : ''}`}>
                    <CurrencyDisplay kobo={unallocated} />
                  </dd>
                </div>
              </dl>

              {allocationError ? (
                <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs font-medium text-destructive">
                  {allocationError}
                </p>
              ) : null}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => router.push('/staff/payments')}>
              Cancel
            </Button>
            <Button
              onClick={() => recordMutation.mutate()}
              disabled={
                recordMutation.isPending ||
                !studentId ||
                !amountNaira ||
                Number(amountNaira) <= 0 ||
                !paidAt ||
                unallocated < 0
              }
            >
              {recordMutation.isPending ? 'Recording…' : 'Record payment'}
            </Button>
          </div>
        </FormSection>
      </div>
    </div>
  );
}
