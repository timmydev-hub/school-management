'use client';

import { useQuery } from '@tanstack/react-query';
import { useParams, useRouter } from 'next/navigation';
import { Printer } from 'lucide-react';

import { PageHeader } from '@/components/shared/page-header';
import { StatusBadge } from '@/components/shared/status-badge';
import { ErrorStateWithRetry, LoadingPage } from '@/components/shared/states';
import { CurrencyDisplay } from '@/components/shared/currency-display';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { invoicesApi } from '@/lib/api/resources';
import { qk } from '@/lib/query-keys';
import { formatDate, formatDateTime } from '@/lib/format';

export default function InvoiceDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const router = useRouter();

  const invoiceQuery = useQuery({
    queryKey: qk.invoice(id),
    queryFn: () => invoicesApi.get(id),
  });

  if (invoiceQuery.isLoading) return <LoadingPage />;
  if (invoiceQuery.isError || !invoiceQuery.data) {
    return <ErrorStateWithRetry onRetry={() => invoiceQuery.refetch()} />;
  }

  const inv = invoiceQuery.data;
  const balance = inv.balanceKobo ?? inv.chargedKobo - inv.allocatedKobo;

  return (
    <div className="space-y-6">
      <PageHeader
        title={inv.invoiceNo}
        description={`${inv.studentName ?? ''} · ${inv.regNo ?? ''} · ${inv.sessionName ?? ''} · ${inv.termName ?? ''}`}
        secondaryActions={<StatusBadge status={inv.status} />}
        actions={
          <Button variant="outline" onClick={() => window.print()}>
            <Printer className="mr-2 h-4 w-4" /> Print
          </Button>
        }
        className="print:mb-2"
      />

      <div className="rounded-lg border bg-card p-6 print:shadow-none">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Invoice</p>
            <p className="text-xl font-semibold">{inv.invoiceNo}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Generated {formatDateTime(inv.generatedAt)}
              {inv.dueDate ? ` · Due ${formatDate(inv.dueDate)}` : ''}
            </p>
          </div>
          <div className="text-left sm:text-right">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Billed to</p>
            <p className="font-medium">{inv.studentName ?? '—'}</p>
            <p className="text-sm text-muted-foreground">{inv.regNo ?? ''}</p>
            <p className="text-sm text-muted-foreground">
              {inv.classLevelName ?? inv.className ?? ''}
              {inv.sessionName ? ` · ${inv.sessionName}` : ''}
              {inv.termName ? ` · ${inv.termName}` : ''}
            </p>
          </div>
        </div>

        <Separator className="my-5" />

        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="py-2 pr-3 font-medium">Description</th>
                <th className="px-3 py-2 font-medium">Type</th>
                <th className="py-2 pl-3 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody>
              {(inv.lines ?? []).map((line) => (
                <tr key={line.id} className="border-b last:border-b-0">
                  <td className="py-2.5 pr-3">{line.description}</td>
                  <td className="px-3 py-2.5 text-xs">
                    {line.isOptional ? (
                      <span className="rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-800">Optional</span>
                    ) : (
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-800">Required</span>
                    )}
                  </td>
                  <td className="py-2.5 pl-3 text-right tabular-nums">
                    <CurrencyDisplay kobo={line.amountKobo} />
                  </td>
                </tr>
              ))}
              {(inv.lines ?? []).length === 0 ? (
                <tr>
                  <td colSpan={3} className="py-6 text-center text-muted-foreground">
                    No lines recorded on this invoice.
                  </td>
                </tr>
              ) : null}
            </tbody>
            <tfoot>
              <tr className="border-t">
                <td className="py-2 font-medium" colSpan={2}>
                  Total
                </td>
                <td className="py-2 text-right font-semibold tabular-nums">
                  <CurrencyDisplay kobo={inv.chargedKobo} />
                </td>
              </tr>
              <tr>
                <td className="py-2 font-medium" colSpan={2}>
                  Amount paid
                </td>
                <td className="py-2 text-right font-medium tabular-nums">
                  <CurrencyDisplay kobo={inv.allocatedKobo} />
                </td>
              </tr>
              <tr className="text-base">
                <td className="py-2 font-semibold" colSpan={2}>
                  Outstanding balance
                </td>
                <td className="py-2 text-right font-semibold tabular-nums">
                  <CurrencyDisplay kobo={balance} />
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        <p className="mt-6 text-xs text-muted-foreground">
          Payments are recorded and allocated by the school bursar. This invoice reflects the school&apos;s records; partial
          payments are shown against the outstanding balance.
        </p>
      </div>

      <Button variant="outline" onClick={() => router.back()} className="print:hidden">
        Back
      </Button>
    </div>
  );
}
