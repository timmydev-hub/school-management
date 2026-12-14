'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { DataTable, type Column } from '@/components/shared/data-table';
import { FilterBar, FilterSelect } from '@/components/shared/filter-bar';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/components/auth-provider';
import { lessonNotesApi, academicsApi, type LessonNoteRow } from '@/lib/api/academics';
import { qk } from '@/lib/query-keys';

const EDIT_PERMISSIONS = ['results.entry', 'lesson_notes.manage'] as const;

export default function LessonNotesPage() {
  const { hasPermission } = useAuth();
  const canCreate = hasPermission([...EDIT_PERMISSIONS], { requireAll: false });

  const [classId, setClassId] = useState('__all__');
  const [termId, setTermId] = useState('__all__');

  const filterQuery = useMemo(
    () => ({
      classId: classId === '__all__' ? undefined : classId,
      termId: termId === '__all__' ? undefined : termId,
    }),
    [classId, termId],
  );

  const notes = useQuery({
    queryKey: qk.lessonNotes(filterQuery),
    queryFn: () => lessonNotesApi.list(filterQuery),
  });

  const sessionsList = useQuery({ queryKey: qk.sessions, queryFn: () => academicsApi.listSessions() });
  const currentSession = sessionsList.data?.find((s) => s.isCurrent);

  const classes = useQuery({
    queryKey: qk.classes(currentSession ? { sessionId: currentSession.id } : {}),
    queryFn: () => academicsApi.listClasses({ sessionId: currentSession?.id }),
    enabled: Boolean(currentSession),
  });

  const terms = useQuery({ queryKey: qk.terms(), queryFn: () => academicsApi.listTerms() });

  const columns: Array<Column<LessonNoteRow>> = [
    { key: 'week', header: 'Week', render: (r) => <span className="tabular-nums">Week {r.weekNumber}</span> },
    { key: 'class', header: 'Class', render: (r) => r.className ?? '—' },
    { key: 'subject', header: 'Subject', render: (r) => r.subjectName ?? '—' },
    { key: 'topic', header: 'Topic', render: (r) => <span className="font-medium">{r.topic}</span> },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (r) => (
        <Button asChild variant="ghost" size="sm">
          <Link href={`/staff/lesson-notes/${r.id}`}>View</Link>
        </Button>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Lesson notes"
        description="Weekly lesson notes prepared by subject teachers, with review and approval workflow."
        actions={
          canCreate ? (
            <Button asChild>
              <Link href="/staff/lesson-notes/new">
                <Plus className="mr-1.5 h-4 w-4" aria-hidden /> New lesson note
              </Link>
            </Button>
          ) : null
        }
      />

      <FilterBar className="mb-4">
        <FilterSelect
          label="Term"
          value={termId}
          onChange={setTermId}
          options={(terms.data ?? []).map((t) => ({ label: t.name, value: t.id }))}
        />
        <FilterSelect
          label="Class"
          value={classId}
          onChange={setClassId}
          options={(classes.data ?? []).map((c) => ({ label: `${c.levelName} ${c.arm}`.trim(), value: c.id }))}
        />
      </FilterBar>

      <div className="rounded-lg border bg-card">
        <DataTable
          columns={columns}
          rows={notes.data}
          loading={notes.isLoading}
          error={notes.isError ? 'Unable to load lesson notes.' : null}
          onRetry={() => notes.refetch()}
          getRowKey={(r) => r.id}
          emptyTitle="No lesson notes found"
          emptyDescription="No lesson notes match the current filters."
          emptyAction={
            canCreate ? { label: 'New lesson note', href: '/staff/lesson-notes/new' } : undefined
          }
        />
      </div>
    </div>
  );
}
