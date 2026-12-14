'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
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
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { DataTable, type Column } from '@/components/shared/data-table';
import { ErrorStateWithRetry, LoadingCards } from '@/components/shared/states';
import { StatusBadge } from '@/components/shared/status-badge';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/components/auth-provider';
import { gradingApi, type GradingComponent } from '@/lib/api/academics';
import { resultsApi, type ResultSheetRow, type SheetEntryRow } from '@/lib/api/resources';
import { qk } from '@/lib/query-keys';

type Draft = Record<string, { score: number | null; isAbsent: boolean }>;
/** `${enrollmentId}::${componentId}` */
const draftKey = (enrollmentId: string, componentId: string) => `${enrollmentId}::${componentId}`;

const READONLY_STATUSES = new Set(['APPROVED', 'PUBLISHED', 'LOCKED']);

function scoreError(score: number | null, maxScore: number, isAbsent: boolean): string | null {
  if (isAbsent) return null;
  if (score === null || Number.isNaN(score)) return null;
  if (score < 0) return 'Must be 0 or more';
  if (score > maxScore) return `Must be at most ${maxScore}`;
  return null;
}

export default function ScoreSheetPage() {
  const params = useParams<{ id: string }>();
  const sheetId = typeof params?.id === 'string' ? params.id : '';
  const router = useRouter();
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();

  const [draft, setDraft] = useState<Draft>({});
  const [submitOpen, setSubmitOpen] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [returnNote, setReturnNote] = useState('');

  const sheetQuery = useQuery({
    queryKey: qk.sheet(sheetId),
    queryFn: () => resultsApi.getSheet(sheetId),
    enabled: Boolean(sheetId),
  });

  const sheet: ResultSheetRow | undefined = sheetQuery.data;
  const status = sheet?.status ?? 'DRAFT';
  const isReadonly = READONLY_STATUSES.has(status);
  const canSave = (status === 'DRAFT' || status === 'RETURNED') && hasPermission('results.entry');
  const canSubmit = (status === 'DRAFT' || status === 'RETURNED') && hasPermission('results.submit');
  const canReturn = status === 'SUBMITTED' && hasPermission('results.approve');

  const entriesQuery = useQuery({
    queryKey: qk.sheetEntries(sheetId),
    queryFn: () => resultsApi.entries(sheetId),
    enabled: Boolean(sheetId),
  });

  const entries = useMemo(() => entriesQuery.data ?? [], [entriesQuery.data]);

  const componentsQuery = useQuery({
    queryKey: qk.gradingComponents(sheet?.schemeId ?? ''),
    queryFn: () => gradingApi.components(sheet?.schemeId as string),
    enabled: Boolean(sheet?.schemeId),
  });

  const components: GradingComponent[] = useMemo(
    () =>
      (componentsQuery.data ?? [])
        .slice()
        .sort((a, b) => (a.position ?? 0) - (b.position ?? 0)),
    [componentsQuery.data],
  );

  // Seed the editable draft from the server rows whenever they load or change.
  useEffect(() => {
    if (isReadonly) return;
    const next: Draft = {};
    for (const entry of entries) {
      for (const component of components) {
        next[draftKey(entry.enrollmentId, component.id)] = {
          score: entry.scores?.[component.id] ?? null,
          isAbsent: Boolean(entry.isAbsent),
        };
      }
    }
    setDraft(next);
  }, [entries, components, isReadonly]);

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload = entries.flatMap((entry) =>
        components.map((component) => {
          const cell = draft[draftKey(entry.enrollmentId, component.id)];
          return {
            enrollmentId: entry.enrollmentId,
            componentId: component.id,
            score: cell?.isAbsent ? null : cell?.score ?? entry.scores?.[component.id] ?? null,
            isAbsent: cell?.isAbsent ?? Boolean(entry.isAbsent),
          };
        }),
      );
      return resultsApi.saveEntries(sheetId, payload);
    },
    onSuccess: () => {
      toast.success('Draft saved');
      queryClient.invalidateQueries({ queryKey: ['results', 'sheet', sheetId] });
    },
    onError: () => toast.error('Could not save the draft'),
  });

  const submitMutation = useMutation({
    mutationFn: () => resultsApi.submitSheet(sheetId),
    onSuccess: () => {
      toast.success('Sheet submitted for review');
      queryClient.invalidateQueries({ queryKey: ['results', 'sheet', sheetId] });
      queryClient.invalidateQueries({ queryKey: ['results'] });
      setSubmitOpen(false);
    },
    onError: () => toast.error('Could not submit the sheet'),
  });

  const returnMutation = useMutation({
    mutationFn: (note: string) => resultsApi.returnSheet(sheetId, note || undefined),
    onSuccess: () => {
      toast.success('Sheet returned for correction');
      queryClient.invalidateQueries({ queryKey: ['results', 'sheet', sheetId] });
      queryClient.invalidateQueries({ queryKey: ['results'] });
      setReturnOpen(false);
      setReturnNote('');
    },
    onError: () => toast.error('Could not return the sheet'),
  });

  const hasInvalidScores = entries.some((entry) =>
    components.some((component) => {
      const cell = draft[draftKey(entry.enrollmentId, component.id)];
      if (!cell) return false;
      return scoreError(cell.score, component.maxScore, cell.isAbsent) !== null;
    }),
  );

  const columns: Column<SheetEntryRow>[] = useMemo(() => {
    const base: Column<SheetEntryRow>[] = [
      {
        key: 'student',
        header: 'Student',
        render: (entry) => (
          <div className="min-w-0">
            <p className="truncate font-medium">{entry.studentName ?? 'Unnamed student'}</p>
            {entry.regNo ? <p className="text-xs text-muted-foreground">{entry.regNo}</p> : null}
          </div>
        ),
      },
    ];

    for (const component of components) {
      base.push({
        key: `component-${component.id}`,
        header: `${component.name} (${component.maxScore})`,
        render: (entry) => {
          const key = draftKey(entry.enrollmentId, component.id);
          const cell = draft[key] ?? { score: entry.scores?.[component.id] ?? null, isAbsent: Boolean(entry.isAbsent) };
          const error = scoreError(cell.score, component.maxScore, cell.isAbsent);
          const disabled = isReadonly || cell.isAbsent || !canSave;
          return (
            <div className="w-24">
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                max={component.maxScore}
                value={cell.score ?? ''}
                disabled={disabled}
                aria-label={`${component.name} score for ${entry.studentName ?? 'student'}`}
                onChange={(e) => {
                  const raw = e.target.value;
                  const parsed = raw === '' ? null : Number(raw);
                  setDraft((prev) => ({ ...prev, [key]: { score: parsed, isAbsent: cell.isAbsent } }));
                }}
                className="h-8"
              />
              {error ? <p className="mt-1 text-xs font-medium text-destructive">{error}</p> : null}
            </div>
          );
        },
      });
    }

    base.push(
      {
        key: 'total',
        header: 'Total',
        align: 'right',
        render: (entry) => (typeof entry.total === 'number' ? entry.total : '—'),
      },
      {
        key: 'grade',
        header: 'Grade',
        align: 'center',
        render: (entry) => entry.grade ?? '—',
      },
      {
        key: 'absent',
        header: 'Absent',
        align: 'center',
        render: (entry) => {
          const key = draftKey(entry.enrollmentId, components[0]?.id ?? '');
          const absent = draft[key]?.isAbsent ?? Boolean(entry.isAbsent);
          return (
            <Checkbox
              checked={absent}
              disabled={isReadonly || !canSave}
              aria-label={`Mark ${entry.studentName ?? 'student'} absent`}
              onCheckedChange={(checked) => {
                const next = checked === true;
                setDraft((prev) => {
                  const updated: Draft = { ...prev };
                  for (const component of components) {
                    const ck = draftKey(entry.enrollmentId, component.id);
                    updated[ck] = { score: prev[ck]?.score ?? entry.scores?.[component.id] ?? null, isAbsent: next };
                  }
                  return updated;
                });
              }}
            />
          );
        },
      },
    );

    return base;
  }, [components, draft, isReadonly, canSave]);

  if (sheetQuery.isLoading) {
    return (
      <div className="space-y-6">
        <PageHeader title="Score sheet" description="Loading…" />
        <LoadingCards count={2} />
      </div>
    );
  }

  if (sheetQuery.isError || !sheet) {
    return (
      <div className="space-y-6">
        <PageHeader title="Score sheet" description="We could not load this sheet." />
        <ErrorStateWithRetry onRetry={() => sheetQuery.refetch()} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${sheet.subjectName ?? 'Score sheet'} — ${sheet.className ?? 'Class'}`}
        description={[
          sheet.termName,
          `Total = ${components.reduce((sum, c) => sum + (typeof c.maxScore === 'number' ? c.maxScore : 0), 0)}`,
        ]
          .filter(Boolean)
          .join(' · ')}
        secondaryActions={
          <Button variant="outline" onClick={() => router.push('/staff/results')}>
            Back to results
          </Button>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={status} />
            {canSave ? (
              <Button
                variant="outline"
                onClick={() => saveMutation.mutate()}
                disabled={saveMutation.isPending || hasInvalidScores}
              >
                {saveMutation.isPending ? 'Saving…' : 'Save draft'}
              </Button>
            ) : null}
            {canSubmit ? (
              <Button onClick={() => setSubmitOpen(true)} disabled={hasInvalidScores}>
                Submit for review
              </Button>
            ) : null}
            {canReturn ? (
              <Button variant="outline" onClick={() => setReturnOpen(true)}>
                Return for correction
              </Button>
            ) : null}
          </div>
        }
      />

      {hasInvalidScores ? (
        <p className="rounded-md border border-destructive/30 bg-destructive/5 px-4 py-2 text-sm text-destructive">
          One or more scores are out of range. Fix them before saving or submitting.
        </p>
      ) : null}

      {isReadonly ? (
        <p className="rounded-md border px-4 py-2 text-sm text-muted-foreground">
          This sheet is {status.toLowerCase()} and can no longer be edited.
        </p>
      ) : null}

      <Card>
        <CardContent className="p-0">
          <DataTable
            columns={columns}
            rows={entries}
            getRowKey={(entry, index) => entry.enrollmentId ?? `row-${index}`}
            emptyTitle="No students on this sheet"
          />
        </CardContent>
      </Card>

      <ConfirmDialog
        open={submitOpen}
        onClose={() => setSubmitOpen(false)}
        onConfirm={() => submitMutation.mutate()}
        title="Submit for review?"
        description="The subject teacher's scores will be locked for review by an approver."
        confirmLabel="Submit"
        loading={submitMutation.isPending}
      />

      <Dialog open={returnOpen} onOpenChange={setReturnOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Return for correction</DialogTitle>
            <DialogDescription>Explain what needs fixing before the sheet can be re-submitted.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 py-2">
            <Label htmlFor="return-note">Note to the subject teacher</Label>
            <Textarea
              id="return-note"
              rows={4}
              value={returnNote}
              onChange={(e) => setReturnNote(e.target.value)}
              placeholder="e.g. Test 2 scores for three students are missing."
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReturnOpen(false)} disabled={returnMutation.isPending}>
              Cancel
            </Button>
            <Button
              onClick={() => returnMutation.mutate(returnNote.trim())}
              disabled={returnMutation.isPending}
            >
              {returnMutation.isPending ? 'Returning…' : 'Return sheet'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
