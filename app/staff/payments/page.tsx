'use client';

import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Wallet, Plus } from 'lucide-react';

import { PageHeader } from '@/components/shared/page-header';
import { DataTable, type Column } from '@/components/shared/data-table';
import { FilterBar, FilterSelect } from '@/components/shared/filter-bar';
import { StatusBadge } from '@/components/shared/status-badge';
import { StatCard } from '@/components/dashboard/stat-card';
import { TablePagination } from '@/components/shared/table-pagination';
import { LoadingPage } from '@/components/shared/states';
import { CurrencyDisplay } from '@/components/shared/currency-display';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/components/auth-provider';
import { paymentsApi } from '@/lib/api';
import type { PaymentRow } from '@/lib/api/types';
import { qk } from '@/lib/query-keys';
import { formatDate, titleCase } from '@/lib/format';

const PAGE_SIZE = 20;

export default function PaymentsPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission(['payments.manage', 'students.finances.read_all']);
  const router = useRouter();

  const [methodFilter, setMethodFilter] = useState('__all__');
  const [statusFilter, setStatusFilter] = useState('__all__');
  const [page, setPage] = useState(1);

  const method = methodFilter === '__all__' ? undefined : methodFilter;
  const status = statusFilter === '__all__' ? undefined : statusFilter;

  const paymentsQuery = useQuery({
    queryKey: qk.payments({ method, status, page }),
    queryFn: () => paymentsApi.list({ method, status, page, limit: PAGE_SIZE }),
  });

  const summary = useMemo(() => {
    const items = paymentsQuery.data?.items ?? [];
    const todayStr = new Date().toDateString();
    return {
      today: items
        .filter((p) => p.status === 'SUCCESS' && p.paidAt && new Date(p.paidAt).toDateString() === todayStr)
        .reduce((a, p) => a + p.amountKobo, 0),
      cash: items.filter((p) => p.method === 'CASH' && p.status === 'SUCCESS').reduce((a, p) => a + p.amountKobo, 0),
      transfer: items.filter((p) => p.method === 'BANK_TRANSFER' && p.status === 'SUCCESS').reduce((a, p) => a + p.amountKobo, 0),
      paystack: items.filter((p) => p.method === 'PAYSTACK' && p.status === 'SUCCESS').reduce((a, p) => a + p.amountKobo, 0),
    };
  }, [paymentsQuery.data]);

  const columns: Array<Column<PaymentRow>> = useMemo(
    () => [
      {
        key: 'reference',
        header: 'Reference',
        render: (r) => (
          <Link href={`/staff/payments/${r.id}`} className="font-medium text-primary hover:underline">
            {r.receiptNo || r.reference}
          </Link>
        ),
      },
      { key: 'payer', header: 'Payer', render: (r) => r.payerName ?? '—' },
      { key: 'date', header: 'Date', render: (r) => formatDate(r.paidAt ?? r.createdAt) },
      { key: 'amount', header: 'Amount', align: 'right', render: (r) => <CurrencyDisplay kobo={r.amountKobo} /> },
      { key: 'method', header: 'Method', render: (r) => titleCase(r.method) },
      { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
      { key: 'recordedBy', header: 'Recorded by', render: (r) => r.recordedByName ?? '—' },
    ],
    [],
  );

  if (!canManage) return <LoadingPage />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payments"
        description="All recorded payments: cash, bank transfer and Paystack."
        actions={
          hasPermission('payments.manage') ? (
            <Button onClick={() => router.push('/staff/payments/new')}>
              <Plus className="mr-2 h-4 w-4" /> Record payment
            </Button>
          ) : undefined
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Collected today (this page)" value={<CurrencyDisplay kobo={summary.today} />} icon={Wallet} tone="success" loading={paymentsQuery.isLoading} />
        <StatCard label="Cash (this page)" value={<CurrencyDisplay kobo={summary.cash} />} icon={Wallet} loading={paymentsQuery.isLoading} />
        <StatCard label="Bank transfer (this page)" value={<CurrencyDisplay kobo={summary.transfer} />} icon={Wallet} loading={paymentsQuery.isLoading} />
        <StatCard label="Paystack (this page)" value={<CurrencyDisplay kobo={summary.paystack} />} icon={Wallet} loading={paymentsQuery.isLoading} />
      </div>

      <FilterBar>
        <FilterSelect
          label="Method"
          value={methodFilter}
          onChange={(v) => {
            setMethodFilter(v);
            setPage(1);
          }}
          options={[
            { label: 'Cash', value: 'CASH' },
            { label: 'Bank transfer', value: 'BANK_TRANSFER' },
            { label: 'Paystack', value: 'PAYSTACK' },
          ]}
        />
        <FilterSelect
          label="Status"
          value={statusFilter}
          onChange={(v) => {
            setStatusFilter(v);
            setPage(1);
          }}
          options={[
            { label: 'Success', value: 'SUCCESS' },
            { label: 'Pending', value: 'PENDING' },
            { label: 'Failed', value: 'FAILED' },
            { label: 'Reversed', value: 'REVERSED' },
            { label: 'Partially reversed', value: 'PARTIALLY_REVERSED' },
          ]}
        />
      </FilterBar>

      <div className="rounded-lg border bg-card">
        <DataTable
          columns={columns}
          rows={paymentsQuery.data?.items}
          loading={paymentsQuery.isLoading}
          error={paymentsQuery.isError ? 'Could not load payments.' : null}
          onRetry={paymentsQuery.isError ? () => paymentsQuery.refetch() : undefined}
          getRowKey={(r) => r.id}
          emptyTitle="No payments found"
          emptyDescription="Recorded payments will appear here."
        />
        <TablePagination
          page={paymentsQuery.data?.page ?? 1}
          totalPages={paymentsQuery.data?.totalPages ?? 1}
          total={paymentsQuery.data?.total}
          onPageChange={setPage}
        />
      </div>
    </div>
  );
}
