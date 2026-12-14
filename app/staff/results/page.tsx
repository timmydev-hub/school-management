'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Plus } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/shared/page-header';
import { FilterBar, FilterSelect } from '@/components/shared/filter-bar';
import { DataTable, type Column } from '@/components/shared/data-table';
import { ErrorStateWithRetry, LoadingCards } from '@/components/shared/states';
import { StatusBadge } from '@/components/shared/status-badge';
import { StatCard } from '@/components/dashboard/stat-card';
import { useAuth } from '@/components/auth-provider';
import { academicsApi, gradingApi } from '@/lib/api/academics';
import { resultsApi, type ResultSheetRow } from '@/lib/api/resources';
import { qk } from '@/lib/query-keys';
import { titleCase } from '@/lib/format';

const ALL = '__all__';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Render only scalar fields that actually exist on the summary payload. */
function SummaryStats({ summary }: { summary: Record<string, unknown> }) {
  const scalarEntries = Object.entries(summary).filter(
    ([, v]) => ['string', 'number', 'boolean'].includes(typeof v) && v !== null,
  );

  if (scalarEntries.length === 0) return null;

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {scalarEntries.slice(0, 8).map(([key, value]) => (
        <StatCard key={key} label={titleCase(key)} value={String(value)} />
      ))}
    </div>
  );
}

