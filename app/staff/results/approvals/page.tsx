'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';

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
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { PageHeader } from '@/components/shared/page-header';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { DataTable, type Column } from '@/components/shared/data-table';
import { EmptyState, ErrorStateWithRetry, LoadingCards } from '@/components/shared/states';
import { StatusBadge } from '@/components/shared/status-badge';
import { useAuth } from '@/components/auth-provider';
import { resultsApi } from '@/lib/api/resources';
import { qk } from '@/lib/query-keys';
import { formatDateTime } from '@/lib/format';

type ApprovalRow = Awaited<ReturnType<typeof resultsApi.approvals>>[number];

type QuickAction = 'approve' | 'return' | 'lock';

const STATUS_TABS = [
  { label: 'All', value: '__all__' },
  { label: 'Submitted', value: 'SUBMITTED' },
  { label: 'Approved', value: 'APPROVED' },
  { label: 'Published', value: 'PUBLISHED' },
] as const;

export default function ResultsApprovalsPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();

  const [statusTab, setStatusTab] = useState<string>(STATUS_TABS[0].value);
  const [action, setAction] = useState<{ kind: QuickAction; row: ApprovalRow } | null>(null);
  const [note, setNote] = useState('');

  const canApprove = hasPermission('results.approve');

  const approvalsQuery = useQuery({
    queryKey: qk.approvals({ status: statusTab === '__all__' ? undefined : statusTab }),
    queryFn: () => resultsApi.approvals({ status: statusTab === '__all__' ? undefined : statusTab }),
    enabled: canApprove,
    placeholderData: (prev) => prev,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['results', 'approvals'] });
    queryClient.invalidateQueries({ queryKey: ['results'] });
  };

  const approveMutation = useMutation({
    mutationFn: ({ id, note: n }: { id: string; note?: string }) => resultsApi.approve(id, n),
    onSuccess: () => {
      toast.success('Sheet approved');
      invalidate();
      closeDialog();
    },
    onError: () => toast.error('Could not approve the sheet'),
  });

  const returnMutation = useMutation({
    mutationFn: ({ id, note: n }: { id: string; note?: string }) => resultsApi.returnApproval(id, n),
    onSuccess: () => {
      toast.success('Sheet returned to the subject teacher');
      invalidate();
      closeDialog();
    },
    onError: () => toast.error('Could not return the sheet'),
  });

  const lockMutation = useMutation({
    mutationFn: (id: string) => resultsApi.lock(id),
    onSuccess: () => {
      toast.success('Sheet locked');
      invalidate();
      closeDialog();
    },
    onError: () => toast.error('Could not lock the sheet'),
  });

  const closeDialog = () => {
    setAction(null);
    setNote('');
  };

  const rows = approvalsQuery.data ?? [];

  const columns: Column<ApprovalRow>[] = [
    { key: 'class', header: 'Class', render: (row) => row.className ?? '—' },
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
    { key: 'term', header: 'Term', render: (row) => row.termName ?? '—' },
    { key: 'session', header: 'Session', render: (row) => row.sessionName ?? '—' },
    { key: 'submittedBy', header: 'Submitted by', render: (row) => row.submittedByName ?? '—' },
    {
      key: 'submittedAt',
      header: 'Submitted at',
      render: (row) => (row.submittedAt ? formatDateTime(row.submittedAt) : '—'),
    },
    { key: 'status', header: 'Status', render: (row) => <StatusBadge status={row.status ?? 'DRAFT'} /> },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (row) => (
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" size="sm" onClick={() => router.push(`/staff/results/sheets/${row.id}`)}>
            Review
          </Button>
          {row.status === 'SUBMITTED' ? (
            <>
              <Button
                size="sm"
                onClick={() => setAction({ kind: 'approve', row })}
                disabled={approveMutation.isPending}
              >
                Approve
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setAction({ kind: 'return', row })}
                disabled={returnMutation.isPending}
              >
                Return
              </Button>
            </>
          ) : null}
          {row.status === 'APPROVED' || row.status === 'PUBLISHED' ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setAction({ kind: 'lock', row })}
              disabled={lockMutation.isPending}
            >
              Lock
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  if (!canApprove) {
    return (
      <div className="space-y-6">
        <PageHeader title="Result approvals" description="You do not have permission to review score sheets." />
        <EmptyState
          title="Access restricted"
          description="Ask an administrator to grant you the results.approve permission."
        />
      </div>
    );
  }

  const dialogTitle =
    action?.kind === 'approve'
      ? 'Approve sheet?'
      : action?.kind === 'return'
        ? 'Return sheet for correction?'
        : 'Lock sheet?';

  const dialogDescription =
    action?.kind === 'approve'
      ? 'The scores will be marked as reviewed and can then be published.'
      : action?.kind === 'return'
        ? 'The subject teacher will be asked to correct and re-submit the sheet.'
        : 'A locked sheet can no longer be edited by anyone.';

  const confirm = () => {
    if (!action) return;
    if (action.kind === 'approve') approveMutation.mutate({ id: action.row.id, note: note.trim() || undefined });
    if (action.kind === 'return') returnMutation.mutate({ id: action.row.id, note: note.trim() || undefined });
    if (action.kind === 'lock') lockMutation.mutate(action.row.id);
  };

  const busy =
    approveMutation.isPending || returnMutation.isPending || lockMutation.isPending;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Result approvals"
        description="Review submitted score sheets before they are published to students and parents."
      />

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter by status">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={statusTab === tab.value}
            onClick={() => setStatusTab(tab.value)}
            className={`rounded-full border px-3 py-1.5 text-sm font-medium ${
              statusTab === tab.value
                ? 'border-primary bg-primary text-primary-foreground'
                : 'bg-card text-muted-foreground hover:bg-accent'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {approvalsQuery.isLoading ? (
        <LoadingCards count={3} />
      ) : approvalsQuery.isError ? (
        <ErrorStateWithRetry onRetry={() => approvalsQuery.refetch()} />
      ) : (
        <Card>
          <CardContent className="p-0">
            <DataTable
              columns={columns}
              rows={rows}
              getRowKey={(row) => row.id}
              emptyTitle="No sheets awaiting approval"
              emptyDescription="Submitted score sheets will appear here for review."
            />
          </CardContent>
        </Card>
      )}

      <ConfirmDialog
        open={action !== null}
        onClose={closeDialog}
        onConfirm={confirm}
        title={dialogTitle}
        description={dialogDescription}
        confirmLabel={action?.kind === 'return' ? 'Return sheet' : action?.kind === 'lock' ? 'Lock' : 'Approve'}
        destructive={action?.kind === 'return'}
        loading={busy}
      >
        {action && action.kind !== 'lock' ? (
          <div className="grid gap-2">
            <Label htmlFor="approval-note">Note (optional)</Label>
            <Textarea
              id="approval-note"
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Add context for the subject teacher…"
            />
          </div>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}
