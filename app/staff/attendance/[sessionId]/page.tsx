'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { use, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { CheckCheck, Save, Send, Lock, AlertCircle } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { StatusBadge } from '@/components/shared/status-badge';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { ErrorStateWithRetry, LoadingRows } from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { attendanceApi, academicsApi, type AttendanceEntry } from '@/lib/api/academics';
import { ApiClientError } from '@/lib/api/client';
import { qk } from '@/lib/query-keys';
import { formatDate } from '@/lib/format';

type EntryStatus = AttendanceEntry['status'];
const STATUSES: EntryStatus[] = ['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'];

interface DraftEntry {
  enrollmentId: string;
  studentName: string;
  regNo?: string;
  status: EntryStatus;
  remarks: string;
}

export default function AttendanceRegisterPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = use(params);
  const router = useRouter();
  const queryClient = useQueryClient();

  const [draft, setDraft] = useState<DraftEntry[] | null>(null);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [lockOpen, setLockOpen] = useState(false);

  const sessionQuery = useQuery({
    queryKey: qk.attendanceSession(sessionId),
    queryFn: () => attendanceApi.getSession(sessionId),
  });
  const session = sessionQuery.data;

  const entriesQuery = useQuery({
    queryKey: ['attendance-session', sessionId, 'entries'],
    queryFn: () => attendanceApi.entries(sessionId),
    enabled: Boolean(session),
  });

  const studentsQuery = useQuery({
    queryKey: qk.classStudents(session?.classId ?? ''),
    queryFn: () => academicsApi.classStudents(session?.classId as string),
    enabled: Boolean(session?.classId),
  });

  // Seed the editable draft once entries load; keep it null (read from server) until edited.
  useEffect(() => {
    if (entriesQuery.data && draft === null) {
      setDraft(
        entriesQuery.data.map((e) => ({
          enrollmentId: e.enrollmentId,
          studentName: e.studentName ?? 'Student',
          regNo: e.regNo,
          status: e.status,
          remarks: e.remarks ?? '',
        })),
      );
    }
  }, [entriesQuery.data, draft]);

  const readOnly = session?.status === 'LOCKED' || session?.status === 'SUBMITTED';

  const isDirty = useMemo(() => {
    if (!draft || !entriesQuery.data || readOnly) return false;
    const server = entriesQuery.data;
    if (server.length !== draft.length) return true;
    return server.some((e, i) => {
      const d = draft[i];
      return (
        e.enrollmentId !== d.enrollmentId ||
        e.status !== d.status ||
        (e.remarks ?? '') !== d.remarks
      );
    });
  }, [draft, entriesQuery.data, readOnly]);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: qk.attendanceSession(sessionId) });
    queryClient.invalidateQueries({ queryKey: ['attendance-session', sessionId] });
    queryClient.invalidateQueries({ queryKey: ['attendance'] });
  };

  const saveMutation = useMutation({
    mutationFn: () =>
      attendanceApi.saveEntries(
        sessionId,
        (draft ?? []).map((d) => ({ enrollmentId: d.enrollmentId, status: d.status, remarks: d.remarks || undefined })),
      ),
    onSuccess: () => {
      toast.success('Draft saved');
      invalidate();
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Could not save the register.'),
  });

  const submitMutation = useMutation({
    mutationFn: () => attendanceApi.submit(sessionId),
    onSuccess: () => {
      toast.success('Register submitted');
      setSubmitOpen(false);
      invalidate();
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Could not submit the register.'),
  });

  const lockMutation = useMutation({
    mutationFn: () => attendanceApi.lock(sessionId),
    onSuccess: () => {
      toast.success('Register locked');
      setLockOpen(false);
      invalidate();
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Could not lock the register.'),
  });

  const markAllPresent = () => {
    setDraft((prev) => (prev ?? []).map((d) => ({ ...d, status: 'PRESENT' as EntryStatus })));
  };

  if (sessionQuery.isLoading) {
    return (
      <div className="space-y-4">
        <LoadingRows rows={8} />
      </div>
    );
  }
  if (sessionQuery.isError || !session) {
    return <ErrorStateWithRetry onRetry={() => sessionQuery.refetch()} />;
  }

  const currentDraft = draft ?? [];
  const studentName = (enrollmentId: string) => {
    const s = (studentsQuery.data ?? []).find((st) => st.enrollmentId === enrollmentId);
    return [s?.firstName, s?.lastName].filter(Boolean).join(' ') || 'Student';
  };
  const regNo = (enrollmentId: string) => {
    const s = (studentsQuery.data ?? []).find((st) => st.enrollmentId === enrollmentId);
    return s?.regNo;
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Attendance · ${formatDate(session.date)}`}
        description={`${session.className ?? 'Class'} register`}
        secondaryActions={<StatusBadge status={session.status} />}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {isDirty ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800">
                <AlertCircle className="h-3.5 w-3.5" aria-hidden /> Unsaved changes
              </span>
            ) : null}
            {!readOnly ? (
              <>
                <Button variant="outline" onClick={markAllPresent}>
                  <CheckCheck className="mr-1.5 h-4 w-4" aria-hidden /> Mark all present
                </Button>
                <Button variant="outline" onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}>
                  <Save className="mr-1.5 h-4 w-4" aria-hidden /> {saveMutation.isPending ? 'Saving…' : 'Save draft'}
                </Button>
                <Button onClick={() => setSubmitOpen(true)}>
                  <Send className="mr-1.5 h-4 w-4" aria-hidden /> Submit register
                </Button>
              </>
            ) : null}
            {session.status === 'SUBMITTED' ? (
              <Button onClick={() => setLockOpen(true)}>
                <Lock className="mr-1.5 h-4 w-4" aria-hidden /> Lock
              </Button>
            ) : null}
          </div>
        }
      />

      {readOnly ? (
        <div className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">
          This register is {session.status === 'LOCKED' ? 'locked' : 'submitted'} and is read-only.
        </div>
      ) : null}

      <Card>
        <CardContent className="p-0">
          {entriesQuery.isLoading || (draft === null && !entriesQuery.isError) ? (
            <div className="p-4">
              <LoadingRows rows={8} />
            </div>
          ) : entriesQuery.isError ? (
            <div className="p-4">
              <ErrorStateWithRetry onRetry={() => entriesQuery.refetch()} />
            </div>
          ) : currentDraft.length === 0 ? (
            <div className="p-6 text-sm text-muted-foreground">
              No students are enrolled in this class yet, so there is nothing to mark.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b text-left text-xs font-medium text-muted-foreground">
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Reg. no.</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Remarks</th>
                  </tr>
                </thead>
                <tbody>
                  {currentDraft.map((entry, idx) => (
                    <tr key={entry.enrollmentId} className="border-b last:border-b-0 hover:bg-muted/40">
                      <td className="px-4 py-2.5 font-medium">{studentName(entry.enrollmentId) || entry.studentName}</td>
                      <td className="px-4 py-2.5 tabular-nums text-muted-foreground">
                        {regNo(entry.enrollmentId) ?? entry.regNo ?? '—'}
                      </td>
                      <td className="px-4 py-2.5">
                        <select
                          aria-label={`Status for ${studentName(entry.enrollmentId)}`}
                          className="h-8 w-32 rounded-md border bg-background px-2 text-sm disabled:cursor-not-allowed disabled:opacity-60"
                          value={entry.status}
                          disabled={readOnly}
                          onChange={(ev) => {
                            const status = ev.target.value as EntryStatus;
                            setDraft((prev) => {
                              const next = prev ? [...prev] : [];
                              next[idx] = { ...next[idx], status };
                              return next;
                            });
                          }}
                        >
                          {STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {s.charAt(0) + s.slice(1).toLowerCase()}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-2.5">
                        <Input
                          aria-label={`Remarks for ${studentName(entry.enrollmentId)}`}
                          className="h-8"
                          value={entry.remarks}
                          disabled={readOnly}
                          onChange={(ev) => {
                            const remarks = ev.target.value;
                            setDraft((prev) => {
                              const next = prev ? [...prev] : [];
                              next[idx] = { ...next[idx], remarks };
                              return next;
                            });
                          }}
                          placeholder="Optional remark"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={submitOpen}
        onClose={() => setSubmitOpen(false)}
        onConfirm={() => submitMutation.mutate()}
        title="Submit this register?"
        description="Once submitted, no further edits can be made unless the register is returned to draft by an administrator."
        confirmLabel="Submit"
        loading={submitMutation.isPending}
      />

      <ConfirmDialog
        open={lockOpen}
        onClose={() => setLockOpen(false)}
        onConfirm={() => lockMutation.mutate()}
        title="Lock this register?"
        description="Locking makes this register permanently read-only. This cannot be undone from this screen."
        confirmLabel="Lock"
        destructive
        loading={lockMutation.isPending}
      />
    </div>
  );
}
