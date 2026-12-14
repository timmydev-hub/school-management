'use client';

import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FileText, Plus } from 'lucide-react';

import { PageHeader } from '@/components/shared/page-header';
import { DataTable, type Column } from '@/components/shared/data-table';
import { FilterBar, FilterSelect } from '@/components/shared/filter-bar';
import { SearchInput } from '@/components/shared/search-input';
import { StatusBadge } from '@/components/shared/status-badge';
import { StatCard } from '@/components/dashboard/stat-card';
import { TablePagination } from '@/components/shared/table-pagination';
import { ErrorStateWithRetry, LoadingPage } from '@/components/shared/states';
import { CurrencyDisplay } from '@/components/shared/currency-display';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/components/auth-provider';
import { academicsApi } from '@/lib/api/academics';
import { invoicesApi } from '@/lib/api/resources';
import type { InvoiceRow } from '@/lib/api/types';
import { qk } from '@/lib/query-keys';
import { formatDate } from '@/lib/format';
const PAGE_SIZE = 20;

export default function InvoicesPage() {
  const { hasPermission } = useAuth();
  const canGenerate = hasPermission('invoices.generate');
  const router = useRouter();

  const [statusFilter, setStatusFilter] = useState('__all__');
  const [termFilter, setTermFilter] = useState('__all__');
  const [page, setPage] = useState(1);

  const sessionsQuery = useQuery({ queryKey: qk.sessions, queryFn: () => academicsApi.listSessions() });
  const currentSession = sessionsQuery.data?.find((s) => s.isCurrent) ?? sessionsQuery.data?.[0];
  const termsQuery = useQuery({
    queryKey: qk.terms(currentSession?.id),
    queryFn: () => academicsApi.listTerms(currentSession?.id),
    enabled: Boolean(currentSession?.id),
  });

  const termId = termFilter === '__all__' ? undefined : termFilter;
  const status = statusFilter === '__all__' ? undefined : statusFilter;

  const invoicesQuery = useQuery({
    queryKey: qk.invoices({ status, termId, page }),
    queryFn: () => invoicesApi.list({ status, termId, page, limit: PAGE_SIZE }),
  });

  const summary = useMemo(() => {
    const items: InvoiceRow[] = invoicesQuery.data?.items ?? [];
    const sum = (fn: (inv: (typeof items)[number]) => boolean) => items.filter(fn).length;
    return {
      total: invoicesQuery.data?.total ?? 0,
      paid: sum((i) => i.status === 'PAID'),
      partPaid: sum((i) => i.status === 'PART_PAID'),
      outstanding: sum((i) => i.status === 'UNPAID') + sum((i) => i.status === 'PART_PAID'),
      outstandingKobo: items
        .filter((i) => i.status !== 'PAID')
        .reduce((acc, i) => acc + (i.balanceKobo ?? i.chargedKobo - i.allocatedKobo), 0),
    };
  }, [invoicesQuery.data]);

  const columns: Array<Column<InvoiceRow>> = useMemo(
    () => [
      {
        key: 'invoiceNo',
        header: 'Invoice',
        render: (r) => (
          <Link href={`/staff/invoices/${r.id}`} className="font-medium text-primary hover:underline">
            {r.invoiceNo}
          </Link>
        ),
      },
      {
        key: 'student',
        header: 'Student',
        render: (r) => (
          <div>
            <span className="font-medium">{r.studentName ?? '—'}</span>
            <span className="block text-xs text-muted-foreground">{r.regNo ?? ''}</span>
          </div>
        ),
      },
      { key: 'class', header: 'Class', render: (r) => r.classLevelName ?? r.className ?? '—' },
      { key: 'term', header: 'Term', render: (r) => r.termName ?? '—' },
      { key: 'session', header: 'Session', render: (r) => r.sessionName ?? '—' },
      { key: 'total', header: 'Total', align: 'right', render: (r) => <CurrencyDisplay kobo={r.chargedKobo} /> },
      { key: 'paid', header: 'Paid', align: 'right', render: (r) => <CurrencyDisplay kobo={r.allocatedKobo} /> },
      { key: 'balance', header: 'Balance', align: 'right', render: (r) => <CurrencyDisplay kobo={r.balanceKobo ?? r.chargedKobo - r.allocatedKobo} /> },
      { key: 'due', header: 'Due date', render: (r) => formatDate(r.dueDate) },
      { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    ],
    [],
  );

  if (sessionsQuery.isLoading || termsQuery.isLoading) return <LoadingPage />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Invoices"
        description="Student invoices generated from published fee structures."
        actions={
          canGenerate ? (
            <Button onClick={() => router.push('/staff/invoices/generate')}>
              <Plus className="mr-2 h-4 w-4" /> Generate invoices
            </Button>
          ) : undefined
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Invoices this page" value={summary.total} icon={FileText} loading={invoicesQuery.isLoading} />
        <StatCard label="Paid" value={summary.paid} icon={FileText} tone="success" loading={invoicesQuery.isLoading} />
        <StatCard label="Part-paid" value={summary.partPaid} icon={FileText} tone="warning" loading={invoicesQuery.isLoading} />
        <StatCard
          label="Outstanding (this page)"
          value={<CurrencyDisplay kobo={summary.outstandingKobo} />}
          icon={FileText}
          tone="destructive"
          loading={invoicesQuery.isLoading}
        />
      </div>

      <FilterBar>
        <FilterSelect
          label="Term"
          value={termFilter}
          onChange={(v) => {
            setTermFilter(v);
            setPage(1);
          }}
          options={(termsQuery.data ?? []).map((t) => ({ label: t.name, value: t.id }))}
        />
        <FilterSelect
          label="Status"
          value={statusFilter}
          onChange={(v) => {
            setStatusFilter(v);
            setPage(1);
          }}
          options={[
            { label: 'Unpaid', value: 'UNPAID' },
            { label: 'Part paid', value: 'PART_PAID' },
            { label: 'Paid', value: 'PAID' },
          ]}
        />
      </FilterBar>

      <div className="rounded-lg border bg-card">
        <DataTable
          columns={columns}
          rows={invoicesQuery.data?.items}
          loading={invoicesQuery.isLoading}
          error={invoicesQuery.isError ? 'Could not load invoices.' : null}
          onRetry={invoicesQuery.isError ? () => invoicesQuery.refetch() : undefined}
          getRowKey={(r) => r.id}
          emptyTitle="No invoices found"
          emptyDescription="Invoices are generated from published fee structures."
          emptyAction={
            canGenerate ? { label: 'Generate invoices', href: '/staff/invoices/generate' } : undefined
          }
        />
        <TablePagination
          page={invoicesQuery.data?.page ?? 1}
          totalPages={invoicesQuery.data?.totalPages ?? 1}
          total={invoicesQuery.data?.total}
          onPageChange={setPage}
        />
      </div>
    </div>
  );
}
