'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Plus, Wallet } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';

import { PageHeader } from '@/components/shared/page-header';
import { DataTable, type Column } from '@/components/shared/data-table';
import { FilterBar, FilterSelect } from '@/components/shared/filter-bar';
import { StatusBadge } from '@/components/shared/status-badge';
import { StatCard } from '@/components/dashboard/stat-card';
import { ErrorStateWithRetry, LoadingPage } from '@/components/shared/states';
import { CurrencyDisplay } from '@/components/shared/currency-display';
import { Field } from '@/components/shared/field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useAuth } from '@/components/auth-provider';
import { expensesApi, type ExpenseRow } from '@/lib/api/resources';
import { ApiClientError } from '@/lib/api/client';
import { qk } from '@/lib/query-keys';

const createSchema = z.object({
  description: z.string().min(3, 'Describe the expense'),
  vendor: z.string().optional(),
  categoryId: z.string().min(1, 'Category is required'),
  amountNaira: z
    .string()
    .min(1, 'Amount is required')
    .refine((v) => !Number.isNaN(Number(v)) && Number(v) > 0, 'Enter a valid amount'),
  expenseDate: z.string().min(1, 'Date is required'),
  method: z.string().optional(),
  reference: z.string().optional(),
});
type CreateForm = z.infer<typeof createSchema>;

export default function ExpensesPage() {
  const { hasPermission, me } = useAuth();
  const canManage = hasPermission('expenses.manage');
  const router = useRouter();
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState('__all__');
  const [createOpen, setCreateOpen] = useState(false);

  const expensesQuery = useQuery({
    queryKey: qk.expenses({ status: statusFilter === '__all__' ? undefined : statusFilter }),
    queryFn: () => expensesApi.list({ status: statusFilter === '__all__' ? undefined : statusFilter }),
  });

  const categoriesQuery = useQuery({ queryKey: qk.expenseCategories, queryFn: () => expensesApi.categories() });

  const form = useForm<CreateForm>({
    resolver: zodResolver(createSchema),
    defaultValues: { description: '', vendor: '', categoryId: '', amountNaira: '', expenseDate: new Date().toISOString().slice(0, 10), method: '', reference: '' },
  });

  const createMutation = useMutation({
    mutationFn: (values: CreateForm) =>
      expensesApi.create({
        description: values.description,
        vendor: values.vendor || undefined,
        categoryId: values.categoryId,
        amountKobo: Math.round(Number(values.amountNaira) * 100),
        expenseDate: values.expenseDate,
        method: values.method || undefined,
        reference: values.reference || undefined,
      }),
    onSuccess: (created) => {
      toast.success('Expense saved as draft. Submit it for approval when ready.');
      setCreateOpen(false);
      form.reset();
      queryClient.invalidateQueries({ queryKey: qk.expenses() });
      router.push(`/staff/expenses/${created.id}`);
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Could not create expense.'),
  });

  const summary = useMemo(() => {
    const items = expensesQuery.data ?? [];
    const sum = (s: string) => items.filter((e) => e.status === s).reduce((a, e) => a + e.amountKobo, 0);
    return {
      total: items.filter((e) => e.status !== 'REJECTED').reduce((a, e) => a + e.amountKobo, 0),
      pending: sum('PENDING_APPROVAL'),
      approved: sum('APPROVED'),
      paid: sum('PAID'),
    };
  }, [expensesQuery.data]);

  const columns: Array<Column<ExpenseRow>> = useMemo(
    () => [
      {
        key: 'description',
        header: 'Expense',
        render: (r) => (
          <Link href={`/staff/expenses/${r.id}`} className="font-medium text-primary hover:underline">
            {r.description}
          </Link>
        ),
      },
      { key: 'vendor', header: 'Vendor', render: (r) => r.vendor ?? '—' },
      { key: 'category', header: 'Category', render: (r) => r.categoryName ?? '—' },
      { key: 'amount', header: 'Amount', align: 'right', render: (r) => <CurrencyDisplay kobo={r.amountKobo} /> },
      { key: 'date', header: 'Date', render: (r) => r.expenseDate },
      { key: 'submittedBy', header: 'Submitted by', render: (r) => r.submittedByName ?? '—' },
      { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    ],
    [],
  );

  if (expensesQuery.isLoading || categoriesQuery.isLoading) return <LoadingPage />;
  if (expensesQuery.isError) return <ErrorStateWithRetry onRetry={() => expensesQuery.refetch()} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Expenses"
        description="School spending with an audited approval workflow: draft, submit, approve, pay."
        actions={
          canManage ? (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="mr-2 h-4 w-4" /> New expense
            </Button>
          ) : undefined
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total expenses" value={<CurrencyDisplay kobo={summary.total} />} icon={Wallet} loading={expensesQuery.isLoading} />
        <StatCard label="Pending approval" value={<CurrencyDisplay kobo={summary.pending} />} icon={Wallet} tone="warning" loading={expensesQuery.isLoading} />
        <StatCard label="Approved" value={<CurrencyDisplay kobo={summary.approved} />} icon={Wallet} loading={expensesQuery.isLoading} />
        <StatCard label="Paid" value={<CurrencyDisplay kobo={summary.paid} />} icon={Wallet} tone="success" loading={expensesQuery.isLoading} />
      </div>

      <FilterBar>
        <FilterSelect
          label="Status"
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { label: 'Draft', value: 'DRAFT' },
            { label: 'Pending approval', value: 'PENDING_APPROVAL' },
            { label: 'Approved', value: 'APPROVED' },
            { label: 'Rejected', value: 'REJECTED' },
            { label: 'Paid', value: 'PAID' },
          ]}
        />
      </FilterBar>

      <div className="rounded-lg border bg-card">
        <DataTable
          columns={columns}
          rows={expensesQuery.data}
          getRowKey={(r) => r.id}
          emptyTitle="No expenses found"
          emptyDescription="Record school spending and submit it for approval."
          emptyAction={canManage ? { label: 'New expense', onClick: () => setCreateOpen(true) } : undefined}
        />
      </div>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>New expense</DialogTitle>
          </DialogHeader>
          <form
            id="new-expense"
            onSubmit={form.handleSubmit((values) => createMutation.mutate(values))}
            className="space-y-4"
          >
            <Field label="Description" required error={form.formState.errors.description?.message} htmlFor="exp-desc">
              <Input id="exp-desc" placeholder="e.g. Science lab equipment" {...form.register('description')} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Category" required error={form.formState.errors.categoryId?.message} htmlFor="exp-cat">
                <select
                  id="exp-cat"
                  {...form.register('categoryId')}
                  className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
                >
                  <option value="">Select category…</option>
                  {(categoriesQuery.data ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Amount (₦)" required error={form.formState.errors.amountNaira?.message} htmlFor="exp-amount">
                <Input id="exp-amount" type="number" step="0.01" min="0" {...form.register('amountNaira')} />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Vendor" htmlFor="exp-vendor">
                <Input id="exp-vendor" {...form.register('vendor')} />
              </Field>
              <Field label="Date" required error={form.formState.errors.expenseDate?.message} htmlFor="exp-date">
                <Input id="exp-date" type="date" {...form.register('expenseDate')} />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Payment method" htmlFor="exp-method" hint="e.g. cash, transfer — optional">
                <Input id="exp-method" {...form.register('method')} />
              </Field>
              <Field label="Reference" htmlFor="exp-ref">
                <Input id="exp-ref" {...form.register('reference')} />
              </Field>
            </div>
          </form>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="new-expense" disabled={createMutation.isPending}>
              {createMutation.isPending ? 'Saving…' : 'Save draft'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
