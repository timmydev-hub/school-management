'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Plus, TriangleAlert } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';

import { PageHeader } from '@/components/shared/page-header';
import { FormSection } from '@/components/shared/form-section';
import { Field } from '@/components/shared/field';
import { ErrorStateWithRetry, LoadingPage } from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useAuth } from '@/components/auth-provider';
import { gradingApi, type GradeBoundary, type GradingComponent } from '@/lib/api/academics';
import { ApiClientError } from '@/lib/api/client';
import { qk } from '@/lib/query-keys';

const componentSchema = z.object({
  name: z.string().min(2, 'Name is required'),
  maxScore: z
    .string()
    .min(1, 'Max score is required')
    .refine((v) => !Number.isNaN(Number(v)) && Number(v) > 0, 'Enter a valid score'),
});
type ComponentForm = z.infer<typeof componentSchema>;

const boundarySchema = z.object({
  grade: z.string().min(1, 'Grade is required'),
  minScore: z
    .string()
    .min(1, 'Min is required')
    .refine((v) => !Number.isNaN(Number(v)), 'Enter a number'),
  maxScore: z
    .string()
    .min(1, 'Max is required')
    .refine((v) => !Number.isNaN(Number(v)), 'Enter a number'),
  remark: z.string().optional(),
});
type BoundaryForm = z.infer<typeof boundarySchema>;

