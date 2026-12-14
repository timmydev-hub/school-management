'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';

import { PageHeader } from '@/components/shared/page-header';
import { FormSection } from '@/components/shared/form-section';
import { Field } from '@/components/shared/field';
import { LoadingPage, ErrorStateWithRetry, EmptyState } from '@/components/shared/states';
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
import { calendarApi } from '@/lib/api';
import type { CalendarEvent } from '@/lib/api/types';
import { ApiClientError } from '@/lib/api/client';
import { qk } from '@/lib/query-keys';
import { formatDate } from '@/lib/format';

const EVENT_STYLES: Record<CalendarEvent['eventType'], { label: string; className: string; dot: string }> = {
  PUBLIC_HOLIDAY: { label: 'Public holiday', className: 'border-red-200 bg-red-50 text-red-800', dot: 'bg-red-500' },
  MID_TERM_BREAK: { label: 'Mid-term break', className: 'border-amber-200 bg-amber-50 text-amber-800', dot: 'bg-amber-500' },
  SCHOOL_EVENT: { label: 'School event', className: 'border-sky-200 bg-sky-50 text-sky-800', dot: 'bg-sky-500' },
  EXAMINATION: { label: 'Examination', className: 'border-violet-200 bg-violet-50 text-violet-800', dot: 'bg-violet-500' },
  RESUMPTION: { label: 'Resumption', className: 'border-emerald-200 bg-emerald-50 text-emerald-800', dot: 'bg-emerald-500' },
  SCHOOL_CLOSURE: { label: 'School closure', className: 'border-slate-200 bg-slate-100 text-slate-800', dot: 'bg-slate-500' },
  OTHER: { label: 'Other', className: 'border-neutral-200 bg-neutral-50 text-neutral-700', dot: 'bg-neutral-400' },
};

const eventSchema = z.object({
  title: z.string().min(3, 'Title is required'),
  description: z.string().optional(),
  eventType: z.enum(['PUBLIC_HOLIDAY', 'MID_TERM_BREAK', 'SCHOOL_EVENT', 'EXAMINATION', 'RESUMPTION', 'SCHOOL_CLOSURE', 'OTHER']),
  startDate: z.string().min(1, 'Start date is required'),
  endDate: z.string().min(1, 'End date is required'),
  isAllDay: z.boolean(),
});
type EventForm = z.infer<typeof eventSchema>;

function monthRange(anchor: Date) {
  const start = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const end = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
  return { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10), start, end };
}

