'use client';

import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { PageHeader } from '@/components/shared/page-header';
import { FilterBar, FilterSelect } from '@/components/shared/filter-bar';
import { SearchInput } from '@/components/shared/search-input';
import { EmptyState, ErrorStateWithRetry, LoadingCards } from '@/components/shared/states';
import { useAuth } from '@/components/auth-provider';
import { academicsApi } from '@/lib/api/academics';
import { reportsApi } from '@/lib/api/resources';
import { qk } from '@/lib/query-keys';

const ALL = '__all__';

function isRecordArray(value: unknown): value is Record<string, unknown>[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'object' && v !== null);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return null;
}

/** Subjects rows: pull common-ish keys defensively from each record. */
function SubjectRows({ subjects }: { subjects: Record<string, unknown>[] }) {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Subject</TableHead>
            <TableHead className="text-right">Score</TableHead>
            <TableHead className="text-center">Grade</TableHead>
            <TableHead>Remark</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {subjects.map((subject, index) => {
            const name = asText(subject.subjectName) ?? asText(subject.name) ?? asText(subject.subject) ?? `Subject ${index + 1}`;
            const score = asText(subject.total) ?? asText(subject.score) ?? asText(subject.average);
            const grade = asText(subject.grade);
            const remark = asText(subject.remark) ?? asText(subject.remarks) ?? asText(subject.comment);
            return (
              <TableRow key={asText(subject.id) ?? `${name}-${index}`}>
                <TableCell className="font-medium">{name}</TableCell>
                <TableCell className="text-right">{score ?? '—'}</TableCell>
                <TableCell className="text-center">{grade ?? '—'}</TableCell>
                <TableCell>{remark ?? '—'}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

/** Fallback for unexpected shapes: render only keys whose values are displayable. */
function RawReportFields({ report }: { report: Record<string, unknown> }) {
  const displayable = Object.entries(report).filter(([, v]) => asText(v) !== null);
  if (displayable.length === 0) return null;
  return (
    <div className="rounded-lg border p-4">
      <p className="mb-2 text-sm font-medium">Other details</p>
      <ul className="space-y-1 text-sm text-muted-foreground">
        {displayable.map(([key, value]) => (
          <li key={key}>
            <span className="font-medium text-foreground">{key.replace(/([A-Z])/g, ' $1').trim()}:</span>{' '}
            {asText(value)}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ReportView({ report }: { report: Record<string, unknown> }) {
  const studentName = asText(report.studentName);
  const className = asText(report.className);
  const sessionName = asText(report.sessionName);
  const termName = asText(report.termName);
  const average = asText(report.average);
  const position = asText(report.position);
  const attendance = isRecord(report.attendance) ? report.attendance : null;
  const comments = isRecord(report.comments) ? report.comments : null;
  const subjects = isRecordArray(report.subjects) ? report.subjects : null;

  const knownKeys = new Set([
    'studentName',
    'className',
    'sessionName',
    'termName',
    'average',
    'position',
    'attendance',
    'comments',
    'subjects',
  ]);
  const shapeAsExpected = Boolean(studentName || subjects);
  const unknownKeys = Object.keys(report).filter((key) => !knownKeys.has(key));

  return (
    <div className="space-y-6 print:shadow-none">
      <Card className="print:border-0 print:shadow-none">
        <CardContent className="space-y-6 p-6">
          <div className="flex flex-col gap-1 border-b pb-4 text-center">
            <h2 className="text-xl font-semibold">
              {studentName ?? 'Student report'}
            </h2>
            <p className="text-sm text-muted-foreground">
              {[className, sessionName, termName].filter(Boolean).join(' · ') || '—'}
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            {average !== null ? (
              <div className="rounded-lg border p-4">
                <p className="text-xs font-medium text-muted-foreground">Average</p>
                <p className="text-lg font-semibold">{average}</p>
              </div>
            ) : null}
            {position !== null ? (
              <div className="rounded-lg border p-4">
                <p className="text-xs font-medium text-muted-foreground">Position</p>
                <p className="text-lg font-semibold">{position}</p>
              </div>
            ) : null}
            {attendance ? (
              <div className="rounded-lg border p-4">
                <p className="text-xs font-medium text-muted-foreground">Attendance</p>
                <p className="text-lg font-semibold">
                  {asText(attendance.present) ?? '—'} / {asText(attendance.total) ?? '—'}
                </p>
                <p className="text-xs text-muted-foreground">Days present / school days</p>
              </div>
            ) : null}
          </div>

          {subjects ? (
            <SubjectRows subjects={subjects} />
          ) : (
            <EmptyState title="No subject scores on this report" />
          )}

          {comments ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {['formTeacherComment', 'principalComment'].map((key) => {
                const text = asText(comments[key]);
                if (!text) return null;
                const label = key === 'formTeacherComment' ? 'Form teacher\u2019s comment' : 'Principal\u2019s comment';
                return (
                  <div key={key} className="rounded-lg border p-4">
                    <p className="text-xs font-medium text-muted-foreground">{label}</p>
                    <p className="mt-1 text-sm">{text}</p>
                  </div>
                );
              })}
            </div>
          ) : null}

          {!shapeAsExpected && unknownKeys.length > 0 ? <RawReportFields report={report} /> : null}
        </CardContent>
      </Card>
    </div>
  );
}

export default function ReportsPage() {
  const { hasPermission } = useAuth();

  const [sessionId, setSessionId] = useState<string>(ALL);
  const [termId, setTermId] = useState<string>(ALL);
  const [classId, setClassId] = useState<string>(ALL);
  const [studentSearch, setStudentSearch] = useState('');
  const [selectedEnrollmentId, setSelectedEnrollmentId] = useState<string>('');

  const canReadReports = hasPermission('reports.read');

  const sessionsQuery = useQuery({ queryKey: qk.sessions, queryFn: () => academicsApi.listSessions() });

  const sessions = sessionsQuery.data ?? [];
  const effectiveSessionId =
    sessionId === ALL && sessions.length > 0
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

  const effectiveTermId = termId === ALL ? (termsQuery.data?.[0]?.id ?? '') : termId;
  const effectiveClassId = classId === ALL ? '' : classId;

  const studentsQuery = useQuery({
    queryKey: qk.classStudents(effectiveClassId),
    queryFn: () => academicsApi.classStudents(effectiveClassId),
    enabled: Boolean(effectiveClassId),
  });

  const reportQuery = useQuery({
    queryKey: qk.reports.student(selectedEnrollmentId, effectiveTermId),
    queryFn: () => reportsApi.studentTermReport(selectedEnrollmentId, effectiveTermId),
    enabled: Boolean(selectedEnrollmentId && effectiveTermId),
  });

  const students = studentsQuery.data ?? [];
  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return students;
    return students.filter((s) => {
      const name = `${s.firstName ?? ''} ${s.lastName ?? ''}`.trim().toLowerCase();
      return name.includes(q) || (s.regNo ?? '').toLowerCase().includes(q);
    });
  }, [students, studentSearch]);

  const selectedStudent = students.find((s) => s.enrollmentId === selectedEnrollmentId);

  if (!canReadReports) {
    return (
      <div className="space-y-6">
        <PageHeader title="Report cards" description="You do not have permission to view report cards." />
        <EmptyState
          title="Access restricted"
          description="Ask an administrator to grant you the reports.read permission."
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Report cards"
        description="View a student's termly report card, including subject scores, average and comments."
        actions={
          reportQuery.data ? (
            <Button variant="outline" onClick={() => window.print()}>
              Print view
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
            setSelectedEnrollmentId('');
          }}
          options={sessions.map((s) => ({ label: s.name, value: s.id }))}
        />
        <FilterSelect
          label="term"
          value={termId}
          onChange={(v) => {
            setTermId(v);
            setSelectedEnrollmentId('');
          }}
          options={(termsQuery.data ?? []).map((t) => ({ label: t.name, value: t.id }))}
        />
        <FilterSelect
          label="class"
          value={classId}
          onChange={(v) => {
            setClassId(v);
            setStudentSearch('');
            setSelectedEnrollmentId('');
          }}
          options={(classesQuery.data ?? []).map((c) => ({
            label: `${c.levelName ?? ''} ${c.arm ?? ''}`.trim() || c.id,
            value: c.id,
          }))}
        />
        <SearchInput
          value={studentSearch}
          onChange={setStudentSearch}
          placeholder="Search student by name…"
        />
      </FilterBar>

      {effectiveClassId ? (
        studentsQuery.isLoading ? (
          <LoadingCards count={2} />
        ) : studentsQuery.isError ? (
          <ErrorStateWithRetry onRetry={() => studentsQuery.refetch()} />
        ) : (
          <Card>
            <CardContent className="p-4">
              {filteredStudents.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {studentSearch ? 'No students match that search.' : 'No students enrolled in this class.'}
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {filteredStudents.map((student) => (
                    <button
                      key={student.enrollmentId}
                      type="button"
                      onClick={() => setSelectedEnrollmentId(student.enrollmentId)}
                      className={`rounded-full border px-3 py-1.5 text-sm font-medium ${
                        selectedEnrollmentId === student.enrollmentId
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'bg-card text-muted-foreground hover:bg-accent'
                      }`}
                    >
                      {[student.firstName, student.lastName].filter(Boolean).join(' ') || 'Unnamed'}
                      {student.regNo ? <span className="ml-1 text-xs opacity-70">{student.regNo}</span> : null}
                    </button>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        )
      ) : (
        <EmptyState
          title="Select a class"
          description="Pick a session, term and class to see that class's students and open a report card."
        />
      )}

      {selectedEnrollmentId && effectiveTermId ? (
        reportQuery.isLoading ? (
          <LoadingCards count={2} />
        ) : reportQuery.isError ? (
          <ErrorStateWithRetry onRetry={() => reportQuery.refetch()} />
        ) : isRecord(reportQuery.data) ? (
          <div className="space-y-2">
            {selectedStudent ? (
              <p className="text-sm text-muted-foreground print:hidden">
                Report card for{' '}
                <span className="font-medium text-foreground">
                  {[selectedStudent.firstName, selectedStudent.lastName].filter(Boolean).join(' ') || 'student'}
                </span>
              </p>
            ) : null}
            <ReportView report={reportQuery.data} />
          </div>
        ) : (
          <EmptyState title="Report unavailable" description="The server returned an unexpected report format." />
        )
      ) : null}

      <style jsx global>{`
        @media print {
          nav,
          header,
          aside {
            display: none !important;
          }
        }
      `}</style>
    </div>
  );
}