export default function GradingSchemeDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const router = useRouter();
  const { hasPermission } = useAuth();
  const canManage = hasPermission('grading.manage');
  const queryClient = useQueryClient();

  const [componentOpen, setComponentOpen] = useState(false);
  const [editingComponent, setEditingComponent] = useState<GradingComponent | null>(null);
  const [boundaryOpen, setBoundaryOpen] = useState(false);
  const [editingBoundary, setEditingBoundary] = useState<GradeBoundary | null>(null);

  const schemeQuery = useQuery({ queryKey: qk.gradingScheme(id), queryFn: () => gradingApi.getScheme(id) });
  const componentsQuery = useQuery({ queryKey: qk.gradingComponents(id), queryFn: () => gradingApi.components(id) });
  const boundariesQuery = useQuery({ queryKey: qk.gradingBoundaries(id), queryFn: () => gradingApi.boundaries(id) });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: qk.gradingScheme(id) });
    queryClient.invalidateQueries({ queryKey: qk.gradingSchemes });
    queryClient.invalidateQueries({ queryKey: qk.gradingComponents(id) });
    queryClient.invalidateQueries({ queryKey: qk.gradingBoundaries(id) });
  };

  const componentForm = useForm<ComponentForm>({
    resolver: zodResolver(componentSchema),
    defaultValues: { name: '', maxScore: '' },
  });
  const boundaryForm = useForm<BoundaryForm>({
    resolver: zodResolver(boundarySchema),
    defaultValues: { grade: '', minScore: '', maxScore: '', remark: '' },
  });

  const addComponentMutation = useMutation({
    mutationFn: (values: ComponentForm) =>
      gradingApi.addComponent(id, { name: values.name, maxScore: Number(values.maxScore), position: (componentsQuery.data?.length ?? 0) + 1 }),
    onSuccess: () => {
      setComponentOpen(false);
      componentForm.reset();
      invalidate();
      toast.success('Component added.');
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Could not add component.'),
  });

  const updateComponentMutation = useMutation({
    mutationFn: (input: { componentId: string; values: ComponentForm }) =>
      gradingApi.updateComponent(input.componentId, { name: input.values.name, maxScore: Number(input.values.maxScore) }),
    onSuccess: () => {
      setEditingComponent(null);
      invalidate();
      toast.success('Component updated.');
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Could not update component.'),
  });

  const deleteComponentMutation = useMutation({
    mutationFn: (componentId: string) => gradingApi.deleteComponent(componentId),
    onSuccess: () => {
      invalidate();
      toast.success('Component removed.');
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Could not remove component.'),
  });

  const addBoundaryMutation = useMutation({
    mutationFn: (values: BoundaryForm) =>
      gradingApi.addBoundary(id, {
        grade: values.grade,
        minScore: Number(values.minScore),
        maxScore: Number(values.maxScore),
        remark: values.remark || undefined,
      }),
    onSuccess: () => {
      setBoundaryOpen(false);
      boundaryForm.reset();
      invalidate();
      toast.success('Grade boundary added.');
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Could not add grade boundary.'),
  });

  const updateBoundaryMutation = useMutation({
    mutationFn: (input: { boundaryId: string; values: BoundaryForm }) =>
      gradingApi.updateBoundary(input.boundaryId, {
        grade: input.values.grade,
        minScore: Number(input.values.minScore),
        maxScore: Number(input.values.maxScore),
        remark: input.values.remark || undefined,
      }),
    onSuccess: () => {
      setEditingBoundary(null);
      invalidate();
      toast.success('Grade boundary updated.');
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Could not update boundary.'),
  });

  const deleteBoundaryMutation = useMutation({
    mutationFn: (boundaryId: string) => gradingApi.deleteBoundary(boundaryId),
    onSuccess: () => {
      invalidate();
      toast.success('Grade boundary removed.');
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Could not remove boundary.'),
  });

  if (schemeQuery.isLoading) return <LoadingPage />;
  if (schemeQuery.isError || !schemeQuery.data) return <ErrorStateWithRetry onRetry={() => schemeQuery.refetch()} />;

  const scheme = schemeQuery.data;
  const components = componentsQuery.data ?? [];
  const boundaries = boundariesQuery.data ?? [];
  const total = components.reduce((sum, c) => sum + c.maxScore, 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title={scheme.name}
        description={`${scheme.section ? scheme.section.replaceAll('_', ' ').toLowerCase() : 'All sections'} · pass mark ${scheme.passMark}%${scheme.isDefault ? ' · default scheme' : ''}`}
        secondaryActions={
          <Button variant="outline" onClick={() => router.push('/staff/grading')}>
            Back to grading
          </Button>
        }
      />

      <FormSection
        title="Assessment components"
        description="The scored parts of a result sheet (e.g. test, exam). Their max scores should add up to 100."
        action={
          canManage ? (
            <Button size="sm" variant="outline" onClick={() => setComponentOpen(true)}>
              <Plus className="mr-2 h-4 w-4" /> Add
            </Button>
          ) : undefined
        }
      >
        <div
          className={`flex items-center gap-3 rounded-md border p-3 ${
            total === 100 ? 'border-emerald-200 bg-emerald-50' : 'border-amber-200 bg-amber-50'
          }`}
        >
          {total !== 100 ? <TriangleAlert className="h-5 w-5 shrink-0 text-amber-600" aria-hidden /> : null}
          <p className={`text-sm font-medium ${total === 100 ? 'text-emerald-800' : 'text-amber-800'}`}>
            Components total: {total} / 100
            {total !== 100 ? ' — adjust max scores so they add up to 100.' : ' — this scheme is balanced.'}
          </p>
        </div>

        {components.length === 0 ? (
          <p className="rounded-lg border border-dashed px-6 py-8 text-center text-sm text-muted-foreground">
            No assessment components yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[480px] text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                  <th className="px-3 py-2 font-medium">Component</th>
                  <th className="px-3 py-2 text-right font-medium">Max score</th>
                  <th className="px-3 py-2 text-center font-medium">Position</th>
                  {canManage ? <th className="px-3 py-2 text-right font-medium">Actions</th> : null}
                </tr>
              </thead>
              <tbody>
                {components.map((c) => (
                  <tr key={c.id} className="border-b last:border-b-0">
                    <td className="px-3 py-2.5 font-medium">{c.name}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{c.maxScore}</td>
                    <td className="px-3 py-2.5 text-center text-muted-foreground">{c.position}</td>
                    {canManage ? (
                      <td className="px-3 py-2.5 text-right">
                        <div className="flex justify-end gap-1">
                          <Button variant="ghost" size="sm" onClick={() => { setEditingComponent(c); componentForm.reset({ name: c.name, maxScore: String(c.maxScore) }); }}>
                            Edit
                          </Button>
                          <Button variant="ghost" size="sm" className="text-destructive" onClick={() => deleteComponentMutation.mutate(c.id)}>
                            Remove
                          </Button>
                        </div>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </FormSection>

      <FormSection
        title="Grade boundaries"
        description="Total score ranges mapped to grades and remarks."
        action={
          canManage ? (
            <Button size="sm" variant="outline" onClick={() => setBoundaryOpen(true)}>
              <Plus className="mr-2 h-4 w-4" /> Add
            </Button>
          ) : undefined
        }
      >
        {boundaries.length === 0 ? (
          <p className="rounded-lg border border-dashed px-6 py-8 text-center text-sm text-muted-foreground">
            No grade boundaries yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                  <th className="px-3 py-2 font-medium">Grade</th>
                  <th className="px-3 py-2 text-right font-medium">Min</th>
                  <th className="px-3 py-2 text-right font-medium">Max</th>
                  <th className="px-3 py-2 font-medium">Remark</th>
                  {canManage ? <th className="px-3 py-2 text-right font-medium">Actions</th> : null}
                </tr>
              </thead>
              <tbody>
                {boundaries.map((b) => (
                  <tr key={b.id} className="border-b last:border-b-0">
                    <td className="px-3 py-2.5 font-semibold">{b.grade}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{b.minScore}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{b.maxScore}</td>
                    <td className="px-3 py-2.5 text-muted-foreground">{b.remark ?? '—'}</td>
                    {canManage ? (
                      <td className="px-3 py-2.5 text-right">
                        <div className="flex justify-end gap-1">
                          <Button variant="ghost" size="sm" onClick={() => { setEditingBoundary(b); boundaryForm.reset({ grade: b.grade, minScore: String(b.minScore), maxScore: String(b.maxScore), remark: b.remark ?? '' }); }}>
                            Edit
                          </Button>
                          <Button variant="ghost" size="sm" className="text-destructive" onClick={() => deleteBoundaryMutation.mutate(b.id)}>
                            Remove
                          </Button>
                        </div>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </FormSection>

      {/* Component dialog */}
      <Dialog open={componentOpen || Boolean(editingComponent)} onOpenChange={(o) => { if (!o) { setComponentOpen(false); setEditingComponent(null); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingComponent ? 'Edit component' : 'Add assessment component'}</DialogTitle>
          </DialogHeader>
          <form
            id="component-form"
            onSubmit={componentForm.handleSubmit((values) =>
              editingComponent
                ? updateComponentMutation.mutate({ componentId: editingComponent.id, values })
                : addComponentMutation.mutate(values),
            )}
            className="space-y-4"
          >
            <Field label="Component name" required error={componentForm.formState.errors.name?.message} htmlFor="comp-name">
              <Input id="comp-name" placeholder="e.g. Examination" {...componentForm.register('name')} />
            </Field>
            <Field label="Max score" required error={componentForm.formState.errors.maxScore?.message} htmlFor="comp-max">
              <Input id="comp-max" type="number" min="1" {...componentForm.register('maxScore')} />
            </Field>
          </form>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => { setComponentOpen(false); setEditingComponent(null); }}>
              Cancel
            </Button>
            <Button type="submit" form="component-form" disabled={addComponentMutation.isPending || updateComponentMutation.isPending}>
              {editingComponent ? 'Save changes' : 'Add component'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Boundary dialog */}
      <Dialog open={boundaryOpen || Boolean(editingBoundary)} onOpenChange={(o) => { if (!o) { setBoundaryOpen(false); setEditingBoundary(null); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingBoundary ? 'Edit grade boundary' : 'Add grade boundary'}</DialogTitle>
          </DialogHeader>
          <form
            id="boundary-form"
            onSubmit={boundaryForm.handleSubmit((values) => {
              if (Number(values.minScore) > Number(values.maxScore)) {
                toast.error('Minimum score must be less than or equal to the maximum.');
                return;
              }
              editingBoundary
                ? updateBoundaryMutation.mutate({ boundaryId: editingBoundary.id, values })
                : addBoundaryMutation.mutate(values);
            })}
            className="space-y-4"
          >
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Grade" required error={boundaryForm.formState.errors.grade?.message} htmlFor="b-grade">
                <Input id="b-grade" placeholder="A" {...boundaryForm.register('grade')} />
              </Field>
              <Field label="Min score" required error={boundaryForm.formState.errors.minScore?.message} htmlFor="b-min">
                <Input id="b-min" type="number" {...boundaryForm.register('minScore')} />
              </Field>
              <Field label="Max score" required error={boundaryForm.formState.errors.maxScore?.message} htmlFor="b-max">
                <Input id="b-max" type="number" {...boundaryForm.register('maxScore')} />
              </Field>
            </div>
            <Field label="Remark" htmlFor="b-remark">
              <Input id="b-remark" placeholder="e.g. Excellent" {...boundaryForm.register('remark')} />
            </Field>
          </form>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => { setBoundaryOpen(false); setEditingBoundary(null); }}>
              Cancel
            </Button>
            <Button type="submit" form="boundary-form" disabled={addBoundaryMutation.isPending || updateBoundaryMutation.isPending}>
              {editingBoundary ? 'Save changes' : 'Add boundary'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