export default function CalendarPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('calendar.manage');
  const queryClient = useQueryClient();
  const [anchor, setAnchor] = useState(() => new Date());
  const [view, setView] = useState<'month' | 'agenda'>('month');
  const [editing, setEditing] = useState<CalendarEvent | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CalendarEvent | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const range = useMemo(() => monthRange(anchor), [anchor]);
  const listQuery = useQuery({
    queryKey: qk.calendar(range),
    queryFn: () => calendarApi.list({ from: range.from, to: range.to }),
  });

  const form = useForm<EventForm>({
    resolver: zodResolver(eventSchema),
    defaultValues: { title: '', description: '', eventType: 'SCHOOL_EVENT', startDate: range.from, endDate: range.from, isAllDay: true },
  });

  const saveMutation = useMutation({
    mutationFn: (input: { values: EventForm; id?: string }) => {
      const payload = {
        title: input.values.title,
        description: input.values.description || undefined,
        eventType: input.values.eventType,
        startDate: input.values.startDate,
        endDate: input.values.endDate,
        isAllDay: input.values.isAllDay,
      };
      return input.id ? calendarApi.update(input.id, payload) : calendarApi.create(payload);
    },
    onSuccess: (_d, input) => {
      queryClient.invalidateQueries({ queryKey: ['calendar'] });
      setCreateOpen(false);
      setEditing(null);
      form.reset();
      toast.success(input.id ? 'Event updated.' : 'Event created.');
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Could not save the event.'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => calendarApi.remove(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['calendar'] });
      setDeleteTarget(null);
      setConfirmDelete(false);
      toast.success('Event deleted.');
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Could not delete the event.'),
  });

  const events = listQuery.data ?? [];

  const monthCells = useMemo(() => {
    const first = new Date(range.start);
    const startDow = (first.getDay() + 6) % 7; // Monday-first
    const cells: Array<{ date: Date; inMonth: boolean }> = [];
    for (let i = 0; i < startDow; i++) {
      const d = new Date(first);
      d.setDate(d.getDate() - (startDow - i));
      cells.push({ date: d, inMonth: false });
    }
    const daysInMonth = range.end.getDate();
    for (let d = 1; d <= daysInMonth; d++) cells.push({ date: new Date(first.getFullYear(), first.getMonth(), d), inMonth: true });
    while (cells.length % 7 !== 0) {
      const last = cells[cells.length - 1].date;
      const d = new Date(last);
      d.setDate(d.getDate() + 1);
      cells.push({ date: d, inMonth: false });
    }
    return cells;
  }, [range]);

  const eventsOn = (date: Date) => {
    const key = date.toISOString().slice(0, 10);
    return events.filter((e) => e.startDate.slice(0, 10) <= key && key <= e.endDate.slice(0, 10));
  };

  const openEdit = (event: CalendarEvent) => {
    setEditing(event);
    setCreateOpen(true);
    form.reset({
      title: event.title,
      description: event.description ?? '',
      eventType: event.eventType,
      startDate: event.startDate.slice(0, 10),
      endDate: event.endDate.slice(0, 10),
      isAllDay: event.isAllDay,
    });
  };

  const openCreate = () => {
    setEditing(null);
    form.reset({ title: '', description: '', eventType: 'SCHOOL_EVENT', startDate: range.from, endDate: range.from, isAllDay: true });
    setCreateOpen(true);
  };

  const monthLabel = anchor.toLocaleDateString('en-NG', { month: 'long', year: 'numeric' });

  return (
    <div className="space-y-6">
      <PageHeader
        title="School calendar"
        description="Holidays, examinations, resumption dates and school events."
        actions={
          canManage ? (
            <Button onClick={openCreate}>
              <Plus className="mr-2 h-4 w-4" /> Add event
            </Button>
          ) : undefined
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" aria-label="Previous month" onClick={() => setAnchor(new Date(anchor.getFullYear(), anchor.getMonth() - 1, 1))}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="min-w-40 text-center font-medium">{monthLabel}</span>
          <Button variant="outline" size="icon" aria-label="Next month" onClick={() => setAnchor(new Date(anchor.getFullYear(), anchor.getMonth() + 1, 1))}>
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setAnchor(new Date())}>Today</Button>
        </div>
        <div className="flex rounded-md border p-0.5" role="group" aria-label="Calendar view">
          {(['month', 'agenda'] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              className={`rounded px-3 py-1.5 text-sm capitalize ${view === v ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}
            >
              {v}
            </button>
          ))}
        </div>
      </div>

      {listQuery.isLoading ? (
        <LoadingPage />
      ) : listQuery.isError ? (
        <ErrorStateWithRetry onRetry={() => listQuery.refetch()} />
      ) : view === 'month' ? (
        <div className="overflow-hidden rounded-lg border bg-card">
          <div className="grid grid-cols-7 border-b bg-muted/40 text-center text-xs font-medium text-muted-foreground">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <div key={d} className="px-2 py-2">{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {monthCells.map((cell, i) => {
              const dayEvents = eventsOn(cell.date);
              const isToday = cell.date.toDateString() === new Date().toDateString();
              return (
                <div
                  key={i}
                  className={`min-h-24 border-b border-r p-1.5 last:border-r-0 sm:min-h-28 ${cell.inMonth ? '' : 'bg-muted/20 text-muted-foreground'}`}
                >
                  <span className={`text-xs ${isToday ? 'inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary font-semibold text-primary-foreground' : ''}`}>
                    {cell.date.getDate()}
                  </span>
                  <div className="mt-1 space-y-1">
                    {dayEvents.slice(0, 2).map((e) => (
                      <button
                        key={e.id}
                        type="button"
                        onClick={() => (canManage ? openEdit(e) : undefined)}
                        className={`block w-full truncate rounded border px-1.5 py-0.5 text-left text-[11px] ${EVENT_STYLES[e.eventType].className}`}
                        title={e.title}
                      >
                        {e.title}
                      </button>
                    ))}
                    {dayEvents.length > 2 ? <span className="text-[11px] text-muted-foreground">+{dayEvents.length - 2} more</span> : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <FormSection title="Upcoming events in {month}" description="Agenda view of this month's events.">
          {events.length === 0 ? (
            <EmptyState title="No events this month" description="School events, holidays and examinations will appear here." />
          ) : (
            <ul className="divide-y rounded-lg border">
              {events
                .slice()
                .sort((a, b) => a.startDate.localeCompare(b.startDate))
                .map((e) => (
                  <li key={e.id} className="flex items-start gap-3 p-4">
                    <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${EVENT_STYLES[e.eventType].dot}`} aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{e.title}</p>
                      <p className="text-sm text-muted-foreground">
                        {EVENT_STYLES[e.eventType].label} · {e.startDate.slice(0, 10) === e.endDate.slice(0, 10) ? formatDate(e.startDate) : `${formatDate(e.startDate)} – ${formatDate(e.endDate)}`}
                      </p>
                      {e.description ? <p className="mt-1 text-sm text-muted-foreground">{e.description}</p> : null}
                    </div>
                    {canManage ? (
                      <div className="flex gap-1">
                        <Button variant="ghost" size="sm" onClick={() => openEdit(e)}>Edit</Button>
                        <Button variant="ghost" size="sm" className="text-destructive" onClick={() => { setDeleteTarget(e); setConfirmDelete(true); }}>
                          Delete
                        </Button>
                      </div>
                    ) : null}
                  </li>
                ))}
            </ul>
          )}
        </FormSection>
      )}

      <Dialog open={createOpen} onOpenChange={(o) => { if (!o) { setCreateOpen(false); setEditing(null); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit event' : 'Add calendar event'}</DialogTitle>
          </DialogHeader>
          <form id="event-form" onSubmit={form.handleSubmit((v) => saveMutation.mutate({ values: v, id: editing?.id }))} className="space-y-4">
            <Field label="Title" required error={form.formState.errors.title?.message} htmlFor="ev-title">
              <Input id="ev-title" placeholder="e.g. First term examinations begin" {...form.register('title')} />
            </Field>
            <Field label="Event type" required htmlFor="ev-type">
              <select id="ev-type" className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" {...form.register('eventType')}>
                {Object.entries(EVENT_STYLES).map(([value, s]) => (
                  <option key={value} value={value}>{s.label}</option>
                ))}
              </select>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Start date" required error={form.formState.errors.startDate?.message} htmlFor="ev-start">
                <Input id="ev-start" type="date" {...form.register('startDate')} />
              </Field>
              <Field label="End date" required error={form.formState.errors.endDate?.message} htmlFor="ev-end">
                <Input id="ev-end" type="date" {...form.register('endDate')} />
              </Field>
            </div>
            <Field label="Description" htmlFor="ev-desc">
              <Textarea id="ev-desc" rows={3} placeholder="Optional details…" {...form.register('description')} />
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="h-4 w-4" {...form.register('isAllDay')} />
              All-day event
            </label>
          </form>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => { setCreateOpen(false); setEditing(null); }}>Cancel</Button>
            <Button type="submit" form="event-form" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving…' : editing ? 'Save changes' : 'Create event'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmDelete && Boolean(deleteTarget)}
        onClose={() => { setConfirmDelete(false); setDeleteTarget(null); }}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        title={`Delete "${deleteTarget?.title}"?`}
        description="This removes the event from the school calendar for everyone."
        confirmLabel="Delete event"
        destructive
        loading={deleteMutation.isPending}
      />
    </div>
  );
}