export default function ResultsPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();

  const [sessionId, setSessionId] = useState<string>(ALL);
  const [termId, setTermId] = useState<string>(ALL);
  const [classId, setClassId] = useState<string>(ALL);
  const [status, setStatus] = useState<string>(ALL);

  // New sheet dialog state
  const [createOpen, setCreateOpen] = useState(false);
  const [newClassId, setNewClassId] = useState('');
  const [newSubjectId, setNewSubjectId] = useState('');
  const [newSchemeId, setNewSchemeId] = useState('');
  const [subjectSearch, setSubjectSearch] = useState('');

  const canEnter = hasPermission('results.entry');

  const sessionsQuery = useQuery({ queryKey: qk.sessions, queryFn: () => academicsApi.listSessions() });

  // Default the session selector to the current session once loaded.
  const sessions = sessionsQuery.data ?? [];
  const effectiveSessionId = sessionId === ALL && sessions.length > 0
    ? (sessions.find((s) => s.isCurrent)?.id ?? sessions[0].id)
    : sessionId;

  const termsQuery = useQuery({
    queryKey: qk.terms(effectiveSessionId),
    queryFn: () => academicsApi.listTerms(effectiveSessionId),
    enabled: Boolean(effectiveSessionId),
  });

  const classesQuery = useQuery({
    queryKey: qk.classes({ sessionId: effectiveSessionId }),
    queryFn: () => academicsApi.listClasses({ sessionId: effectiveSessionId }),
    enabled: Boolean(effectiveSessionId),
  });

  const effectiveTermId = termId === ALL ? (termsQuery.data?.[0]?.id ?? undefined) : termId;
  const effectiveClassId = classId === ALL ? undefined : classId;

  const sheetsQuery = useQuery({
    queryKey: qk.results({ termId: effectiveTermId, classId: effectiveClassId, status: status === ALL ? undefined : status }),
    queryFn: () =>
      resultsApi.list({
        termId: effectiveTermId,
        classId: effectiveClassId,
        status: status === ALL ? undefined : status,
      }),
    enabled: Boolean(effectiveTermId),
    placeholderData: (prev) => prev,
  });

  const summaryQuery = useQuery({
    queryKey: qk.classResultSummary(effectiveClassId ?? '', effectiveTermId),
    queryFn: () => resultsApi.classSummary(effectiveClassId as string, effectiveTermId),
    enabled: Boolean(effectiveClassId && effectiveTermId),
  });

  const subjectsQuery = useQuery({
    queryKey: qk.subjects(),
    queryFn: () => academicsApi.listSubjects({}),
    enabled: createOpen,
  });

  const schemesQuery = useQuery({
    queryKey: qk.gradingSchemes,
    queryFn: () => gradingApi.listSchemes(),
    enabled: createOpen,
  });

  const createSheetMutation = useMutation({
    mutationFn: (input: { termId: string; classId: string; subjectId: string; schemeId: string }) =>
      resultsApi.createSheet(input),
    onSuccess: (sheet) => {
      toast.success('Score sheet created');
      queryClient.invalidateQueries({ queryKey: ['results'] });
      setCreateOpen(false);
      setNewClassId('');
      setNewSubjectId('');
      setNewSchemeId('');
      router.push(`/staff/results/sheets/${sheet.id}`);
    },
    onError: () => toast.error('Could not create the score sheet'),
  });

  const sheets = useMemo(() => sheetsQuery.data ?? [], [sheetsQuery.data]);

  const columns: Column<ResultSheetRow>[] = [
    {
      key: 'subject',
      header: 'Subject',
      render: (row) => (
        <button
          type="button"
          onClick={() => router.push(`/staff/results/sheets/${row.id}`)}
          className="text-left font-medium text-primary hover:underline"
        >
          {row.subjectName ?? 'Score sheet'}
        </button>
      ),
    },
    { key: 'class', header: 'Class', render: (row) => row.className ?? '—' },
    { key: 'term', header: 'Term', render: (row) => row.termName ?? '—' },
    { key: 'status', header: 'Status', render: (row) => <StatusBadge status={row.status ?? 'DRAFT'} /> },
    {
      key: 'entries',
      header: 'Entries',
      render: (row) =>
        typeof row.entryCount === 'number'
          ? `${row.entryCount}${typeof row.expectedCount === 'number' ? ` / ${row.expectedCount}` : ''}`
          : '—',
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (row) => (
        <Button variant="outline" size="sm" onClick={() => router.push(`/staff/results/sheets/${row.id}`)}>
          Open
        </Button>
      ),
    },
  ];

  const filteredSubjects = (subjectsQuery.data ?? []).filter((s) =>
    subjectSearch.trim() === '' ? true : s.name.toLowerCase().includes(subjectSearch.trim().toLowerCase()),
  );

  const canCreateSheet = Boolean(newClassId && newSubjectId && newSchemeId) && !createSheetMutation.isPending;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Results"
        description="Enter, submit and review termly score sheets for each class and subject."
        actions={
          canEnter ? (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="mr-2 h-4 w-4" aria-hidden />
              New sheet
            </Button>
          ) : null
        }
      />

      <FilterBar>
        <FilterSelect
          label="session"
          value={sessionId}
          onChange={(v) => {
            setSessionId(v);
            setTermId(ALL);
            setClassId(ALL);
          }}
          options={sessions.map((s) => ({ label: s.name, value: s.id }))}
        />
        <FilterSelect
          label="term"
          value={termId}
          onChange={setTermId}
          options={(termsQuery.data ?? []).map((t) => ({ label: t.name, value: t.id }))}
        />
        <FilterSelect
          label="class"
          value={classId}
          onChange={setClassId}
          options={(classesQuery.data ?? []).map((c) => ({
            label: `${c.levelName ?? ''} ${c.arm ?? ''}`.trim() || c.id,
            value: c.id,
          }))}
        />
        <FilterSelect
          label="status"
          value={status}
          onChange={setStatus}
          options={[
            { label: 'Draft', value: 'DRAFT' },
            { label: 'Submitted', value: 'SUBMITTED' },
            { label: 'Approved', value: 'APPROVED' },
            { label: 'Published', value: 'PUBLISHED' },
            { label: 'Returned', value: 'RETURNED' },
            { label: 'Locked', value: 'LOCKED' },
          ]}
        />
      </FilterBar>

      {effectiveClassId && effectiveTermId ? (
        summaryQuery.isLoading ? (
          <LoadingCards count={4} />
        ) : summaryQuery.isError ? (
          <ErrorStateWithRetry onRetry={() => summaryQuery.refetch()} />
        ) : isRecord(summaryQuery.data) ? (
          <SummaryStats summary={summaryQuery.data} />
        ) : null
      ) : null}

      {sheetsQuery.isLoading ? (
        <LoadingCards count={3} />
      ) : sheetsQuery.isError ? (
        <ErrorStateWithRetry onRetry={() => sheetsQuery.refetch()} />
      ) : (
        <Card>
          <CardContent className="p-0">
            <DataTable
              columns={columns}
              rows={sheets}
              getRowKey={(row) => row.id}
              emptyTitle="No score sheets found"
              emptyDescription="Create a new sheet to start entering scores for a class and subject."
            />
          </CardContent>
        </Card>
      )}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New score sheet</DialogTitle>
            <DialogDescription>
              Choose the class, subject and grading scheme. {effectiveTermId ? 'The current term filter applies.' : 'Select a term first.'}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="sheet-term">Term</Label>
              <Input
                id="sheet-term"
                value={(termsQuery.data ?? []).find((t) => t.id === effectiveTermId)?.name ?? 'No term selected'}
                readOnly
                disabled={!effectiveTermId}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sheet-class">Class</Label>
              <select
                id="sheet-class"
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm"
                value={newClassId}
                onChange={(e) => setNewClassId(e.target.value)}
              >
                <option value="">Select class…</option>
                {(classesQuery.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {`${c.levelName ?? ''} ${c.arm ?? ''}`.trim() || c.id}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sheet-subject-search">Find subject</Label>
              <Input
                id="sheet-subject-search"
                placeholder="Search subjects…"
                value={subjectSearch}
                onChange={(e) => setSubjectSearch(e.target.value)}
              />
              <Label htmlFor="sheet-subject">Subject</Label>
              <select
                id="sheet-subject"
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm"
                value={newSubjectId}
                onChange={(e) => setNewSubjectId(e.target.value)}
              >
                <option value="">Select subject…</option>
                {filteredSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sheet-scheme">Grading scheme</Label>
              <select
                id="sheet-scheme"
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm"
                value={newSchemeId}
                onChange={(e) => setNewSchemeId(e.target.value)}
              >
                <option value="">Select scheme…</option>
                {(schemesQuery.data ?? []).map((sc) => (
                  <option key={sc.id} value={sc.id}>
                    {sc.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)} disabled={createSheetMutation.isPending}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                if (!effectiveTermId || !newClassId || !newSubjectId || !newSchemeId) return;
                createSheetMutation.mutate({
                  termId: effectiveTermId,
                  classId: newClassId,
                  subjectId: newSubjectId,
                  schemeId: newSchemeId,
                });
              }}
              disabled={!canCreateSheet}
            >
              {createSheetMutation.isPending ? 'Creating…' : 'Create sheet'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
