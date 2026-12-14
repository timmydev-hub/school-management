'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { CalendarCheck, CheckCircle2, XCircle, Clock, ClipboardList, Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { PageHeader } from '@/components/shared/page-header';
import { DataTable, type Column } from '@/components/shared/data-table';
import { TablePagination } from '@/components/shared/table-pagination';
import { FilterBar, FilterSelect } from '@/components/shared/filter-bar';
import { StatusBadge } from '@/components/shared/status-badge';
import { StatCard } from '@/components/dashboard/stat-card';
import { Field } from '@/components/shared/field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { attendanceApi, academicsApi, type AttendanceSessionRow } from '@/lib/api/academics';
import { ApiClientError } from '@/lib/api/client';
import { qk } from '@/lib/query-keys';
import { formatDate } from '@/lib/format';

const PAGE_SIZE = 20;

const newSessionSchema = z.object({
  classId: z.string().min(1, 'Class is required'),
  termId: z.string().min(1, 'Term is required'),
  date: z.string().min(1, 'Date is required'),
});
type NewSessionForm = z.infer<typeof newSessionSchema>;

export default function AttendancePage() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [classId, setClassId] = useState('__all__');
  const [termId, setTermId] = useState('__all__');
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);

  const listQuery = useMemo(
    () => ({
      classId: classId === '__all__' ? undefined : classId,
      termId: termId === '__all__' ? undefined : termId,
      page,
      limit: PAGE_SIZE,
    }),
    [classId, termId, page],
  );

  const sessions = useQuery({
    queryKey: qk.attendanceSessions(listQuery),
    queryFn: () => attendanceApi.list(listQuery),
    placeholderData: (prev) => prev,
  });

  const sessionsList = useQuery({ queryKey: qk.sessions, queryFn: () => academicsApi.listSessions() });
  const currentSession = sessionsList.data?.find((s) => s.isCurrent);

  const classes = useQuery({
    queryKey: qk.classes(currentSession ? { sessionId: currentSession.id } : {}),
    queryFn: () => academicsApi.listClasses({ sessionId: currentSession?.id }),
    enabled: Boolean(currentSession),
  });

  const terms = useQuery({ queryKey: qk.terms(), queryFn: () => academicsApi.listTerms() });

  const selectedClassId = classId === '__all__' ? undefined : classId;
  const classSummary = useQuery({
    queryKey: ['attendance', 'class-summary', selectedClassId ?? 'all'],
    queryFn: () => attendanceApi.classSummary(selectedClassId as string),
    enabled: Boolean(selectedClassId),
  });

  const form = useForm<NewSessionForm>({
    resolver: zodResolver(newSessionSchema),
    defaultValues: { classId: '', termId: '', date: new Date().toISOString().slice(0, 10) },
  });

  const createMutation = useMutation({
    mutationFn: (v: NewSessionForm) =>
      attendanceApi.createSession({ classId: v.classId, termId: v.termId, date: v.date }),
    onSuccess: (created) => {
      toast.success('Register created');
      setCreateOpen(false);
      form.reset({ classId: '', termId: '', date: new Date().toISOString().slice(0, 10) });
      queryClient.invalidateQueries({ queryKey: ['attendance'] });
      router.push(`/staff/attendance/${created.id}`);
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Could not create the register.'),
  });

  const rows = sessions.data?.items ?? [];
  const total = sessions.data?.total ?? 0;

  const columns: Array<Column<AttendanceSessionRow>> = [
    { key: 'date', header: 'Date', render: (r) => <span className="font-medium">{formatDate(r.date)}</span> },
    { key: 'class', header: 'Class', render: (r) => r.className ?? '—' },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    {
      key: 'submittedAt',
      header: 'Submitted at',
      render: (r) =>
        r.submittedAt ? (
          <span className="tabular-nums">{new Date(r.submittedAt).toLocaleString()}</span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (r) => (
        <Button variant="ghost" size="sm" onClick={() => router.push(`/staff/attendance/${r.id}`)}>
          Open register
        </Button>
      ),
    },
  ];

  const summary = classSummary.data;

  return (
    <div>
      <PageHeader
        title="Attendance"
        description="Daily class attendance registers. Open a register to mark, submit and lock attendance."
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="mr-1.5 h-4 w-4" aria-hidden /> New register
          </Button>
        }
      />

      {selectedClassId ? (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <StatCard
            label="Present"
            value={summary?.PRESENT ?? 0}
            icon={CheckCircle2}
            tone="success"
            loading={classSummary.isLoading}
          />
          <StatCard
            label="Absent"
            value={summary?.ABSENT ?? 0}
            icon={XCircle}
            tone="destructive"
            loading={classSummary.isLoading}
          />
          <StatCard
            label="Late"
            value={summary?.LATE ?? 0}
            icon={Clock}
            tone="warning"
            loading={classSummary.isLoading}
          />
          <StatCard
            label="Excused"
            value={summary?.EXCUSED ?? 0}
            icon={ClipboardList}
            loading={classSummary.isLoading}
          />
          <StatCard
            label="Registers"
            value={summary?.registers ?? 0}
            icon={CalendarCheck}
            loading={classSummary.isLoading}
          />
        </div>
      ) : null}

      <FilterBar className="mb-4">
        <FilterSelect
          label="Class"
          value={classId}
          onChange={(v) => {
            setClassId(v);
            setPage(1);
          }}
          options={(classes.data ?? []).map((c) => ({ label: `${c.levelName} ${c.arm}`.trim(), value: c.id }))}
        />
        <FilterSelect
          label="Term"
          value={termId}
          onChange={(v) => {
            setTermId(v);
            setPage(1);
          }}
          options={(terms.data ?? []).map((t) => ({ label: t.name, value: t.id }))}
        />
      </FilterBar>

      <div className="rounded-lg border bg-card">
        <DataTable
          columns={columns}
          rows={rows}
          loading={sessions.isLoading}
          error={sessions.isError ? 'Unable to load attendance registers.' : null}
          onRetry={() => sessions.refetch()}
          getRowKey={(r) => r.id}
          emptyTitle="No registers found"
          emptyDescription="No attendance registers match the current filters. Create a new register to start marking attendance."
          emptyAction={{ label: 'New register', onClick: () => setCreateOpen(true) }}
        />
        <div className="border-t px-4 py-3">
          <TablePagination
            page={page}
            totalPages={sessions.data?.totalPages ?? 1}
            total={total}
            onPageChange={setPage}
          />
        </div>
      </div>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New attendance register</DialogTitle>
          </DialogHeader>
          <form id="new-attendance-session-form" className="space-y-4" onSubmit={form.handleSubmit((v) => createMutation.mutate(v))}>
            <Field label="Class" required error={form.formState.errors.classId?.message}>
              <select
                className="h-9 w-full rounded-md border bg-background px-3 text-sm"
                {...form.register('classId')}
              >
                <option value="">Select class…</option>
                {(classes.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {`${c.levelName} ${c.arm}`.trim()}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Term" required error={form.formState.errors.termId?.message}>
              <select
                className="h-9 w-full rounded-md border bg-background px-3 text-sm"
                {...form.register('termId')}
              >
                <option value="">Select term…</option>
                {(terms.data ?? []).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Date" required error={form.formState.errors.date?.message}>
              <Input type="date" {...form.register('date')} />
            </Field>
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="new-attendance-session-form" disabled={createMutation.isPending}>
              {createMutation.isPending ? 'Creating…' : 'Create register'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
